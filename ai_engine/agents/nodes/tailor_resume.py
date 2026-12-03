import json

from ai_engine.agents.state import AgentState
from ai_engine.agents.system_prompts.tailor_resume_prompt import TAILOR_RESUME_PROMPT
from ai_engine.services.llm_service import generate_json

# BUILD PROMPT
def _json_prompt(state: AgentState) -> str:
    requirements = {
        "matched_skills": state.get("matched_skills", []),
        "missing_skills": state.get("missing_skills", {}),
        "requirement_analysis": state.get("requirement_analysis", []),
        "experience_evidence": state.get("experience_evidence", []),
    }

    prompt = TAILOR_RESUME_PROMPT.format(
        requirements=json.dumps(requirements,indent=2),
        raw_resume=state["raw_resume"],
        raw_jd=state["raw_jd"],
        formatting_alerts=json.dumps(state.get("formatting_alerts",[]),indent=2),
        weak_verbs=json.dumps(state.get("weak_verbs" ,[]),indent=2),
        curation_signals=json.dumps(state.get("curation_signals", {}),indent=2)
    )
    return prompt


# VALIDATE GENERATED RESUME
def _validate_tailored_resume(result: dict):

    if not isinstance(result["name"], str):
        raise ValueError("Invalid candidate name")

    if not isinstance(result["contact"], str):
        raise ValueError("Invalid contact details")

    sections = result["sections"]

    if not isinstance(sections, list) or not sections:

        raise ValueError(
            "Resume sections must be a non-empty list"
        )

    for section in sections:

        if not isinstance(section, dict):

            raise ValueError(
                "Invalid resume section"
            )

        title = section.get("title")

        lines = section.get("lines")

        if (
            not isinstance(title, str)
            or not title.strip()
        ):

            raise ValueError(
                "Invalid resume section title"
            )

        if (
            not isinstance(lines, list)
            or not lines
        ):

            raise ValueError(
                "Resume section contains no lines"
            )

        if not all(
            isinstance(line, str) and line.strip()
            for line in lines
        ):

            raise ValueError(
                "Invalid resume section content"
            )

# NORMALIZE RESULT
def _normalize_result(result: dict) -> dict:
    sections = []
    for section in result.get("sections", []):
        title = str(section.get("title", "")).strip()
        lines = [str(line).strip() for line in section.get("lines", []) if str(line).strip()]
        if title and lines:
            sections.append({"title": title, "lines": lines})
    return {
        "name": str(result.get("name", "Candidate")).strip() or "Candidate",
        "contact": str(result.get("contact", "")).strip(),
        "sections": sections,
    }


# TAILOR RESUME NODE
def tailor_resume_node(state: AgentState) -> dict:
    """Build the complete JD-aligned resume consumed by the exporter."""

    # 1. Prepare existing prompt

    prompt = _json_prompt(state)

    # 2. Generate tailored resume with fallback
    result = generate_json(
        prompt=prompt,
        temperature=0.2,
        operation="resume_tailoring",
        required_fields=(
            "name",
            "contact",
            "sections"
        ),
        validator=_validate_tailored_resume
    )

    # 3. Normalize structured resume

    tailored_resume = _normalize_result(result)

   
    # 4. Return updated state
    return {"tailored_resume": tailored_resume}
