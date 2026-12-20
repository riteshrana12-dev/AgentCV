"""Generate an evidence-based career roadmap from interview data."""

import asyncio
import json
import logging
import re
from typing import Any, Callable

from ai_engine.agents.system_prompts.roadmap_generation_prompt import (
    ROADMAP_GENERATION_PROMPT,
)
from ai_engine.schemas.roadmap_schema import LearningRoadmapPlan, RoadmapResource
from ai_engine.services.llm_service import generate_json
from ai_engine.tools.youtube_tool import search_youtube_videos

logger = logging.getLogger("uvicorn")


ProgressCallback = Callable[[str, str], None]


def generate_roadmap(
    roadmap_data: dict[str, Any],
    progress_callback: ProgressCallback | None = None,
) -> dict[str, Any]:
    """Return the final roadmap payload ready for the Node callback."""
    _report_progress(
        progress_callback,
        "generate_plan",
        "Building a learning plan from the interview evidence.",
    )
    plan = _generate_plan(roadmap_data)
    _report_progress(
        progress_callback,
        "find_resources",
        "Finding relevant learning videos for roadmap steps.",
    )
    _attach_video_resources(
        plan,
        progress_callback,
        position=str(roadmap_data.get("position") or ""),
        job_description=str(roadmap_data.get("jobDescription") or ""),
    )
    _report_progress(
        progress_callback,
        "prepare_result",
        "Saving the completed roadmap and its resources.",
    )
    return _serialize_plan(plan)


def _report_progress(
    callback: ProgressCallback | None, stage: str, message: str
) -> None:
    if callback:
        callback(stage, message)


def _generate_plan(roadmap_data: dict[str, Any]) -> LearningRoadmapPlan:
    """Create a structured plan using interview evidence and role context."""
    prompt = ROADMAP_GENERATION_PROMPT.format(
        position=str(roadmap_data.get("position") or "Not provided"),
        interview_type=str(roadmap_data.get("interviewType") or "Not provided"),
        interview_level=str(roadmap_data.get("interviewLevel") or "Not provided"),
        job_description=str(roadmap_data.get("jobDescription") or "Not provided")[:16000],
        evaluation_json=json.dumps(
            roadmap_data.get("evaluation") or {}, ensure_ascii=False, indent=2
        )[:24000],
        turns_json=json.dumps(
            roadmap_data.get("turns") or [], ensure_ascii=False, indent=2
        )[:24000],
    )
    generated = generate_json(
        prompt=prompt,
        temperature=0.2,
        operation="learning_roadmap_generation",
        schema=LearningRoadmapPlan,
    )
    plan = LearningRoadmapPlan.model_validate(generated)
    logger.info(
        "Roadmap plan generated | goal_count=%s | step_count=%s | search_query_count=%s",
        len(plan.goals),
        sum(len(goal.steps) for goal in plan.goals),
        sum(bool(step.resourceQueries) for goal in plan.goals for step in goal.steps),
    )

    # Never persist URLs or video metadata invented by the model.
    for goal in plan.goals:
        for step in goal.steps:
            step.resources = []
    return plan


def _attach_video_resources(
    plan: LearningRoadmapPlan,
    progress_callback: ProgressCallback | None = None,
    *,
    position: str = "",
    job_description: str = "",
) -> None:
    """Resolve up to six focused learning queries into actual YouTube links."""
    steps_with_queries = []
    for goal in plan.goals:
        for step in goal.steps:
            if step.type not in {"learn", "practice"}:
                continue
            query = (step.resourceQueries[0] if step.resourceQueries else "").strip()
            if not query:
                query = f"{goal.skill} {step.title}"
            query = _contextualize_video_query(
                query,
                position=position,
                skill=goal.skill,
                step_title=step.title,
                job_description=job_description,
            )
            steps_with_queries.append((step, query))
            if len(steps_with_queries) == 6:
                break
        if len(steps_with_queries) == 6:
            break

    if not steps_with_queries:
        logger.info("Roadmap has no learning steps eligible for video resources")
        return

    async def attach() -> None:
        seen_urls: set[str] = set()
        total_results = 0
        for query_index, (step, query) in enumerate(steps_with_queries, start=1):
            try:
                search_results = await search_youtube_videos(
                    query, max_results=2
                )
            except Exception:
                logger.exception(
                    "YouTube roadmap search failed | query_index=%s", query_index
                )
                continue

            for item in search_results:
                url = item.get("url")
                if not url or url in seen_urls:
                    continue
                seen_urls.add(url)
                step.resources.append(
                    RoadmapResource.model_validate(
                        {
                            "type": "youtube",
                            "title": item.get("title") or "YouTube learning video",
                            "url": url,
                            "description": item.get("description") or None,
                        }
                    )
                )
                total_results += 1
            logger.info(
                "Roadmap resource lookup finished | query_index=%s/%s | result_count=%s",
                query_index,
                len(steps_with_queries),
                len(search_results),
            )

        logger.info("Roadmap YouTube resources attached | resource_count=%s", total_results)

    try:
        asyncio.run(attach())
    except Exception:
        # Resource search is optional; a good learning plan should survive a
        # YouTube quota, network, or configuration problem.
        logger.exception("Could not initialize YouTube roadmap search")


def _contextualize_video_query(
    query: str,
    *,
    position: str,
    skill: str,
    step_title: str,
    job_description: str,
) -> str:
    """Add role/domain terms so broad skills don't match an unrelated field."""
    role_context = " ".join((position, skill, step_title, job_description[:4000])).lower()
    software_terms = (
        "software", "developer", "frontend", "front-end",
        "backend", "back-end", "full stack", "full-stack", "web", "react", "node.js",
        "python", "javascript", "typescript", "api", "database", "devops", "cloud",
        "data analyst", "data engineer", "machine learning", "ml engineer", "ai engineer",
        "platform engineer", "qa engineer", "test engineer", "security engineer",
        "site reliability", "quality assurance", "sre",
    )
    software_role = any(term in role_context for term in software_terms)

    core_terms = [query, skill, step_title]
    if position.strip():
        core_terms.append(position)
    if software_role:
        domain = (
            "software architecture and system design"
            if re.search(r"\b(architecture|system design|distributed systems)\b", " ".join(core_terms), re.I)
            else "software engineering"
        )
        core_terms.insert(0, domain)
    elif any(term in role_context for term in ("civil engineer", "structural", "construction", "building design")):
        core_terms.insert(0, "civil engineering")

    # Preserve phrase order while dropping repeated words from model-generated
    # queries and context, which makes the search focused instead of noisy.
    words = re.findall(r"[\w+#./-]+", " ".join(core_terms))
    result: list[str] = []
    seen: set[str] = set()
    for word in words:
        normalized = word.casefold()
        if normalized == "tutorial":
            continue
        if normalized in seen:
            continue
        seen.add(normalized)
        result.append(word)
    return " ".join(result[:16] + ["tutorial"])


def _serialize_plan(plan: LearningRoadmapPlan) -> dict[str, Any]:
    """Serialize callback fields and omit internal video search phrases."""
    return {
        "title": plan.title,
        "summary": plan.summary,
        "targetDurationWeeks": plan.targetDurationWeeks,
        "weeklyCommitmentMins": plan.weeklyCommitmentMins,
        "goals": [
            {
                **goal.model_dump(mode="json", exclude={"steps"}),
                "steps": [
                    step.model_dump(mode="json", exclude={"resourceQueries"})
                    for step in goal.steps
                ],
            }
            for goal in plan.goals
        ],
    }
