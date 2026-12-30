"""LLM stage for question classification and answer-level assessment."""

import json
import logging

from ai_engine.agents.interview_evaluation.prompts.question_evaluator import QUESTION_EVALUATOR_PROMPT
from ai_engine.agents.interview_evaluation.prompts.adaptive_question_evaluator import ADAPTIVE_QUESTION_EVALUATOR_PROMPT
from ai_engine.agents.interview_evaluation.prompts.project_question_evaluator import PROJECT_QUESTION_EVALUATOR_PROMPT
from ai_engine.agents.interview_evaluation.schemas.question_evaluation import QuestionEvaluationResult
from ai_engine.agents.interview_evaluation.utils.validation import validate_question_references
from ai_engine.services.llm_service import generate_json

logger = logging.getLogger("uvicorn")


def evaluate_questions_node(state: dict) -> dict:
    context = state["interview_configuration"]
    if context["mode"] == "adaptive":
        prompt = ADAPTIVE_QUESTION_EVALUATOR_PROMPT.format(
            learning_track=context["learningTrack"] or "Personalized learning",
            transcript=json.dumps(state["normalized_transcript"], ensure_ascii=False, separators=(",", ":")),
        )
    elif context["mode"] == "project":
        prompt = PROJECT_QUESTION_EVALUATOR_PROMPT.format(
            level=context["level"],
            project_context=json.dumps(
                context.get("projectContext") or {},
                ensure_ascii=False,
                separators=(",", ":"),
            )[:18_000],
            transcript=json.dumps(
                state["normalized_transcript"],
                ensure_ascii=False,
                separators=(",", ":"),
            ),
        )
    else:
        prompt = QUESTION_EVALUATOR_PROMPT.format(
            position=context["position"],
            level=context["level"],
            interview_type=context["type"],
            focus_areas=context["focusAreas"] or "Not specified",
            job_description=str(context["jobDescription"])[:16000],
            transcript=json.dumps(state["normalized_transcript"], ensure_ascii=False, separators=(",", ":")),
        )
    generated = generate_json(
        prompt=prompt,
        schema=QuestionEvaluationResult,
        temperature=0.1,
        operation="interview_question_evaluation",
        validator=lambda result: validate_question_references(result, state),
    )
    result = QuestionEvaluationResult.model_validate(generated).model_dump(mode="json")
    logger.info("Interview questions evaluated | interview_id=%s | question_count=%s", state["interview_id"], len(result["questionEvaluations"]))
    return {"question_evaluations": result}
