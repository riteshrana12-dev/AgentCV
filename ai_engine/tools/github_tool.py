import asyncio
import base64
import logging
from typing import Any

import httpx

logger = logging.getLogger(__name__)


async def fetch_github_user_repos(
    username: str,
    max_repos: int = 10,
    *,
    max_readme_chars: int | None = None,
) -> list[dict[str, Any]]:
    username = username.strip().removeprefix("@").strip()
    if not username:
        return []

    repo_limit = max(1, min(max_repos, 100))
    url = f"https://api.github.com/users/{username}/repos"
    headers = {
        "User-Agent": "AgentCV",
        "Accept": "application/vnd.github+json",
    }

    async with httpx.AsyncClient(timeout=10.0, headers=headers) as client:
        response = await client.get(
            url,
            params={"sort": "updated", "per_page": min(repo_limit * 3, 100)},
        )
        if response.status_code == 404:
            return []
        response.raise_for_status()
        repos = [repo for repo in response.json() if not repo.get("fork")][
            :repo_limit
        ]

        semaphore = asyncio.Semaphore(4)

        async def build_repo_context(repo: dict[str, Any]) -> dict[str, Any]:
            repo_name = repo.get("name") or ""
            async with semaphore:
                try:
                    readme = await fetch_repo_readme(
                        username,
                        repo_name,
                        client=client,
                        max_chars=max_readme_chars,
                    )
                except (httpx.HTTPError, ValueError, KeyError) as exc:
                    logger.warning(
                        "Could not fetch GitHub README for %s/%s: %s",
                        username,
                        repo_name,
                        exc,
                    )
                    readme = ""

            return {
                "name": repo_name,
                "description": repo.get("description") or "No description provided.",
                "language": repo.get("language") or "Not specified",
                "stars": repo.get("stargazers_count", 0),
                "url": repo.get("html_url") or "",
                "topics": repo.get("topics", []),
                "readme": readme,
            }

        return await asyncio.gather(*(build_repo_context(repo) for repo in repos))


async def fetch_repo_readme(
    username: str,
    repo: str,
    *,
    client: httpx.AsyncClient | None = None,
    max_chars: int | None = None,
) -> str:
    if not repo:
        return ""
    url = f"https://api.github.com/repos/{username}/{repo}/readme"

    if client is None:
        async with httpx.AsyncClient(
            timeout=10.0,
            headers={
                "User-Agent": "AgentCV",
                "Accept": "application/vnd.github+json",
            },
        ) as owned_client:
            return await fetch_repo_readme(
                username,
                repo,
                client=owned_client,
                max_chars=max_chars,
            )

    response = await client.get(url)
    if response.status_code == 404:
        return ""
    response.raise_for_status()
    payload = response.json()
    encoded_content = "".join(payload.get("content", "").split())
    if not encoded_content:
        return ""
    content = base64.b64decode(encoded_content).decode("utf-8", errors="replace")
    return content[:max_chars] if max_chars is not None else content

