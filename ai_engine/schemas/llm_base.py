"""Shared strict configuration for LLM response models."""

from pydantic import BaseModel, ConfigDict


class LLMResultModel(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )
