"""Shared evidence and dimension schemas for experience scoring."""

from pydantic import Field, model_validator

from ai_engine.schemas.llm_base import LLMResultModel


class ExperienceEvidence(LLMResultModel):
    id: str = Field(pattern=r"^E[1-9][0-9]*$")
    source: str
    relevant_requirement: str
    evidence: str
    relevance_score: int = Field(ge=0, le=100)


class ExperienceDimension(LLMResultModel):
    score: int | None = Field(ge=0, le=100)
    evidence_ids: list[str]
    reason: str = Field(min_length=1, max_length=700)


class ExperienceDimensions(LLMResultModel):
    technical_experience: ExperienceDimension
    responsibility_alignment: ExperienceDimension
    experience_level_and_type: ExperienceDimension
    technical_depth: ExperienceDimension
    evidence_strength: ExperienceDimension


def validate_experience_evidence_references(
    dimensions: ExperienceDimensions,
    evidence: list[ExperienceEvidence],
) -> None:
    evidence_ids = [item.id for item in evidence]
    if len(evidence_ids) != len(set(evidence_ids)):
        raise ValueError("experience_evidence IDs must be unique")

    known_ids = set(evidence_ids)
    for dimension_name, dimension in dimensions:
        unknown_ids = set(dimension.evidence_ids) - known_ids
        if unknown_ids:
            raise ValueError(
                f"{dimension_name} references unknown evidence IDs: "
                f"{', '.join(sorted(unknown_ids))}"
            )

    if all(dimension.score is None for _, dimension in dimensions):
        raise ValueError("At least one experience dimension must be scored")


class ExperienceEvidenceResponse(LLMResultModel):
    experience_dimensions: ExperienceDimensions
    experience_evidence: list[ExperienceEvidence]

    @model_validator(mode="after")
    def validate_references(self):
        validate_experience_evidence_references(
            self.experience_dimensions,
            self.experience_evidence,
        )
        return self
