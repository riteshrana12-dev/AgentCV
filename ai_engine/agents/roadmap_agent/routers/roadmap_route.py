"""Internal endpoints for generating personalized interview learning roadmaps."""

import hmac
import os
import time
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from redis.exceptions import RedisError
from rq.command import send_stop_job_command
from rq.exceptions import InvalidJobOperation, NoSuchJobError
from rq.job import Job
from ai_engine.queues.worker import (
    INTERVIEW_DATA_JOB_RETENTION_SECONDS,
    enqueue_roadmap_generation_task,
    queue_roadmap_generation,
    rq_redis_conn,
)
import logging

logger = logging.getLogger("uvicorn")
router = APIRouter(prefix="/interview", tags=["Learning Roadmap"])


class RoadmapTurn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    idx: int
    role: str
    text: str
    wasInterrupted: bool = False


class InterviewRoadmapRequest(BaseModel):
    """Interview evidence loaded and ownership-checked by the Node backend."""

    model_config = ConfigDict(extra="ignore")
 
    interviewSessionId: str = Field(min_length=1)
    roadmapId: str = Field(min_length=1)
    position: str | None = None
    interviewType: Literal["technical", "behavioral", "mixed"] | None = None
    interviewLevel: str | None = None
    jobDescription: str = Field(min_length=1)
    evaluation: dict
    turns: list[RoadmapTurn]
    callbackUrl: str = Field(min_length=1)


class CancelRoadmapRequest(BaseModel):
    roadmapId: str = Field(min_length=1)
    jobId: str = Field(min_length=1)


def _validate_callback_url(callback_url: str, roadmap_id: str) -> None:
    node_host = os.getenv("NODEJS_HOST", "").strip()
    if not node_host:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Node callback host is not configured.",
        )
    try:
        expected = urlsplit(node_host.rstrip("/"))
        callback = urlsplit(callback_url)
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid roadmap callback URL.",
        ) from error

    if (
        expected.scheme not in {"http", "https"}
        or (callback.scheme, callback.hostname, callback.port)
        != (expected.scheme, expected.hostname, expected.port)
        or callback.path != f"/api/v1/learning-roadmaps/{roadmap_id}/callback"
        or callback.query
        or callback.fragment
        or callback.username
        or callback.password
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Callback URL must target the configured Node roadmap callback.",
        )


@router.post("/learning-roadmap", status_code=status.HTTP_202_ACCEPTED)
def generate_interview_learning_roadmap(
    request_data: InterviewRoadmapRequest,
    req: Request,
):
    """Queue interview roadmap generation and return its job id."""
    worker_secret = os.getenv("WORKER_SECRET", "")
    supplied_secret = req.headers.get("x-worker-secret", "")
    if not worker_secret or not hmac.compare_digest(supplied_secret, worker_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized learning roadmap request.",
        )

    callback_url = str(request_data.callbackUrl)
    _validate_callback_url(callback_url, request_data.roadmapId)
    try:
        job = queue_roadmap_generation.enqueue(
            enqueue_roadmap_generation_task,
            request_data.model_dump(mode="json"),
            callback_url,
            ttl=INTERVIEW_DATA_JOB_RETENTION_SECONDS,
            result_ttl=0,
            failure_ttl=0,
        )
    except Exception as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not queue roadmap generation.",
        ) from error

    logger.info(
        "Learning roadmap queued | roadmap_id=%s | job_id=%s",
        request_data.roadmapId,
        job.id,
    )

    return {
        "status": "queued",
        "roadmapId": request_data.roadmapId,
        "jobId": job.id,
    }


@router.get("/roadmap-generation-status/{job_id}")
def get_roadmap_generation_job_status(job_id: str, request: Request):
    """Expose safe RQ progress to Node while it streams roadmap status to its owner."""
    worker_secret = os.getenv("WORKER_SECRET", "")
    supplied_secret = request.headers.get("x-worker-secret", "")
    if not worker_secret or not hmac.compare_digest(supplied_secret, worker_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized roadmap status request.",
        )

    logger.info("Roadmap worker status requested | job_id=%s", job_id)
    try:
        job = Job.fetch(job_id, connection=rq_redis_conn)
        if job.origin != queue_roadmap_generation.name:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="The roadmap generation job was not found.",
            )
        raw_status = job.get_status(refresh=True)
    except NoSuchJobError:
        logger.info("Roadmap generation job is no longer in Redis | job_id=%s", job_id)
        return {"status": "missing", "progress": None}
    except RedisError as error:
        logger.exception("Could not read roadmap job from Redis | job_id=%s", job_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The roadmap queue is temporarily unavailable.",
        ) from error
    except HTTPException:
        raise
    except Exception as error:
        logger.exception("Could not read roadmap job | job_id=%s", job_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not read roadmap generation status.",
        ) from error

    job_status = getattr(raw_status, "value", str(raw_status))
    try:
        progress = job.meta.get("roadmap_progress")
        if not isinstance(progress, dict):
            progress = None
    except Exception:
        # A metadata read should not make the primary RQ status unavailable.
        logger.exception("Could not read roadmap progress metadata | job_id=%s", job_id)
        progress = None

    logger.info(
        "Roadmap worker status read | job_id=%s | status=%s | progress_available=%s",
        job_id,
        job_status,
        progress is not None,
    )
    return {
        "status": job_status,
        "progress": progress,
        "message": (
            "Roadmap generation failed. Check the AI worker logs and try again."
            if job_status in {"failed", "stopped", "canceled"}
            else None
        ),
    }


@router.post("/roadmap-generation-cancel")
def cancel_roadmap_generation(req: CancelRoadmapRequest, request: Request):
    """Cancel a queued roadmap job or request that its running worker stop."""
    worker_secret = os.getenv("WORKER_SECRET", "")
    supplied_secret = request.headers.get("x-worker-secret", "")
    if not worker_secret or not hmac.compare_digest(supplied_secret, worker_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized roadmap cancellation request.",
        )

    try:
        job = Job.fetch(req.jobId, connection=rq_redis_conn)
        if job.origin != queue_roadmap_generation.name:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Roadmap generation job was not found.")
        job_data = job.args[0] if job.args else None
        if not isinstance(job_data, dict) or job_data.get("roadmapId") != req.roadmapId:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Roadmap generation job was not found.")
        raw_status = job.get_status(refresh=True)
    except NoSuchJobError:
        logger.info("Roadmap job already absent during cancellation | roadmap_id=%s | job_id=%s", req.roadmapId, req.jobId)
        return {"status": "missing"}
    except RedisError as error:
        logger.exception("Redis error reading roadmap job for cancellation | roadmap_id=%s | job_id=%s", req.roadmapId, req.jobId)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The roadmap queue is temporarily unavailable.") from error
    except HTTPException:
        raise
    except Exception as error:
        logger.exception("Could not inspect roadmap job for cancellation | roadmap_id=%s | job_id=%s", req.roadmapId, req.jobId)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Could not access the roadmap queue. Please retry shortly.") from error

    job_status = getattr(raw_status, "value", str(raw_status))
    if job_status == "queued":
        try:
            job.cancel()
        except InvalidJobOperation:
            # The worker may have started after the status check.
            pass
        except NoSuchJobError:
            return {"status": "missing"}
        except RedisError as error:
            logger.exception("Redis error cancelling queued roadmap | roadmap_id=%s | job_id=%s", req.roadmapId, req.jobId)
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The roadmap queue is temporarily unavailable.") from error
        try:
            latest = Job.fetch(req.jobId, connection=rq_redis_conn)
            latest_status = getattr(latest.get_status(refresh=True), "value", "")
        except NoSuchJobError:
            return {"status": "missing"}
        except RedisError as error:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The roadmap queue is temporarily unavailable.") from error
        if latest_status in {"canceled", "cancelled", "stopped"}:
            latest.delete()
            logger.info("Queued roadmap generation cancelled | roadmap_id=%s | job_id=%s", req.roadmapId, req.jobId)
            return {"status": "cancelled"}
        job_status = latest_status

    if job_status == "started":
        for attempt in range(10):
            try:
                send_stop_job_command(rq_redis_conn, req.jobId)
                logger.info("Stop requested for running roadmap generation | roadmap_id=%s | job_id=%s", req.roadmapId, req.jobId)
                return {"status": "cancellation_requested"}
            except NoSuchJobError:
                return {"status": "missing"}
            except RedisError as error:
                logger.exception("Redis error requesting roadmap worker stop | roadmap_id=%s | job_id=%s", req.roadmapId, req.jobId)
                raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The roadmap queue is temporarily unavailable.") from error
            except InvalidJobOperation:
                try:
                    latest = Job.fetch(req.jobId, connection=rq_redis_conn)
                    latest_status = getattr(latest.get_status(refresh=True), "value", "")
                except NoSuchJobError:
                    return {"status": "missing"}
                except RedisError as error:
                    raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The roadmap queue is temporarily unavailable.") from error
                if latest_status in {"canceled", "cancelled", "stopped"}:
                    latest.delete()
                    return {"status": "cancelled"}
                if latest_status != "started":
                    return {"status": latest_status}
                if attempt < 9:
                    time.sleep(0.1)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The worker has not registered this roadmap yet. Please retry shortly.")

    if job_status in {"canceled", "cancelled", "stopped"}:
        job.delete()
        return {"status": "cancelled"}
    return {"status": job_status}
