"""Pydantic response schema for resume bullet and project recommendations."""

from typing import Literal

from pydantic import field_validator

from .llm_base import LLMResultModel


class RewriterResponse(LLMResultModel):
    tailored_bullets: list[str]
    project_recommendation_type: Literal["GITHUB_MATCH", "BUILD_SUGGESTION"]
    project_advice_message: str

    @field_validator("tailored_bullets")
    @classmethod
    def require_nonempty_bullets(cls, bullets: list[str]) -> list[str]:
        if any(not bullet for bullet in bullets):
            raise ValueError("Tailored bullets cannot be empty")
        return bullets

    @field_validator("project_advice_message")
    @classmethod
    def require_project_advice(cls, message: str) -> str:
        if not message:
            raise ValueError("Project advice message cannot be empty")
        return message
