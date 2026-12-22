"""Search YouTube for real learning videos using the YouTube Data API v3."""

import logging
import os
from typing import Any

import httpx

logger = logging.getLogger(__name__)
YOUTUBE_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"


async def search_youtube_videos(
    query: str,
    *,
    max_results: int = 3,
    language: str = "en",
) -> list[dict[str, Any]]:
    """Return 4-20 minute Science & Technology videos for a learning query.

    Requires YOUTUBE_DATA_API_KEY. Returns an empty list when the key is absent
    or the lookup fails so resource search cannot fail roadmap generation.
    """
    query = query.strip()
    api_key = os.getenv("YOUTUBE_DATA_API_KEY", "").strip()
    if not query or not api_key:
        if query and not api_key:
            logger.warning(
                "Skipping YouTube resource search: YOUTUBE_DATA_API_KEY is not configured"
            )
        return []

    params = {
        "key": api_key,
        "part": "snippet",
        "q": query,
        "type": "video",
        # Shorts are under four minutes. Keeping roadmap videos to medium
        # duration yields focused 4-20 minute learning material.
        "videoDuration": "medium",
        "videoCategoryId": "28",  # Science & Technology
        "maxResults": max(1, min(max_results, 5)),
        "relevanceLanguage": language[:2].lower(),
        "safeSearch": "moderate",
    }
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            response = await client.get(YOUTUBE_SEARCH_URL, params=params)
            if response.is_error:
                # Never log the request URL: Google's URL includes the API key.
                try:
                    error_payload = response.json().get("error", {})
                    provider_message = str(error_payload.get("message", ""))[:300]
                except (ValueError, AttributeError):
                    provider_message = ""
                logger.warning(
                    "YouTube resource search returned HTTP %s%s",
                    response.status_code,
                    f" | provider_message={provider_message}" if provider_message else "",
                )
                return []
            payload = response.json()
    except httpx.HTTPError as error:
        logger.warning("YouTube resource search failed | error_type=%s", type(error).__name__)
        return []
    except ValueError:
        logger.warning("YouTube resource search returned invalid JSON")
        return []

    if payload.get("error"):
        provider_error = payload["error"]
        logger.warning(
            "YouTube resource search returned an API error | code=%s | reason=%s",
            provider_error.get("code", "unknown"),
            str(provider_error.get("message", "unknown error"))[:300],
        )
        return []

    videos = []
    for item in payload.get("items", []):
        video_id = item.get("id", {}).get("videoId")
        snippet = item.get("snippet", {})
        if not video_id:
            continue
        videos.append(
            {
                "type": "youtube",
                "title": snippet.get("title", "YouTube learning video"),
                "url": f"https://www.youtube.com/watch?v={video_id}",
                "description": snippet.get("description", "")[:400],
                "channelTitle": snippet.get("channelTitle", ""),
                "publishedAt": snippet.get("publishedAt"),
            }
        )
    logger.info("YouTube resource search completed | result_count=%s", len(videos))
    return videos
