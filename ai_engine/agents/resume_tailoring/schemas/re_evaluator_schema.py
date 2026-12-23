"""Pydantic response schema for tailored-resume claim evaluation."""

from ai_engine.schemas.llm_base import LLMResultModel
from ai_engine.agents.resume_tailoring.schemas.experience_evaluation import (
    ExperienceEvidenceResponse,
)


class UnsupportedClaim(LLMResultModel):
    claim: str
    reason: str


class SupportedImprovement(LLMResultModel):
    improvement: str
    evidence: str


class ReEvaluatorResponse(ExperienceEvidenceResponse):
    unsupported_claims: list[UnsupportedClaim]
    supported_improvements: list[SupportedImprovement]
    evaluation_reason: str
