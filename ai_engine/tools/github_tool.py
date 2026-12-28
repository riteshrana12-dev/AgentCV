"""Fetch a small, relevant slice of public GitHub project context."""

import asyncio
import base64
import logging
import re
from typing import Any

import httpx

logger = logging.getLogger(__name__)

_STOP_WORDS = {
    "about",
    "after",
    "again",
    "also",
    "application",
    "applications",
    "build",
    "built",
    "candidate",
    "common",
    "create",
    "develop",
    "developed",
    "development",
    "experience",
    "for",
    "from",
    "have",
    "into",
    "make",
    "platform",
    "project",
    "projects",
    "role",
    "service",
    "services",
    "should",
    "software",
    "system",
    "systems",
    "that",
    "their",
    "this",
    "using",
    "with",
    "work",
    "your",
}


def _tokens(value: str) -> set[str]:
    return {
        token
        for token in re.findall(r"[a-z0-9+#.]+", value.lower())
        if (len(token) > 1 or token in {"c", "r"}) and token not in _STOP_WORDS
    }


def _contains_project_name(resume_text: str, repo_name: str) -> bool:
    resume_terms = re.findall(r"[a-z0-9+#.]+", resume_text.lower())
    name_terms = re.findall(r"[a-z0-9+#.]+", repo_name.lower())
    if not name_terms:
        return False
    size = len(name_terms)
    return any(
        resume_terms[index : index + size] == name_terms
        for index in range(len(resume_terms) - size + 1)
    )


def _repository_rank(
    repo: dict[str, Any], resume_text: str, jd_text: str
) -> tuple[float, bool, int]:
    """Prefer resume-named projects and JD-relevant metadata."""
    name = str(repo.get("name") or "")
    description = str(repo.get("description") or "")
    topics = " ".join(str(topic) for topic in repo.get("topics", []))
    language = str(repo.get("language") or "")
    name_tokens = _tokens(name)
    resume_tokens = _tokens(resume_text)
    jd_tokens = _tokens(jd_text)
    metadata_tokens = _tokens(f"{name} {description} {topics} {language}")

    name_match = bool(name_tokens) and (
        _contains_project_name(resume_text, name)
        or (len(name_tokens) >= 2 and name_tokens.issubset(resume_tokens))
    )
    jd_match = len(jd_tokens & metadata_tokens) / max(1, len(jd_tokens))
    resume_match = len(resume_tokens & metadata_tokens) / max(1, len(resume_tokens))
    matching_jd_terms = len(jd_tokens & metadata_tokens)
    score = 4.0 * name_match + 2.0 * jd_match + 0.25 * resume_match
    return score, name_match, matching_jd_terms


async def fetch_relevant_github_repos(
    username: str,
    *,
    resume_text: str = "",
    jd_text: str = "",
    metadata_limit: int = 20,
    selected_limit: int = 5,
    max_readme_chars: int = 3000,
) -> list[dict[str, Any]]:
    """Fetch metadata for up to 20 public repos, rank locally, then read only the shortlist."""
    username = username.strip().removeprefix("@").strip()
    if not username:
        return []

    metadata_limit = max(1, min(metadata_limit, 20))
    selected_limit = max(1, min(selected_limit, 5))
    headers = {
        "User-Agent": "AgentCV",
        "Accept": "application/vnd.github+json",
    }

    # Keep optional enrichment bounded so it cannot stall interview setup.
    async with httpx.AsyncClient(timeout=4.0, headers=headers) as client:
        response = await client.get(
            f"https://api.github.com/users/{username}/repos",
            params={"sort": "updated", "per_page": min(metadata_limit * 3, 100)},
        )
        if response.status_code == 404:
            return []
        response.raise_for_status()

        # Filter forks before ranking so copied projects do not take shortlist slots.
        repos = [
            repo for repo in response.json() if not repo.get("fork")
        ][:metadata_limit]
        ranked_repos = [
            (index, repo, _repository_rank(repo, resume_text, jd_text))
            for index, repo in enumerate(repos)
        ]
        relevant_repos = [
            item for item in ranked_repos if item[2][1] or item[2][2] > 0
        ]
        ranked = sorted(
            relevant_repos,
            key=lambda item: (
                -item[2][0],
                item[0],  # GitHub's updated order is only a tie-breaker.
            ),
        )[:selected_limit]
        shortlisted = [repo for _index, repo, _rank in ranked]
        semaphore = asyncio.Semaphore(4)

        async def build_repo_context(
            repo: dict[str, Any], resume_project_match: bool
        ) -> dict[str, Any]:
            repo_name = str(repo.get("name") or "")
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
                "resume_project_match": resume_project_match,
            }

        return await asyncio.gather(
            *(build_repo_context(repo, rank[1]) for _index, repo, rank in ranked)
        )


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
