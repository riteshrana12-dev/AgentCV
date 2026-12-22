"""Pydantic response schema for the JD-tailored resume node."""

from pydantic import field_validator

from ai_engine.schemas.llm_base import LLMResultModel


class ResumeSection(LLMResultModel):
    title: str
    lines: list[str]

    @field_validator("title")
    @classmethod
    def require_title(cls, title: str) -> str:
        if not title:
            raise ValueError("Resume section title cannot be empty")
        return title

    @field_validator("lines")
    @classmethod
    def require_nonempty_lines(cls, lines: list[str]) -> list[str]:
        if not lines or any(not line for line in lines):
            raise ValueError("Resume sections must contain nonempty lines")
        return lines


class TailoredResumeResponse(LLMResultModel):
    name: str
    contact: str
    sections: list[ResumeSection]

    @field_validator("sections")
    @classmethod
    def require_sections(cls, sections: list[ResumeSection]) -> list[ResumeSection]:
        if not sections:
            raise ValueError("Resume must contain at least one section")
        return sections
