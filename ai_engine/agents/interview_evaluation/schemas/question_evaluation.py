"""LLM output contract for transcript question mapping and assessment."""

from pydantic import Field

from ai_engine.schemas.interview_evaluation_schema import QuestionEvaluation, StrictModel


class QuestionEvaluationResult(StrictModel):
    questionEvaluations: list[QuestionEvaluation] = Field(default_factory=list)
