"""Shared prompt context and turn instructions for the Pipecat interview."""

from ai_engine.agents.interview_agent.system_prompts.interview_prompts import INTERVIEW_PROMPT
from ai_engine.agents.interview_agent.system_prompts.adaptive_interview_prompt import (
    ADAPTIVE_TURN_INSTRUCTIONS,
    build_adaptive_interview_prompt,
)
from ai_engine.agents.interview_agent.system_prompts.interview_types import (
    get_interview_type_guidance,
)
from ai_engine.agents.interview_agent.system_prompts.levels import get_level_guidance
from ai_engine.agents.interview_agent.system_prompts.project_interview_prompt import (
    build_project_interview_prompt,
)
from .schema import (
    AdaptiveInterviewContext,
    InterviewContext,
    ProjectInterviewContext,
    StandardInterviewContext,
)

MODEL_NAME = "gemini-3.5-flash-lite"
MAX_RESUME_CHARS = 12000
MAX_JD_CHARS = 6000
MAX_GITHUB_PROMPT_CHARS = 7000

_TURN_INSTRUCTIONS = {
    "opening": (
        "This is the opening turn. Give a brief welcome, then ask one concise opening "
        "assessment question within the selected interview type, grounded in the position. "
        "Do not stop after the greeting; include the complete first question. Return only "
        "the words to speak."
    ),
    "candidate_answered": (
        "Assess the latest answer against the role. Briefly acknowledge a relevant point "
        "when natural, then ask exactly one concise, level-appropriate question. Keep it "
        "specific to the role, adapt to what the candidate said, and don't repeat a question "
        "already asked. Don't invent candidate experience or job requirements, reveal "
        "internal scoring, or coach toward an expected answer. Keep the spoken turn to one "
        "or two sentences. Return only the words to speak. Continue with an in-scope "
        "assessment question; do not close the interview or ask whether the candidate has "
        "questions for the company. The application controls when the session ends. "
        "Do not output control tokens."
    ),
    "silence_timeout": (
        "The candidate has not responded to the latest question. Do not pretend they answered "
        "or evaluate silence. Move forward with one concise follow-up question. Do not repeat "
        "the unanswered question or mention the timeout. Return only words to speak. Ask "
        "one in-scope assessment question. Do not close the interview or ask whether the "
        "candidate has questions for the company. The application controls when the session "
        "ends. Do not output control tokens."
    ),
    "barge_in": (
        "The candidate interrupted the interviewer. Respond to the candidate's latest words, "
        "briefly acknowledge the interruption when natural, then continue with one relevant "
        "assessment question within the selected interview type. Do not repeat the interrupted "
        "question or ask whether the candidate has questions for the company. Keep the response "
        "concise and return only words to speak."
    ),
    "resume_interview": (
        "Continue this interview from the recovered conversation. Do not welcome the candidate "
        "again or restart the session. Review the saved turns: if the last saved interviewer "
        "turn is an unanswered question, repeat that question once in a concise way; otherwise "
        "ask one appropriate next question based on the saved exchange. Do not repeat questions "
        "that already received an answer. Return only words to speak."
    ),
}

_PROJECT_TURN_INSTRUCTIONS = {
    "opening": (
        "Briefly welcome the candidate and ask one concise question about the selected project. "
        "Use the candidate level and supplied repository details. Do not ask about company fit. "
        "Return only words to speak."
    ),
    "candidate_answered": (
        "Respond briefly to the candidate's latest project explanation, then ask exactly one "
        "focused follow-up or next project question. Ground it in the selected repository and "
        "the candidate's answer. Do not invent project details or claim the candidate authored "
        "a commit. Return only words to speak."
    ),
    "silence_timeout": (
        "The candidate has not answered the latest project question. Do not infer an answer or "
        "score silence. Move forward with one different, concise question about the selected "
        "project. Do not mention the timeout or close the interview. Return only words to speak."
    ),
    "barge_in": (
        "The candidate interrupted. Briefly respond to their latest words, then ask one focused "
        "project follow-up. Do not repeat a question they already answered, invent project "
        "details, or claim personal authorship from commits. Return only words to speak."
    ),
    "resume_interview": (
        "Continue this project interview from the recovered conversation. Do not greet the "
        "candidate again. If the last saved interviewer turn is an unanswered question, repeat "
        "it once; otherwise ask one new project question based on the saved exchange. Do not "
        "repeat a question that already received an answer. Return only words to speak."
    ),
}

def get_turn_instruction(trigger: str, context: InterviewContext | None = None) -> str:
    """Select the instruction appended to the shared Pipecat conversation context."""
    instructions = (
        ADAPTIVE_TURN_INSTRUCTIONS
        if isinstance(context, AdaptiveInterviewContext)
        else _PROJECT_TURN_INSTRUCTIONS
        if isinstance(context, ProjectInterviewContext)
        else _TURN_INSTRUCTIONS
    )
    try:
        return instructions[trigger]
    except KeyError as exc:
        raise ValueError(f"Unsupported interview turn trigger: {trigger!r}") from exc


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


def _build_interview_prompt(ctx: InterviewContext) -> str:
    """Fill the shared system prompt with the validated session context."""
    if isinstance(ctx, AdaptiveInterviewContext):
        return build_adaptive_interview_prompt(ctx)
    if isinstance(ctx, ProjectInterviewContext):
        return build_project_interview_prompt(ctx)

    if not isinstance(ctx, StandardInterviewContext):
        raise TypeError("Unsupported interview context mode")
    return INTERVIEW_PROMPT.format(
        company_name=ctx.company_name or "(not specified)",
        position=ctx.position,
        interview_level=ctx.difficulty,
        interview_type=ctx.interview_type,
        interview_duration=f"{ctx.duration_minutes} minutes",
        interview_language="English",
        interview_type_guidance=get_interview_type_guidance(ctx.interview_type),
        level_guidance=get_level_guidance(ctx.difficulty),
        focus_areas=ctx.focus_areas or "(none)",
        resume=ctx.resume_text[:MAX_RESUME_CHARS],
        job_description=ctx.jd_text[:MAX_JD_CHARS],
        github_projects=_github_projects_text(ctx),
    )
