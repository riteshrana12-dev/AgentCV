"""LLM output contract for the non-recommendation report analysis."""

from pydantic import Field

from ai_engine.schemas.interview_evaluation_schema import (
    CommunicationAnalysis,
    CompetencyEvaluation,
    DimensionScores,
    JobAlignmentAnalysis,
    ResumeClaimEvaluation,
    SpeechAnalytics,
    Strength,
    StrictModel,
    TypeSpecificAnalysis,
    Weakness,
)


class PerformanceAnalysisResult(StrictModel):
    dimensionScores: DimensionScores
    competencyEvaluations: list[CompetencyEvaluation] = Field(default_factory=list)
    communicationAnalysis: CommunicationAnalysis
    strengths: list[Strength] = Field(default_factory=list)
    weaknesses: list[Weakness] = Field(default_factory=list)
    speechAnalytics: SpeechAnalytics
    jobAlignmentScore: float | None = Field(ge=0, le=100)
    jobAlignmentAnalysis: JobAlignmentAnalysis | None
    resumeClaimEvaluations: list[ResumeClaimEvaluation] | None
    typeSpecificAnalysis: TypeSpecificAnalysis
