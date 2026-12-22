"""Pydantic response schema for generated candidate outreach assets."""

from pydantic import field_validator

from ai_engine.schemas.llm_base import LLMResultModel


class GeneratorResponse(LLMResultModel):
    cover_letter: str
    cold_email: str
    linkedin_message: str

    @field_validator("cover_letter", "cold_email", "linkedin_message")
    @classmethod
    def require_nonempty_asset(cls, value: str) -> str:
        if not value:
            raise ValueError("Generated outreach content cannot be empty")
        return value
