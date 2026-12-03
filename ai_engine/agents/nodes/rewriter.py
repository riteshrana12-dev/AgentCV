import json
import asyncio
# import logging
# logger = logging.getLogger("uvicorn")

from ai_engine.agents.state import AgentState
from ai_engine.tools.github_tool import fetch_github_user_repos
from ai_engine.agents.system_prompts.rewriter_prompt import REWRITER_PROMPT
from ai_engine.services.llm_service import generate_json


def _validate_rewriter_result(result: dict):

    if not isinstance(
        result["tailored_bullets"],
        list
    ):

        raise ValueError(
            "tailored_bullets must be a list"
        )

    if not isinstance(
        result["project_recommendation_type"],
        str
    ):

        raise ValueError(
            "Invalid project recommendation type"
        )

    if not isinstance(
        result["project_advice_message"],
        str
    ):

        raise ValueError(
            "Invalid project advice message"
        )


def rewriter_bullets_node(state: AgentState)-> dict:

    # 1. Default GitHub context
    github_context = "No GitHub username provided. Proceeding with resume bullet rewrite only."
    github_username = state.get("github_username")

    # 2. Python-controlled GitHub tool execution
    if github_username:
        try:
            repos = asyncio.run(fetch_github_user_repos(github_username))
            github_context = f"Public Repositories & Tech Stack: {repos}"

        except Exception as e:
            github_context = f"Could not fetch Github data: {str(e)}"


    # client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

    prompt = REWRITER_PROMPT.format(
        missing_skills=json.dumps(state.get("missing_skills", {}), indent=2),
        requirement_analysis=json.dumps(state.get("requirement_analysis", []), indent=2),
        experience_evidence=json.dumps(state.get("experience_evidence", []), indent=2),
        github_context=github_context,
        raw_resume=state["raw_resume"],
        raw_jd=state["raw_jd"]
    )


    # 4. LLM generation with provider fallback
    result = generate_json(
        prompt=prompt,
        temperature=0.2,
        operation="resume_bullet_rewriter",
        required_fields=(
            "tailored_bullets",
            "project_recommendation_type",
            "project_advice_message"
        ),
        validator=_validate_rewriter_result
    )


    # print(f"rewritter node: {result}")
    # print("AgentState in rewritter  ",state)

    return {
    "tailored_bullets": result["tailored_bullets"],
    "project_recommendation_type": result["project_recommendation_type"],
    "project_advice_message": result["project_advice_message"],
}
