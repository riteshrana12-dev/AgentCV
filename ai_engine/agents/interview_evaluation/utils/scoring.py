"""Existing aggregate scoring rules shared with the evaluation finalizer."""

from ai_engine.schemas.interview_evaluation_schema import DimensionScores

DIMENSION_WEIGHTS = {
    "technicalAccuracy": 0.30,
    "problemSolving": 0.20,
    "depthOfKnowledge": 0.15,
    "practicalApplication": 0.15,
    "answerRelevance": 0.10,
    "communication": 0.10,
}


def overall_score(scores: DimensionScores) -> float | None:
    values = scores.model_dump()
    available = [
        (values[name], weight)
        for name, weight in DIMENSION_WEIGHTS.items()
        if values[name] is not None
    ]
    if not available:
        return None
    total = sum(value * weight for value, weight in available)
    return round(total / sum(weight for _, weight in available), 2)


def performance_level(score: float | None) -> str:
    if score is None:
        return "insufficient_data"
    if score >= 85:
        return "exceptional"
    if score >= 70:
        return "strong"
    if score >= 55:
        return "competent"
    return "developing"
