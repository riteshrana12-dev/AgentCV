from typing import Literal

from pydantic import BaseModel, ConfigDict


class RewriterResponse(BaseModel):

    model_config = ConfigDict(
        extra="forbid"
    )

    tailored_bullets: list[str]

    project_recommendation_type: Literal[
        "GITHUB_MATCH",
        "BUILD_SUGGESTION"
    ]

    project_advice_message: str