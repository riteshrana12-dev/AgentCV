"""Small, durable Redis snapshots for resume job progress and reconnects."""

import json
from datetime import UTC, datetime
from typing import Any

PROGRESS_TTL_SECONDS = 60 * 60 * 24 * 7


def _redis():
    # Lazy import avoids a module cycle: the worker owns the shared Redis connection.
    from ai_engine.queues.worker import redis_conn

    return redis_conn


def progress_key(resume_id: str) -> str:
    return f"resume-progress:{resume_id}"


def job_key(resume_id: str) -> str:
    return f"resume-job:{resume_id}"


def read_progress(resume_id: str) -> dict[str, Any] | None:
    value = _redis().get(progress_key(resume_id))
    return json.loads(value) if value else None


def write_progress(resume_id: str, **fields: Any) -> dict[str, Any]:
    previous = read_progress(resume_id) or {"sequence": 0, "stages": []}
    snapshot = {
        **previous,
        **fields,
        "analysisId": resume_id,
        "sequence": int(previous.get("sequence", 0)) + 1,
        "timestamp": datetime.now(UTC).isoformat(),
    }
    _redis().setex(progress_key(resume_id), PROGRESS_TTL_SECONDS, json.dumps(snapshot))
    return snapshot


def delete_progress(resume_id: str) -> None:
    _redis().delete(progress_key(resume_id), job_key(resume_id))
