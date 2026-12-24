"""Validated result for comparing adaptive-interview evidence with history."""

from typing import Literal

from pydantic import Field, model_validator

from ai_engine.schemas.interview_evaluation_schema import Score, StrictModel


class AdaptiveProgressItem(StrictModel):
    competency: str = Field(min_length=1)
    status: Literal[
        "improved",
        "persistent_gap",
        "new_gap",
        "demonstrated_strength",
        "unassessed",
    ]
    previousScore: Score = Field(ge=0, le=100)
    currentScore: Score = Field(ge=0, le=100)
    previousEvidence: list[str] = Field(default_factory=list)
    currentEvidenceTurns: list[int] = Field(default_factory=list)
    rationale: str = Field(min_length=1)

    @model_validator(mode="after")
    def unassessed_has_no_current_score(self):
        if self.status == "unassessed" and (
            self.currentScore is not None or self.currentEvidenceTurns
        ):
            raise ValueError("Unassessed competencies cannot contain current scores or evidence turns.")
        if self.status != "unassessed" and self.currentScore is None:
            raise ValueError("Assessed progress items require a current score.")
        return self


class AdaptiveProgressAnalysis(StrictModel):
    summary: str = Field(min_length=1)
    comparisons: list[AdaptiveProgressItem] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)


class AdaptiveProgressProposalItem(StrictModel):
    """LLM classification proposal; application code attaches scores and evidence."""

    competency: str = Field(min_length=1)
    status: Literal[
        "improved",
        "persistent_gap",
        "new_gap",
        "demonstrated_strength",
        "unassessed",
    ]
    historicalCompetencies: list[str] = Field(default_factory=list)
    rationale: str = Field(min_length=1)


class AdaptiveProgressProposal(StrictModel):
    summary: str = Field(min_length=1)
    proposals: list[AdaptiveProgressProposalItem] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
