import json
import logging

from ai_engine.agents.resume_tailoring.state import AgentState
from ai_engine.agents.resume_tailoring.prompts.rewriter_prompt import REWRITER_PROMPT
from ai_engine.agents.resume_tailoring.schemas.rewriter_schema import RewriterResponse
from ai_engine.services.node_github_context import prepare_resume_github_context
from ai_engine.services.llm_service import generate_json

logger = logging.getLogger(__name__)

def rewriter_bullets_node(state: AgentState) -> dict:
    github_context = "No connected GitHub project context was requested."

    if state.get("include_github_context"):
        try:
            projects = prepare_resume_github_context(
                str(state["resume_id"]),
                state.get("raw_resume", ""),
                state.get("raw_jd", ""),
            )
            github_context = f"Connected GitHub project context: {json.dumps(projects)}"
            logger.info(
                "Resume GitHub enrichment returned %s projects | resume_id=%s",
                len(projects),
                state["resume_id"],
            )
        except Exception as error:
            logger.warning(
                "Resume GitHub enrichment unavailable; continuing without it | resume_id=%s | error_type=%s",
                state.get("resume_id"),
                type(error).__name__,
            )
            github_context = "Connected GitHub project context was unavailable. Continue using the resume and job description only."


    prompt = REWRITER_PROMPT.format(
        missing_skills=json.dumps(state.get("missing_skills", {}), indent=2),
        requirement_analysis=json.dumps(state.get("requirement_analysis", []), indent=2),
        experience_evidence=json.dumps(state.get("experience_evidence", []), indent=2),
        github_context=github_context,
        raw_resume=state["raw_resume"],
        raw_jd=state["raw_jd"]
    )


    result = generate_json(
        prompt=prompt,
        temperature=0.2,
        operation="resume_bullet_rewriter",
        schema=RewriterResponse
    )
    return {
        "tailored_bullets": result["tailored_bullets"],
        "project_recommendation_type": result["project_recommendation_type"],
        "project_advice_message": result["project_advice_message"],
    }
