"""Prepare the user-selected GitHub project context before interview startup."""

from __future__ import annotations

import hmac
import logging
import os

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from ai_engine.tools.github_project_tool import (
    GithubProjectContextError,
    fetch_selected_github_project,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/interview", tags=["Project Interview"])


class ProjectContextRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=39)
    repository_name: str = Field(min_length=1, max_length=100)


@router.post("/prepare-project-context")
async def prepare_project_context(
    request: ProjectContextRequest,
    x_worker_secret: str | None = Header(default=None),
):
    """Return a bounded context for exactly one public repository to Node."""
    expected_secret = os.getenv("WORKER_SECRET", "")
    if not expected_secret or not x_worker_secret or not hmac.compare_digest(
        x_worker_secret, expected_secret
    ):
        raise HTTPException(status_code=401, detail="Unauthorized")

    try:
        project = await fetch_selected_github_project(
            request.username,
            request.repository_name,
        )
        logger.info(
            "Prepared selected GitHub project context | username=%s | repository=%s | commits=%s | readme_chars=%s",
            request.username,
            request.repository_name,
            len(project["recent_commits"]),
            len(project["readme"]),
        )
        return {"project": project}
    except GithubProjectContextError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except Exception as exc:
        logger.warning(
            "Selected GitHub project preparation failed | username=%s | repository=%s | error_type=%s",
            request.username,
            request.repository_name,
            type(exc).__name__,
        )
        raise HTTPException(
            status_code=503,
            detail="GitHub project context is temporarily unavailable.",
        ) from exc
