"""LLM stage for rubric, communication, and role-alignment assessment."""

import json
import logging

from ai_engine.agents.interview_evaluation.prompts.performance_analyzer import PERFORMANCE_ANALYZER_PROMPT
from ai_engine.agents.interview_evaluation.prompts.adaptive_performance_analyzer import ADAPTIVE_PERFORMANCE_ANALYZER_PROMPT
from ai_engine.agents.interview_evaluation.prompts.project_performance_analyzer import PROJECT_PERFORMANCE_ANALYZER_PROMPT
from ai_engine.agents.interview_evaluation.schemas.performance_analysis import PerformanceAnalysisResult
from ai_engine.services.llm_service import generate_json

logger = logging.getLogger("uvicorn")


def analyze_performance_node(state: dict) -> dict:
    context = state["interview_configuration"]
    if context["mode"] == "adaptive":
        prompt = ADAPTIVE_PERFORMANCE_ANALYZER_PROMPT.format(
            learning_track=context["learningTrack"] or "Personalized learning",
            question_evaluations=json.dumps(state["question_evaluations"], ensure_ascii=False, separators=(",", ":")),
            candidate_turns=json.dumps(state["candidate_turns"], ensure_ascii=False, separators=(",", ":")),
        )
    elif context["mode"] == "project":
        prompt = PROJECT_PERFORMANCE_ANALYZER_PROMPT.format(
            level=context["level"],
            project_context=json.dumps(
                context.get("projectContext") or {},
                ensure_ascii=False,
                separators=(",", ":"),
            )[:18_000],
            question_evaluations=json.dumps(
                state["question_evaluations"],
                ensure_ascii=False,
                separators=(",", ":"),
            ),
            candidate_turns=json.dumps(
                state["candidate_turns"],
                ensure_ascii=False,
                separators=(",", ":"),
            ),
        )
    else:
        prompt = PERFORMANCE_ANALYZER_PROMPT.format(
            position=context["position"],
            level=context["level"],
            interview_type=context["type"],
            focus_areas=context["focusAreas"] or "Not specified",
            job_description=str(context["jobDescription"])[:16000],
            resume_text=str(context["resumeText"] or "Not provided")[:12000],
            question_evaluations=json.dumps(state["question_evaluations"], ensure_ascii=False, separators=(",", ":")),
            candidate_turns=json.dumps(state["candidate_turns"], ensure_ascii=False, separators=(",", ":")),
        )
    generated = generate_json(
        prompt=prompt,
        schema=PerformanceAnalysisResult,
        temperature=0.1,
        operation="interview_performance_analysis",
    )
    result = PerformanceAnalysisResult.model_validate(generated).model_dump(mode="json")
    logger.info("Interview performance analyzed | interview_id=%s", state["interview_id"])
    return {"performance_analysis": result}
