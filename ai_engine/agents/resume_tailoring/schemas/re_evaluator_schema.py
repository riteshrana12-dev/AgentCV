"""Pydantic response schema for tailored-resume claim evaluation."""

from pydantic import Field

from ai_engine.schemas.llm_base import LLMResultModel


class UnsupportedClaim(LLMResultModel):
    claim: str
    reason: str


class SupportedImprovement(LLMResultModel):
    improvement: str
    evidence: str


class ReEvaluatorResponse(LLMResultModel):
    experience_score: float = Field(ge=0, le=100)
    unsupported_claims: list[UnsupportedClaim]
    supported_improvements: list[SupportedImprovement]
    evaluation_reason: str
