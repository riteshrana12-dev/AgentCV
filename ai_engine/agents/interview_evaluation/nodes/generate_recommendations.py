"""LLM stage for report summary and actionable next steps."""

import json
import logging

from ai_engine.agents.interview_evaluation.prompts.recommendation_generator import RECOMMENDATION_GENERATOR_PROMPT
from ai_engine.agents.interview_evaluation.prompts.adaptive_recommendation_generator import ADAPTIVE_RECOMMENDATION_GENERATOR_PROMPT
from ai_engine.agents.interview_evaluation.prompts.project_recommendation_generator import PROJECT_RECOMMENDATION_GENERATOR_PROMPT
from ai_engine.agents.interview_evaluation.schemas.recommendations import RecommendationResult
from ai_engine.agents.interview_evaluation.utils.scoring import overall_score, performance_level
from ai_engine.services.llm_service import generate_json
from ai_engine.schemas.interview_evaluation_schema import DimensionScores

logger = logging.getLogger("uvicorn")


def generate_recommendations_node(state: dict) -> dict:
    context = state["interview_configuration"]
    question_feedback = state["question_evaluations"].get("questionEvaluations", [])
    substantive = [item for item in question_feedback if item["questionType"] != "clarification"]
    answered = sum(bool(item["answered"]) for item in substantive)
    assessed = sum(bool(item["answered"]) and item["score"] is not None for item in substantive)
    score = overall_score(DimensionScores.model_validate(state["performance_analysis"]["dimensionScores"]))
    if not assessed:
        score = None
    aggregate_context = {
        "overallScore": score,
        "performanceLevel": performance_level(score),
        "totalQuestions": len(substantive),
        "answeredQuestions": answered,
        "assessmentCoverage": round(assessed / len(substantive) * 100, 2) if substantive else None,
    }
    if context["mode"] == "adaptive":
        prompt = ADAPTIVE_RECOMMENDATION_GENERATOR_PROMPT.format(
            learning_track=context["learningTrack"] or "Personalized learning",
            aggregate_context=json.dumps(aggregate_context, separators=(",", ":")),
            performance_analysis=json.dumps(state["performance_analysis"], ensure_ascii=False, separators=(",", ":")),
            question_feedback=json.dumps(question_feedback, ensure_ascii=False, separators=(",", ":")),
            adaptive_progress=json.dumps(state.get("adaptive_progress") or {}, ensure_ascii=False, separators=(",", ":")),
        )
    elif context["mode"] == "project":
        prompt = PROJECT_RECOMMENDATION_GENERATOR_PROMPT.format(
            level=context["level"],
            project_context=json.dumps(
                context.get("projectContext") or {},
                ensure_ascii=False,
                separators=(",", ":"),
            )[:18_000],
            aggregate_context=json.dumps(aggregate_context, separators=(",", ":")),
            performance_analysis=json.dumps(
                state["performance_analysis"],
                ensure_ascii=False,
                separators=(",", ":"),
            ),
            question_feedback=json.dumps(
                question_feedback,
                ensure_ascii=False,
                separators=(",", ":"),
            ),
        )
    else:
        prompt = RECOMMENDATION_GENERATOR_PROMPT.format(
            position=context["position"],
            level=context["level"],
            aggregate_context=json.dumps(aggregate_context, separators=(",", ":")),
            performance_analysis=json.dumps(state["performance_analysis"], ensure_ascii=False, separators=(",", ":")),
            question_feedback=json.dumps(question_feedback, ensure_ascii=False, separators=(",", ":")),
        )
    generated = generate_json(
        prompt=prompt,
        schema=RecommendationResult,
        temperature=0.2,
        operation="interview_recommendations",
    )
    result = RecommendationResult.model_validate(generated).model_dump(mode="json")
    logger.info("Interview recommendations generated | interview_id=%s", state["interview_id"])
    return {"recommendation_result": result}
