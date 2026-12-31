import hmac
import os
from urllib.parse import urlsplit

from fastapi import APIRouter, Header, HTTPException, status
from rq.exceptions import InvalidJobOperation, NoSuchJobError
from rq.command import send_stop_job_command
from redis.exceptions import RedisError
from ai_engine.schemas.resume_schema import TailorResumeRequest, JdRequest
from ai_engine.services.resume_bytes import get_file_bytes_from_supabase
from ai_engine.services.resume_service import _extract_raw_text
from ai_engine.queues.worker import (
    RESUME_JOB_RETENTION_SECONDS,
    enqueue_resume_tailoring_task,
    queue_resume_evaluation,
    rq_redis_conn,
    redis_conn,
)
from ai_engine.queues.resume_progress import (
    PROGRESS_TTL_SECONDS,
    delete_progress,
    job_key,
    read_progress,
    write_progress,
)
from ai_engine.tools.jd_parser import job_description_text
import logging
logger = logging.getLogger("uvicorn")

_RESUME_STAGES = [
    {"id": "evaluate_ats", "label": "Evaluate role fit and ATS alignment", "status": "pending"},
    {"id": "tailor_resume", "label": "Tailor resume content to the role", "status": "pending"},
    {"id": "rewriter_bullets", "label": "Review bullets and project recommendations", "status": "pending"},
    {"id": "generator_docs", "label": "Generate application documents", "status": "pending"},
    {"id": "re_evaluate_ats", "label": "Recheck scores and factual support", "status": "pending"},
]


router = APIRouter(prefix="/resume", tags=["Resume Tailoring"])


def _require_worker_secret(supplied_secret: str | None) -> None:
    expected_secret = os.getenv("WORKER_SECRET", "")
    if not expected_secret or not supplied_secret or not hmac.compare_digest(
        supplied_secret, expected_secret
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unauthorized")


def _validate_resume_callback(callback_url: str, resume_id: str) -> None:
    configured_node_host = os.getenv("NODEJS_HOST", "").strip()
    if not configured_node_host:
        raise HTTPException(status_code=503, detail="Node callback host is not configured.")
    try:
        expected = urlsplit(configured_node_host.rstrip("/"))
        callback = urlsplit(callback_url)
        expected_origin = (expected.scheme, expected.hostname, expected.port)
        callback_origin = (callback.scheme, callback.hostname, callback.port)
    except ValueError as error:
        raise HTTPException(status_code=400, detail="Invalid resume callback URL.") from error

    expected_path = "/api/v1/resume/tailor_resume_callback"
    if (
        expected.scheme not in {"http", "https"}
        or callback_origin != expected_origin
        or callback.path != expected_path
        or callback.query
        or callback.fragment
        or callback.username
        or callback.password
        or not resume_id
    ):
        raise HTTPException(
            status_code=400,
            detail="The callback URL must target the configured Node resume callback.",
        )


@router.post("/cancel/{resume_id}")
def cancel_resume_tailoring(
    resume_id: str,
    x_worker_secret: str | None = Header(default=None),
):
    _require_worker_secret(x_worker_secret)
    current_job_id = redis_conn.get(job_key(resume_id))
    try:
        job = queue_resume_evaluation.fetch_job(current_job_id) if current_job_id else None
        if job and job.origin == queue_resume_evaluation.name:
            job_status = getattr(job.get_status(refresh=True), "value", "")
            if job_status == "queued":
                try:
                    job.cancel()
                    job.delete()
                except (InvalidJobOperation, NoSuchJobError):
                    pass
            elif job_status == "started":
                try:
                    send_stop_job_command(rq_redis_conn, job.id)
                except (InvalidJobOperation, NoSuchJobError):
                    pass
    except RedisError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The resume queue is temporarily unavailable.",
        ) from error
    finally:
        delete_progress(resume_id)
    return {"status": "cancel_requested" if current_job_id else "missing"}


@router.post("/tailor_resume")
async def tailor_resume(
    req: TailorResumeRequest,
    x_worker_secret: str | None = Header(default=None),
):
    _require_worker_secret(x_worker_secret)
    _validate_resume_callback(req.callback_url, req.resume_id)
    if (
        not req.storage_path.startswith("original/")
        or ".." in req.storage_path.split("/")
        or len(req.storage_path) > 512
    ):
        raise HTTPException(status_code=400, detail="Invalid resume storage path.")
    if len(req.jd) > 5000 or len(req.file_name) > 255:
        raise HTTPException(status_code=422, detail="Resume request exceeds allowed limits.")

    file_bytes = get_file_bytes_from_supabase(req.storage_path)

    if not file_bytes:
        raise HTTPException(status_code=502, detail="Could not retrieve the uploaded resume for processing.")

    # Extract raw text from the resume
    resume_text,_file_type  = _extract_raw_text(file_bytes, req.file_name)
    parse_jd = job_description_text(JdRequest(text=req.jd))
    if not resume_text:
        raise HTTPException(status_code=400, detail="Failed to extract text from the resume.")

    state = {
        "resume_id": req.resume_id,
        "raw_resume": resume_text,
        "raw_jd": parse_jd.page_content,
         "candidate_name": None,
        "include_github_context": req.include_github_context,
        "ats_score": 0,
        "score_breakdown": {},
        "matched_skills": [],
        "missing_skills": [],
        "weak_verbs": [],
        "formatting_alerts": [],
        "requirement_analysis": [],
        "experience_evidence": [],
        "experience_dimensions": {},
        "experience_scoring_version": "experience-v1",
        "curation_signals": {},
        "strategic_recommendation": "",
        "tailored_resume": {},
        "tailored_bullets": [],
        "project_recommendation_type": "",
        "project_advice_message": "",
        "cover_letter": "",
        "cold_email": "",
        "linkedin_message": "",
        "generated_docx_url": None,
        "generated_pdf_url": None,
        "tailored_experience_dimensions": {},
        "tailored_experience_evidence": [],
    }

    write_progress(
        req.resume_id,
        status="queued",
        stage=None,
        message="Your analysis is waiting for an available worker.",
        stages=_RESUME_STAGES,
    )
    job = queue_resume_evaluation.enqueue(
        enqueue_resume_tailoring_task,
        state,
        req.callback_url,
        ttl=RESUME_JOB_RETENTION_SECONDS,
        result_ttl=0,
        failure_ttl=0,
    )
    redis_conn.setex(job_key(req.resume_id), PROGRESS_TTL_SECONDS, job.id)
    current = read_progress(req.resume_id) or {}
    if current.get("status") == "queued":
        write_progress(
            req.resume_id,
            status="queued",
            jobId=job.id,
            stage=None,
            message="Your analysis is waiting for an available worker.",
            stages=_RESUME_STAGES,
        )
    return {"status": "queued", "job_id": job.id,
        "resume_id": req.resume_id}


@router.get("/job-status/{resume_id}")
async def resume_job_status(
    resume_id: str,
    x_worker_secret: str | None = Header(default=None),
):
    _require_worker_secret(x_worker_secret)

    snapshot = read_progress(resume_id)
    job_id = redis_conn.get(job_key(resume_id)) or (snapshot or {}).get("jobId")
    job = queue_resume_evaluation.fetch_job(job_id) if job_id else None

    if job:
        job_status = job.get_status(refresh=True)
        job_status = getattr(job_status, "value", job_status)
        if job_status in {"failed", "stopped", "canceled"}:
            stages = (snapshot or {}).get("stages") or _RESUME_STAGES
            failed_stages = [
                {
                    **stage,
                    "status": "failed" if stage.get("status") == "running" else stage.get("status", "pending"),
                }
                for stage in stages
            ]
            snapshot = write_progress(
                resume_id,
                jobId=job.id,
                status="failed",
                stage=(snapshot or {}).get("stage"),
                message="The processing worker could not complete this analysis. Please try again.",
                errorCode="WORKER_FAILED",
                stages=failed_stages,
            )

    if not snapshot:
        raise HTTPException(status_code=404, detail="Resume job status is unavailable")
    return snapshot


   
        

    

