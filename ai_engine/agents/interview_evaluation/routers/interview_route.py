"""Queue an interview evaluation requested by the Node backend."""

import logging
import os
import hmac
import time
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Request, status
from rq.job import Job
from rq.command import send_stop_job_command
from rq.exceptions import InvalidJobOperation, NoSuchJobError
from redis.exceptions import RedisError

from ai_engine.queues.worker import (
    INTERVIEW_DATA_JOB_RETENTION_SECONDS,
    enqueue_interview_evaluation_task,
    queue_interview_evaluation,
    rq_redis_conn,
)
from ai_engine.schemas.interview_evaluation_schema import InterviewEvaluationRequest

logger = logging.getLogger("uvicorn")
router = APIRouter(prefix="/interview", tags=["Interview Evaluation"])


def _validate_callback_url(callback_url: str, session_id: str) -> None:
    """Only allow callbacks to this app's configured Node backend endpoint."""
    configured_node_host = os.getenv("NODEJS_HOST", "").strip()
    if not configured_node_host:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Node callback host is not configured.",
        )

    try:
        expected = urlsplit(configured_node_host.rstrip("/"))
        callback = urlsplit(callback_url)
        expected_origin = (expected.scheme, expected.hostname, expected.port)
        callback_origin = (callback.scheme, callback.hostname, callback.port)
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid interview evaluation callback URL.",
        ) from error

    expected_path = (
        f"/api/v1/interview/history/{session_id}/evaluation-callback"
    )
    if (
        expected.scheme not in {"http", "https"}
        or callback_origin != expected_origin
        or callback.path != expected_path
        or callback.query
        or callback.fragment
        or callback.username
        or callback.password
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The callback URL must target the configured Node interview callback.",
        )


@router.post("/evaluate", status_code=status.HTTP_202_ACCEPTED)
def enqueue_interview_evaluation(
    req: InterviewEvaluationRequest,
    request: Request,
):
    callback_url = str(req.callbackUrl)
    _validate_callback_url(callback_url, req.interviewSessionId)
    worker_secret = os.getenv("WORKER_SECRET", "")
    supplied_secret = request.headers.get("x-worker-secret", "")
    if not worker_secret or not hmac.compare_digest(supplied_secret, worker_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized interview evaluation request.",
        )

    try:
        job = queue_interview_evaluation.enqueue(
            enqueue_interview_evaluation_task,
            req.interviewData.model_dump(mode="json"),
            callback_url,
            ttl=INTERVIEW_DATA_JOB_RETENTION_SECONDS,
            result_ttl=0,
            failure_ttl=0,
        )
    except Exception as error:
        logger.exception(
            "Could not enqueue interview evaluation | session_id=%s",
            req.interviewSessionId,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Interview evaluation could not be queued. Please try again.",
        ) from error

    logger.info(
        "Interview evaluation queued | session_id=%s | job_id=%s",
        req.interviewSessionId,
        job.id,
    )
    return {
        "status": "queued",
        "jobId": job.id,
        "interviewSessionId": req.interviewSessionId,
    }


@router.get("/evaluation-status/{job_id}")
def get_interview_evaluation_job_status(job_id: str, request: Request):
    """Let the Node SSE endpoint detect RQ failures that cannot call back."""
    worker_secret = os.getenv("WORKER_SECRET", "")
    supplied_secret = request.headers.get("x-worker-secret", "")
    if not worker_secret or not hmac.compare_digest(supplied_secret, worker_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized interview evaluation status request.",
        )

    try:
        job = Job.fetch(job_id, connection=rq_redis_conn)
        if job.origin != queue_interview_evaluation.name:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="The interview evaluation job was not found.",
            )
        raw_status = job.get_status(refresh=True)
    except NoSuchJobError:
        # The worker may expire or remove the job between fetch and status read.
        logger.info("Interview evaluation job is no longer in Redis | job_id=%s", job_id)
        return {
            "status": "missing",
            "message": "The evaluation job is no longer available. You can retry the evaluation.",
        }
    except RedisError as error:
        logger.exception("Could not read interview evaluation job from Redis | job_id=%s", job_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The evaluation queue is temporarily unavailable.",
        ) from error
    except HTTPException:
        raise
    except Exception as error:
        logger.exception("Could not read interview evaluation job | job_id=%s", job_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not read interview evaluation status.",
        ) from error

    job_status = getattr(raw_status, "value", str(raw_status))
    if job_status in {"failed", "stopped", "canceled"}:
        exception_text = job.exc_info or ""
        exception_lower = exception_text.lower()
        if (
            "invalid attribute name: enqueue_interview_evaluation_task" in exception_lower
            or "ai_engine.queues' has no attribute 'worker'" in exception_lower
            or "modulenotfounderror" in exception_lower
            or "importerror" in exception_lower
        ):
            failure_message = (
                "The background worker could not load the interview evaluation task. "
                "Check the worker's Python environment and project root, then retry."
            )
        elif "localhost:3001" in exception_lower or "connection refused" in exception_lower:
            failure_message = (
                "The worker could not reach the Node callback URL. Set NODEJS_HOST "
                "to the deployed Node API URL, then retry."
            )
        elif "callback returned http" in exception_lower:
            failure_message = (
                "The evaluation finished but Node rejected the report callback. "
                "Check the Node callback logs and worker secret, then retry."
            )
        else:
            failure_message = (
                "The background worker failed before it could finish this evaluation. "
                "Check the worker logs, then retry."
            )
        logger.error(
            "Interview evaluation RQ job ended without a successful callback | job_id=%s | status=%s | exception=%s",
            job_id,
            job_status,
            (job.exc_info or "unknown")[-1500:],
        )
        return {
            "status": "failed",
            "message": failure_message,
            "progress": job.meta.get("interview_progress"),
        }

    if job_status == "finished":
        return {
            "status": "finished",
            "message": "The worker finished, but the evaluation report was not saved.",
            "progress": job.meta.get("interview_progress"),
        }

    return {"status": job_status, "progress": job.meta.get("interview_progress")}


@router.post("/evaluation-cancel")
def cancel_interview_evaluation(req: dict, request: Request):
    """Remove a queued evaluation or ask its worker to stop a running one."""
    worker_secret = os.getenv("WORKER_SECRET", "")
    supplied_secret = request.headers.get("x-worker-secret", "")
    if not worker_secret or not hmac.compare_digest(supplied_secret, worker_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized interview evaluation cancellation request.",
        )

    session_id = req.get("interviewSessionId") if isinstance(req, dict) else None
    job_id = req.get("jobId") if isinstance(req, dict) else None
    if not isinstance(session_id, str) or not session_id or not isinstance(job_id, str) or not job_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Interview session id and job id are required.",
        )

    try:
        job = Job.fetch(job_id, connection=rq_redis_conn)
        if job.origin != queue_interview_evaluation.name:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview evaluation job was not found.")
        job_data = job.args[0] if job.args else {}
        if not isinstance(job_data, dict) or job_data.get("id") != session_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview evaluation job was not found.")
        raw_status = job.get_status(refresh=True)
    except NoSuchJobError:
        logger.info("Interview evaluation job already absent | session_id=%s | job_id=%s", session_id, job_id)
        return {"status": "missing"}
    except RedisError as error:
        logger.exception("Redis error while reading interview job for cancellation | session_id=%s | job_id=%s", session_id, job_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The evaluation queue is temporarily unavailable.",
        ) from error
    except HTTPException:
        raise
    except Exception as error:
        logger.exception("Could not inspect interview job for cancellation | session_id=%s | job_id=%s", session_id, job_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not access the evaluation queue. Please retry shortly.",
        ) from error

    job_status = getattr(raw_status, "value", str(raw_status))
    if job_status == "queued":
        try:
            job.cancel()
        except InvalidJobOperation:
            # The worker may have dequeued it between our status check and cancel.
            pass
        except NoSuchJobError:
            logger.info("Interview job disappeared while cancelling | session_id=%s | job_id=%s", session_id, job_id)
            return {"status": "missing"}
        except RedisError as error:
            logger.exception("Redis error while cancelling queued interview job | session_id=%s | job_id=%s", session_id, job_id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The evaluation queue is temporarily unavailable.",
            ) from error
        try:
            latest = Job.fetch(job_id, connection=rq_redis_conn)
            latest_status_raw = latest.get_status(refresh=True)
        except NoSuchJobError:
            logger.info("Interview job disappeared after cancellation | session_id=%s | job_id=%s", session_id, job_id)
            return {"status": "missing"}
        except RedisError as error:
            logger.exception("Redis error verifying interview cancellation | session_id=%s | job_id=%s", session_id, job_id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The evaluation queue is temporarily unavailable.",
            ) from error
        latest_status = getattr(latest_status_raw, "value", str(latest_status_raw))
        if latest_status == "started":
            job_status = "started"
        elif latest_status in {"canceled", "cancelled", "stopped"}:
            latest.delete()
            logger.info("Queued interview evaluation cancelled | session_id=%s | job_id=%s", session_id, job_id)
            return {"status": "cancelled"}
        else:
            return {"status": latest_status}

    if job_status == "started":
        # RQ can briefly publish `started` before recording the worker name.
        # Retry that tiny race so an immediate cancel click is not rejected.
        for attempt in range(10):
            try:
                send_stop_job_command(rq_redis_conn, job_id)
                logger.info("Stop requested for running interview evaluation | session_id=%s | job_id=%s", session_id, job_id)
                return {"status": "cancellation_requested"}
            except NoSuchJobError:
                logger.info("Interview job disappeared while requesting stop | session_id=%s | job_id=%s", session_id, job_id)
                return {"status": "missing"}
            except RedisError as error:
                logger.exception("Redis error requesting interview worker stop | session_id=%s | job_id=%s", session_id, job_id)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="The evaluation queue is temporarily unavailable.",
                ) from error
            except InvalidJobOperation:
                try:
                    latest = Job.fetch(job_id, connection=rq_redis_conn)
                    latest_status_raw = latest.get_status(refresh=True)
                except NoSuchJobError:
                    logger.info(
                        "Interview job disappeared while checking stop race | session_id=%s | job_id=%s",
                        session_id,
                        job_id,
                    )
                    return {"status": "missing"}
                except RedisError as error:
                    logger.exception(
                        "Redis error checking interview stop race | session_id=%s | job_id=%s",
                        session_id,
                        job_id,
                    )
                    raise HTTPException(
                        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                        detail="The evaluation queue is temporarily unavailable.",
                    ) from error
                latest_status = getattr(latest_status_raw, "value", str(latest_status_raw))
                if latest_status != "started":
                    if latest_status in {"canceled", "cancelled", "stopped"}:
                        latest.delete()
                        return {"status": "cancelled"}
                    return {"status": latest_status}
                if attempt < 9:
                    time.sleep(0.1)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The worker has not registered this evaluation yet. Please retry shortly.",
        )
    if job_status in {"canceled", "cancelled", "stopped"}:
        job.delete()
        return {"status": "cancelled"}
    return {"status": job_status}
