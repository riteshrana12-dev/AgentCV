"""LLM output contract for report summary and candidate recommendations."""

from ai_engine.schemas.interview_evaluation_schema import Recommendations, StrictModel


class RecommendationResult(StrictModel):
    executiveSummary: str
    recommendations: Recommendations
