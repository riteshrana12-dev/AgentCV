"""Fetch context for one explicitly selected public GitHub repository."""

from __future__ import annotations

import asyncio
import base64
import logging
import os
import re
from typing import Any

import httpx

logger = logging.getLogger(__name__)

GITHUB_API_BASE = "https://api.github.com"
REQUEST_TIMEOUT_SECONDS = 8.0
MAX_README_CHARS = 12_000
MAX_COMMITS = 20
MAX_COMMIT_MESSAGE_CHARS = 500


class GithubProjectContextError(Exception):
    """A user-facing error while preparing a selected repository context."""

    def __init__(self, message: str, status_code: int) -> None:
        super().__init__(message)
        self.status_code = status_code


def _validate_selection(username: str, repository_name: str) -> tuple[str, str]:
    username = username.strip().removeprefix("@").strip()
    repository_name = repository_name.strip()

    # GitHub usernames and repository names are path components in the API URL.
    if not re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?", username):
        raise GithubProjectContextError("Enter a valid GitHub username.", 400)
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", repository_name):
        raise GithubProjectContextError("Enter a valid repository name.", 400)

    return username, repository_name


def _github_headers() -> dict[str, str]:
    headers = {
        "User-Agent": "AgentCV",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _raise_for_github_response(response: httpx.Response) -> None:
    if response.status_code == 404:
        raise GithubProjectContextError(
            "The selected public GitHub repository was not found.", 404
        )
    if response.status_code == 429 or (
        response.status_code == 403
        and response.headers.get("X-RateLimit-Remaining") == "0"
    ):
        raise GithubProjectContextError(
            "GitHub project preparation is temporarily rate-limited. Try again shortly.",
            429,
        )
    if response.is_error:
        raise GithubProjectContextError(
            "GitHub could not provide this repository right now.", 502
        )


async def _fetch_readme(
    client: httpx.AsyncClient, username: str, repository_name: str
) -> str:
    response = await client.get(
        f"{GITHUB_API_BASE}/repos/{username}/{repository_name}/readme"
    )
    if response.status_code == 404:
        return ""
    _raise_for_github_response(response)

    payload = response.json()
    encoded_content = "".join(str(payload.get("content", "")).split())
    if not encoded_content:
        return ""

    content = base64.b64decode(encoded_content).decode("utf-8", errors="replace")
    return content[:MAX_README_CHARS]


async def _fetch_recent_commits(
    client: httpx.AsyncClient, username: str, repository_name: str
) -> list[dict[str, str]]:
    response = await client.get(
        f"{GITHUB_API_BASE}/repos/{username}/{repository_name}/commits",
        params={"per_page": MAX_COMMITS},
    )
    if response.status_code == 404:
        return []
    _raise_for_github_response(response)

    commits: list[dict[str, str]] = []
    for item in response.json():
        commit_data = item.get("commit") or {}
        author_data = commit_data.get("author") or {}
        github_author = item.get("author") or {}
        message = str(commit_data.get("message") or "").splitlines()
        commits.append(
            {
                "sha": str(item.get("sha") or "")[:12],
                "message": (message[0] if message else "")[:MAX_COMMIT_MESSAGE_CHARS],
                "author": str(github_author.get("login") or author_data.get("name") or ""),
                "committed_at": str(author_data.get("date") or ""),
                "url": str(item.get("html_url") or ""),
            }
        )
    return commits


async def fetch_selected_github_project(
    username: str,
    repository_name: str,
) -> dict[str, Any]:
    """Return bounded metadata, README text, and recent commits for one repo.

    This does no repository discovery or ranking: the user-selected repository
    is the only project fetched and included in the resulting interview context.
    """
    username, repository_name = _validate_selection(username, repository_name)

    async with httpx.AsyncClient(
        timeout=REQUEST_TIMEOUT_SECONDS,
        headers=_github_headers(),
        follow_redirects=True,
    ) as client:
        repository_response = await client.get(
            f"{GITHUB_API_BASE}/repos/{username}/{repository_name}"
        )
        _raise_for_github_response(repository_response)
        repository = repository_response.json()

        try:
            readme, commits = await asyncio.gather(
                _fetch_readme(client, username, repository_name),
                _fetch_recent_commits(client, username, repository_name),
            )
        except GithubProjectContextError:
            raise
        except httpx.HTTPError as exc:
            logger.warning(
                "GitHub project details were found, but README or commit retrieval failed for %s/%s (%s)",
                username,
                repository_name,
                type(exc).__name__,
            )
            readme, commits = "", []

    return {
        "owner": username,
        "name": str(repository.get("name") or repository_name),
        "description": str(repository.get("description") or ""),
        "language": repository.get("language"),
        "url": str(repository.get("html_url") or ""),
        "topics": [str(topic) for topic in repository.get("topics", [])],
        "default_branch": str(repository.get("default_branch") or ""),
        "stars": int(repository.get("stargazers_count") or 0),
        "readme": readme,
        "recent_commits": commits,
    }
