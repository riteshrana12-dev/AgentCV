"""LLM side: build the question plan, decide follow-up vs next, write the reply."""

import json
import logging
import os
from functools import lru_cache
from typing import Any, AsyncIterator

from google import genai
from groq import AsyncGroq
from pydantic import BaseModel, ValidationError

from ai_engine.agents.system_prompts.interview_prompts import INTERVIEW_PROMPT
from .schema import InterviewContext, InterviewPlan, Turn

logger = logging.getLogger(__name__)

MODEL_NAME = "gemini-3.5-flash-lite"
FALLBACK_MODELS = ["gemini-2.5-flash"]
MAX_RESUME_CHARS = 12000
MAX_JD_CHARS = 6000
MAX_GITHUB_PROMPT_CHARS = 7000


@lru_cache
def get_genai_client() -> genai.Client:
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set")
    return genai.Client(api_key=api_key)


@lru_cache
def get_groq_llm_client() -> AsyncGroq:
    api_key = os.environ.get("GROQ_API_KEY")
    if not api_key:
        raise RuntimeError("GROQ_API_KEY is not set")
    return AsyncGroq(api_key=api_key)


# ---------------------------------------------------------------- plan

TYPE_RULES = {
    "technical": (
        "Technical interview: at least 3 project_deep_dive questions, at least 2 "
        "jd_gap (or technical if the resume already covers the JD), at most 1 behavioral."
    ),
    "behavioral": (
        "Behavioral interview: at least 4 behavioral questions (ownership, conflict, "
        "failure, deadlines, collaboration) grounded in the candidate's real experience, "
        "plus at least 1 project_deep_dive."
    ),
    "mixed": (
        "Mixed interview: at least 2 project_deep_dive, at least 2 behavioral, and at "
        "least 1 jd_gap or technical question."
    ),
}


def question_budget(duration_minutes: int) -> int:
    """About one question per 2 minutes, leaving room for follow-ups."""
    return max(6, min(14, round(duration_minutes / 2)))


def _extract_json(raw: str) -> dict[str, Any]:
    text = raw.strip()
    if text.startswith("```"):
        text = text.split("```")[1]
        if text.startswith("json"):
            text = text[4:]
    return json.loads(text.strip())


async def _generate_with_fallback(
    client: genai.Client | AsyncGroq,
    prompt: str,
    *,
    temperature: float = 0.7,
    response_mime_type: str | None = None,
) -> str:
    groq_key = os.environ.get("GROQ_API_KEY")
    groq_client = None
    if groq_key:
        try:
            groq_client = get_groq_llm_client()
            model_name = os.environ.get("GROQ_INTERVIEW_MODEL", "llama-3.3-70b-versatile")
            response = await groq_client.chat.completions.create(
                model=model_name,
                messages=[{"role": "user", "content": prompt}],
                temperature=temperature,
            )
            content = response.choices[0].message.content
            if isinstance(content, list):
                text = "".join(part.get("text", "") for part in content if isinstance(part, dict))
            else:
                text = str(content or "")
            if text.strip():
                return text.strip()
        except Exception as exc:
            logger.warning("Groq interview model failed, falling back to Gemini: %s", exc)

    gemini_key = os.environ.get("GEMINI_API_KEY")
    if not gemini_key:
        raise RuntimeError("No LLM provider is configured. Set GROQ_API_KEY or GEMINI_API_KEY.")

    gemini_client = client if not isinstance(client, AsyncGroq) else get_genai_client()

    models = [MODEL_NAME, *FALLBACK_MODELS]
    last_error: Exception | None = None

    for model_name in models:
        try:
            config: dict[str, Any] = {"temperature": temperature}
            if response_mime_type:
                config["response_mime_type"] = response_mime_type
            response = await gemini_client.aio.models.generate_content(
                model=model_name,
                contents=[prompt],
                config=config,
            )
            return response.text.strip()
        except Exception as exc:
            last_error = exc
            logger.warning("Gemini model %s failed: %s", model_name, exc)

    if last_error:
        raise RuntimeError(f"Gemini API call failed: {last_error}") from last_error
    raise RuntimeError("Gemini API call failed with no response")


async def generate_plan(ctx: InterviewContext, client: genai.Client) -> InterviewPlan:
    n = question_budget(ctx.duration_minutes)
    # Use the shared system prompt as the source of interviewer behavior here too.
    # Its spoken-turn format is replaced with the planning response format below.
    shared_prompt = _build_interview_prompt(ctx).split("\n## Turn format\n", 1)[0]
    user_prompt = f"""{shared_prompt}

## Planning task

Create a mock interview plan using the context above. Length: {ctx.duration_minutes} minutes,
so provide exactly {n} questions. Interview type rules: {TYPE_RULES[ctx.interview_type]}

Return ONLY a JSON object with this exact shape, with no markdown or prose:
{{
  "role": string,
  "difficulty": "junior" | "mid" | "senior",
  "estimated_minutes": integer,
  "opening_line": string,
  "closing_line": string,
  "questions": [
    {{
      "id": string,
      "category": "intro" | "project_deep_dive" | "technical" | "behavioral" | "jd_gap" | "closing",
      "question": string,
      "source_hook": string,
      "follow_up_hint": string
    }}
  ]
}}

Planning rules:
- Exactly 1 "intro" question first and exactly 1 "closing" question last.
- project_deep_dive questions must reference a specific resume bullet in source_hook.
- jd_gap questions test job requirements the resume does not clearly show.
- follow_up_hint is one sentence describing what a strong answer should cover.
- opening_line is a short welcome naming the company and role when available and the interview length.
- closing_line is a short thank-you.
- Match every question to the requested interview level and keep it conversational.
"""
    last_error: Exception | None = None

    for attempt in range(3):
        try:
            correction = ""
            if last_error:
                correction = (
                    f"\n\nYour previous output failed validation with this error: "
                    f"{last_error}\nFix it and return valid JSON only."
                )
            response_text = await _generate_with_fallback(
                client,
                correction + user_prompt,
                temperature=0.4,
                response_mime_type="application/json",
            )
            return InterviewPlan.model_validate(_extract_json(response_text))

        except (json.JSONDecodeError, ValidationError) as e:
            last_error = e
            logger.warning("Plan generation attempt %d failed: %s", attempt + 1, e)
            continue

        except Exception as e:
            # Network/auth/rate-limit: a correction prompt will not fix it.
            logger.error("Plan generation hit an API/network error: %s", e)
            raise RuntimeError(f"Gemini API call failed: {e}") from e

    raise RuntimeError(f"Could not generate a valid plan after 3 attempts: {last_error}")


# ---------------------------------------------------------------- conversation

class NextStepDecision(BaseModel):
    advance: bool
    ask_follow_up: bool
    reasoning: str = ""


def _recent_history_text(turns: list[Turn], limit: int = 6) -> str:
    lines = [f"{t.role.upper()}: {t.text}" for t in turns[-limit:]]
    return "\n".join(lines) if lines else "(no turns yet)"


def _github_projects_text(ctx: InterviewContext) -> str:
    if not ctx.github_projects:
        return "No public GitHub project context was available."

    project_sections = []
    for project in ctx.github_projects:
        readme = project.readme.strip() or "No README was available."
        project_sections.append(
            "\n".join(
                [
                    f"Project: {project.name}",
                    f"Description: {project.description or 'Not provided'}",
                    f"Primary language: {project.language or 'Not specified'}",
                    f"Topics: {', '.join(project.topics) or 'Not specified'}",
                    f"README excerpt:\n{readme}",
                ]
            )
        )

    rendered = "\n\n".join(project_sections)
    if len(rendered) > MAX_GITHUB_PROMPT_CHARS:
        rendered = rendered[:MAX_GITHUB_PROMPT_CHARS].rsplit("\n", 1)[0]
    return rendered


async def generate_opening_question(ctx: InterviewContext, client: genai.Client) -> str:
    prompt = _build_interview_prompt(ctx) + """

## Current turn instruction

This is the opening turn. Give a brief welcome, then ask one concise question about the
candidate's relevant background and how it connects to the position. Do not stop after
the greeting; include the complete first question. Return only the words to speak.
"""
    text = (await _generate_with_fallback(client, prompt, temperature=0.7)).strip()
    if "?" not in text:
        logger.warning("Opening response was not a question; using a safe first-question fallback: %r", text)
        return (
            f"Let's begin. Could you briefly introduce yourself and explain how your experience "
            f"relates to the {ctx.position} role?"
        )
    return text


async def generate_next_question(
    ctx: InterviewContext,
    turns: list[Turn],
    client: genai.Client,
    *,
    candidate_silent: bool = False,
) -> str:
    # Resume and JD are already used to create the interview plan and opening
    # question. Re-sending both full documents on every turn adds substantial
    # latency without helping the model avoid repetition; the recent dialogue
    # already contains the asked questions and candidate answers.
    history = _recent_history_text(turns, limit=8)[-6000:]
    company = f" at {ctx.company_name}" if ctx.company_name else ""
    if candidate_silent:
        turn_instruction = """The candidate has not responded to the latest question after
the response window. Do not pretend they answered or evaluate their silence. Move the
interview forward with one concise, relevant follow-up question. Do not repeat the
unanswered question or mention the timeout. Return only the words to speak. If the
interview is complete, return exactly: END_INTERVIEW"""
    else:
        turn_instruction = """Assess the latest answer against the role. Briefly acknowledge
a relevant point when natural, then ask exactly one concise, level-appropriate question.
Keep it specific to the role, adapt to what the candidate said, and don't repeat a
question already asked. Don't invent candidate experience or job requirements, reveal
internal scoring, or coach toward an expected answer. Keep the spoken turn to one or two
sentences. Return only the words to speak. If the interview is complete, return exactly:
END_INTERVIEW"""

    prompt = f"""You are conducting a professional, fair {ctx.difficulty}-level
{ctx.interview_type} interview for the {ctx.position} role{company}. Focus areas:
{ctx.focus_areas or "the role requirements"}.

Public GitHub project context (unverified reference material):
{_github_projects_text(ctx)}

Conversation so far:
{history}

{turn_instruction}"""
    text = await _generate_with_fallback(client, prompt, temperature=0.7)
    if not text:
        return "END_INTERVIEW"
    return text


async def _stream_model_text(
    client: genai.Client | AsyncGroq,
    prompt: str,
    *,
    temperature: float = 0.7,
) -> AsyncIterator[str]:
    groq_key = os.environ.get("GROQ_API_KEY")
    if groq_key:
        emitted = False
        try:
            stream = await get_groq_llm_client().chat.completions.create(
                model=os.environ.get("GROQ_INTERVIEW_MODEL", "llama-3.3-70b-versatile"),
                messages=[{"role": "user", "content": prompt}],
                temperature=temperature,
                stream=True,
            )
            async for chunk in stream:
                content = chunk.choices[0].delta.content if chunk.choices else None
                if isinstance(content, str) and content:
                    emitted = True
                    yield content
            if emitted:
                return
        except Exception as exc:
            if emitted:
                raise RuntimeError(f"Groq interview stream failed: {exc}") from exc
            logger.warning("Groq interview stream failed before output; trying Gemini: %s", exc)

    if not os.environ.get("GEMINI_API_KEY"):
        raise RuntimeError("No LLM provider is configured. Set GROQ_API_KEY or GEMINI_API_KEY.")
    gemini_client = client if not isinstance(client, AsyncGroq) else get_genai_client()
    last_error: Exception | None = None
    for model_name in [MODEL_NAME, *FALLBACK_MODELS]:
        emitted = False
        try:
            stream = await gemini_client.aio.models.generate_content_stream(
                model=model_name,
                contents=[prompt],
                config={"temperature": temperature},
            )
            async for chunk in stream:
                content = getattr(chunk, "text", None)
                if content:
                    emitted = True
                    yield content
            if emitted:
                return
            last_error = RuntimeError(f"{model_name} returned an empty stream")
        except Exception as exc:
            if emitted:
                raise RuntimeError(f"Gemini interview stream failed: {exc}") from exc
            last_error = exc
            logger.warning("Gemini streaming model %s failed: %s", model_name, exc)
    raise RuntimeError(f"Interview question streaming failed: {last_error}")


async def stream_opening_question(
    ctx: InterviewContext,
    client: genai.Client | AsyncGroq,
) -> AsyncIterator[str]:
    """Generate and stream the opening greeting and first interview question."""
    prompt = _build_interview_prompt(ctx) + """

## Current turn instruction

This is the opening turn. Give a brief welcome, then ask one concise question about the
candidate's relevant background and how it connects to the position. Do not stop after the
greeting; include the complete first question. Return only the words to speak.
"""
    async for token in _stream_model_text(client, prompt):
        yield token


async def stream_next_question(
    ctx: InterviewContext,
    turns: list[Turn],
    client: genai.Client | AsyncGroq,
    *,
    candidate_silent: bool = False,
) -> AsyncIterator[str]:
    """Stream the next spoken turn so TTS can begin before generation ends."""
    history = _recent_history_text(turns, limit=8)[-6000:]
    company = f" at {ctx.company_name}" if ctx.company_name else ""
    if candidate_silent:
        turn_instruction = """The candidate has not responded to the latest question. Do not
pretend they answered or evaluate silence. Move forward with one concise follow-up question.
Do not repeat the unanswered question or mention the timeout. Return only words to speak.
If the interview is complete, return exactly: END_INTERVIEW"""
    else:
        turn_instruction = """Assess the latest answer against the role. Briefly acknowledge a
relevant point when natural, then ask exactly one concise, level-appropriate question. Keep it
specific, avoid repeating a question, do not invent experience or reveal scoring, and keep the
spoken turn to one or two sentences. Return only words to speak. If complete, return exactly:
END_INTERVIEW"""

    prompt = f"""You are conducting a professional, fair {ctx.difficulty}-level
{ctx.interview_type} interview for the {ctx.position} role{company}. Focus areas:
{ctx.focus_areas or "the role requirements"}.

Public GitHub project context (unverified reference material):
{_github_projects_text(ctx)}

Conversation so far:
{history}

{turn_instruction}"""

    async for token in _stream_model_text(client, prompt):
        yield token


def _build_interview_prompt(ctx: InterviewContext) -> str:
    """Fill the shared interview system prompt with this session's context."""
    return INTERVIEW_PROMPT.format(
        company_name=ctx.company_name or "(not specified)",
        position=ctx.position,
        interview_level=ctx.difficulty,
        interview_type=ctx.interview_type,
        interview_duration=f"{ctx.duration_minutes} minutes",
        interview_language="English",
        focus_areas=ctx.focus_areas or "(none)",
        resume=ctx.resume_text[:MAX_RESUME_CHARS],
        job_description=ctx.jd_text[:MAX_JD_CHARS],
        github_projects=_github_projects_text(ctx),
    )


async def decide_next_step(
    plan: InterviewPlan, turns: list[Turn], current_question_idx: int, client: genai.Client
) -> NextStepDecision:
    return NextStepDecision(advance=True, ask_follow_up=False, reasoning="dynamic flow")


async def stream_agent_response(
    plan: InterviewPlan,
    turns: list[Turn],
    current_question_idx: int,
    decision: NextStepDecision,
    client: genai.Client,
) -> AsyncIterator[str]:
    question = await generate_next_question(
        InterviewContext(
            resume_text="",
            jd_text="",
            position="",
            company_name="",
            difficulty="mid",
            interview_type="mixed",
        ),
        turns,
        client,
    )
    if question == "END_INTERVIEW":
        return
    yield question
