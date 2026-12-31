"""Request user-scoped GitHub project context from the authenticated Node backend."""

import os
from urllib.parse import urljoin

import requests


def prepare_resume_github_context(
    resume_id: str,
    resume_text: str,
    jd_text: str,
) -> list[dict]:
    """Ask Node to fetch and rank repositories with the user's GitHub credential."""
    node_host = os.getenv("NODEJS_HOST", "").strip().rstrip("/")
    worker_secret = os.getenv("WORKER_SECRET", "")
    if not node_host or not worker_secret:
        raise RuntimeError("Node GitHub context service is not configured")

    response = requests.post(
        urljoin(f"{node_host}/", "api/v1/internal/workflows/resume-github-context"),
        json={
            "resumeId": resume_id,
            "resumeText": resume_text[:20_000],
            "jdText": jd_text[:10_000],
        },
        headers={"x-worker-secret": worker_secret},
        timeout=25,
    )
    response.raise_for_status()
    payload = response.json()
    if payload.get("unavailable"):
        raise RuntimeError("The connected GitHub account is unavailable")
    projects = payload.get("projects", [])
    if not isinstance(projects, list):
        raise ValueError("Node returned invalid GitHub project context")
    return [project for project in projects[:5] if isinstance(project, dict)]

