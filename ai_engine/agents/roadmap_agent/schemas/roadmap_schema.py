"""Validated intermediate and callback schemas for learning roadmaps."""

from typing import Literal

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    """Reject unexpected fields in roadmap model output and callback data."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class RoadmapResource(StrictModel):
    type: Literal["youtube"] = "youtube"
    title: str = Field(min_length=1, max_length=300)
    url: AnyHttpUrl
    description: str | None = Field(default=None, max_length=1000)


class RoadmapStep(StrictModel):
    type: Literal["learn", "practice", "reflect", "reassess"] = "learn"
    title: str = Field(min_length=1, max_length=180)
    description: str = Field(min_length=1, max_length=2000)
    estimatedMinutes: int | None = Field(default=None, ge=1, le=600)
    documentationTopics: list[str] = Field(default_factory=list, max_length=5)
    resourceQueries: list[str] = Field(default_factory=list, max_length=1)
    resources: list[RoadmapResource] = Field(default_factory=list, max_length=3)


class RoadmapGoal(StrictModel):
    skill: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=180)
    rationale: str = Field(min_length=1, max_length=1500)
    evidence: str | None = Field(default=None, max_length=1500)
    priority: Literal["high", "medium", "low"] = "medium"
    steps: list[RoadmapStep] = Field(min_length=1, max_length=4)


class LearningRoadmapPlan(StrictModel):
    """LLM plan; resourceQueries are resolved by tools before callback."""

    title: str = Field(min_length=1, max_length=180)
    summary: str | None = Field(default=None, max_length=3000)
    targetDurationWeeks: int | None = Field(default=None, ge=1, le=52)
    weeklyCommitmentMins: int | None = Field(default=None, ge=1, le=2400)
    goals: list[RoadmapGoal] = Field(min_length=1, max_length=5)

