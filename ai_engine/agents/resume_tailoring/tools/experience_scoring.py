"""Deterministic scoring shared by the original and tailored evaluators."""

from ai_engine.agents.resume_tailoring.schemas.experience_evaluation import (
    ExperienceDimensions,
)

EXPERIENCE_SCORING_VERSION = "experience-v1"

_EXPERIENCE_DIMENSION_WEIGHTS = {
    "technical_experience": 30,
    "responsibility_alignment": 25,
    "experience_level_and_type": 20,
    "technical_depth": 15,
    "evidence_strength": 10,
}


def calculate_experience_score(dimensions: ExperienceDimensions) -> int:
    """Calculate the weighted score from schema-validated dimensions."""
    weighted_total = 0
    applicable_weight = 0

    for dimension_name, weight in _EXPERIENCE_DIMENSION_WEIGHTS.items():
        score = getattr(dimensions, dimension_name).score
        if score is None:
            continue
        weighted_total += score * weight
        applicable_weight += weight

    if applicable_weight == 0:
        raise ValueError("Cannot score experience without an applicable dimension")

    normalized_score = weighted_total / applicable_weight
    return int(normalized_score + 0.5)


def validate_consistent_experience_applicability(
    original: ExperienceDimensions,
    tailored: ExperienceDimensions,
) -> None:
    """Reject tailored evaluations that change which rubric dimensions apply."""
    for dimension_name in _EXPERIENCE_DIMENSION_WEIGHTS:
        original_is_applicable = getattr(original, dimension_name).score is not None
        tailored_is_applicable = getattr(tailored, dimension_name).score is not None
        if original_is_applicable != tailored_is_applicable:
            raise ValueError(
                "Original and tailored evaluations must use consistent dimension "
                f"applicability; mismatch in '{dimension_name}'."
            )
