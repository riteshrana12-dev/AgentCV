from dotenv import load_dotenv
import os

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))
import asyncio
import requests
from datetime import UTC, datetime
import time
from rq import Queue, get_current_job
from redis import Redis
import logging
from urllib.parse import urljoin

from ai_engine.agents.resume_tailoring.graph import compiled_workflow
from ai_engine.agents.interview_evaluation.graph import run_interview_evaluation
from ai_engine.agents.roadmap_agent import generate_roadmap
from ai_engine.schemas.interview_evaluation_schema import InterviewSession
from ai_engine.services.llm_service.exceptions import LLMServiceError
from ai_engine.queues.resume_progress import delete_progress, write_progress

logger = logging.getLogger("uvicorn")

_TRANSIENT_LLM_FAILURES = (
    "MODEL_OVERLOADED",
    "REQUEST_TIMEOUT",
    "RATE_LIMIT",
    "PROVIDER_SERVER_ERROR",
    "CONNECTION_ERROR",
)
_INTERVIEW_LLM_RETRY_DELAY_SECONDS = 65
SECONDS_PER_DAY = 24 * 60 * 60
RESUME_JOB_RETENTION_SECONDS = 15 * SECONDS_PER_DAY
INTERVIEW_DATA_JOB_RETENTION_SECONDS = 30 * SECONDS_PER_DAY


def _source_is_active(
    workflow: str,
    source_id: str,
    job_id: str | None,
    *,
    allow_completed_resume: bool = False,
) -> bool:
    """Ask Node whether a job may still use or save results for its source."""
    node_host = os.getenv("NODEJS_HOST", "").strip().rstrip("/")
    worker_secret = os.getenv("WORKER_SECRET", "")
    if not node_host or not worker_secret:
        raise RuntimeError("Workflow source validation is not configured")

    response = requests.post(
        urljoin(f"{node_host}/", "api/v1/internal/workflows/validate-source"),
        json={
            "workflow": workflow,
            "sourceId": source_id,
            "jobId": job_id,
            "allowCompletedResume": allow_completed_resume,
        },
        headers={"x-worker-secret": worker_secret},
        timeout=5,
    )
    response.raise_for_status()
    result = response.json()
    return result.get("active") is True

redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
# RQ stores serialized job data in Redis hashes, so its connection must keep
# responses as bytes. The decoded client is for our JSON progress keys only.
rq_redis_conn = Redis.from_url(redis_url)
redis_conn = Redis.from_url(redis_url, decode_responses=True)
queue_resume_evaluation = Queue("resume_tailoring", connection=rq_redis_conn, default_timeout=600)
queue_interview_evaluation = Queue("interview_evaluation", connection=rq_redis_conn, default_timeout=1200)
queue_roadmap_generation = Queue("roadmap_generation", connection=rq_redis_conn, default_timeout=600)

_RESUME_STAGES = [
    {"id": "evaluate_ats", "label": "Evaluate role fit and ATS alignment"},
    {"id": "rewriter_bullets", "label": "Generate evidence-based bullet candidates"},
    {"id": "tailor_resume", "label": "Build the tailored resume from verified content"},
    {"id": "re_evaluate_ats", "label": "Recheck scores and factual support"},
    {"id": "generator_docs", "label": "Generate application documents"},
]
_INTERVIEW_STAGES = [
    {"id": "prepare_context", "label": "Preparing interview context"},
    {"id": "evaluate_questions", "label": "Evaluating your answers"},
    {"id": "analyze_performance", "label": "Analyzing current performance"},
    {"id": "compare_adaptive_progress", "label": "Preparing report insights"},
    {"id": "generate_recommendations", "label": "Building improvement recommendations"},
    {"id": "finalize_evaluation", "label": "Finalizing evaluation report"},
]
_ROADMAP_STAGES = [
    {"id": "generate_plan", "label": "Build a personalized learning plan"},
    {"id": "find_resources", "label": "Find relevant learning videos"},
    {"id": "prepare_result", "label": "Save the roadmap and resources"},
]


def _write_job_progress(job, workflow: str, stages: list[dict], stage: str, message: str):
    """Store user-safe worker progress in RQ metadata and log each stage."""
    if not job:
        return
    current_index = next(
        (index for index, item in enumerate(stages) if item["id"] == stage),
        -1,
    )
    progress = {
        "stage": stage,
        "message": message,
        "stages": [
            {
                **item,
                "status": (
                    "completed" if index < current_index
                    else "running" if index == current_index
                    else "pending"
                ),
            }
            for index, item in enumerate(stages)
        ],
    }
    logger.info(
        "Worker stage started | workflow=%s | job_id=%s | stage=%s",
        workflow,
        job.id,
        stage,
    )
    try:
        job.meta[f"{workflow}_progress"] = progress
        job.save_meta()
    except Exception:
        logger.exception(
            "Could not persist worker progress | workflow=%s | job_id=%s",
            workflow,
            job.id,
        )


def _complete_job_progress(job, workflow: str, stages: list[dict], message: str):
    if not job:
        return
    logger.info("Worker job completed | workflow=%s | job_id=%s", workflow, job.id)
    try:
        job.meta[f"{workflow}_progress"] = {
            "stage": None,
            "message": message,
            "stages": [{**item, "status": "completed"} for item in stages],
        }
        job.save_meta()
    except Exception:
        logger.exception(
            "Could not persist completed worker progress | workflow=%s | job_id=%s",
            workflow,
            job.id,
        )


def _fail_job_progress(job, workflow: str, stages: list[dict], message: str):
    if not job:
        return
    logger.error("Worker job failed | workflow=%s | job_id=%s", workflow, job.id)
    try:
        progress = job.meta.get(f"{workflow}_progress") or {}
        progress["message"] = message
        progress["stages"] = [
            {
                **stage,
                "status": "failed" if stage.get("status") == "running" else stage.get("status", "pending"),
            }
            for stage in stages
        ]
        job.meta[f"{workflow}_progress"] = progress
        job.save_meta()
    except Exception:
        logger.exception(
            "Could not persist failed worker progress | workflow=%s | job_id=%s",
            workflow,
            job.id,
        )


def _write_interview_node_progress(job, stage_id: str, stage_status: str) -> None:
    """Persist actual graph node transitions in the RQ status snapshot."""
    if not job:
        return
    stage_ids = {stage["id"] for stage in _INTERVIEW_STAGES}
    if stage_id not in stage_ids or stage_status not in {"processing", "completed", "failed"}:
        raise ValueError("Unknown interview evaluation stage transition.")
    try:
        previous = job.meta.get("interview_progress") or {}
        previous_stages = {
            item.get("id"): item.get("status")
            for item in previous.get("stages", [])
            if isinstance(item, dict)
        }
        current_index = next(index for index, stage in enumerate(_INTERVIEW_STAGES) if stage["id"] == stage_id)
        if stage_id == "prepare_context" and stage_status == "processing":
            previous_stages = {}
        stages = []
        for index, stage in enumerate(_INTERVIEW_STAGES):
            if stage["id"] == stage_id:
                value = "running" if stage_status == "processing" else stage_status
            elif index < current_index:
                value = "completed"
            else:
                value = previous_stages.get(stage["id"], "pending")
            stages.append({**stage, "status": value})
        adaptive_mode = job.meta.get("interview_mode") == "adaptive"
        stages = [
            {
                **stage,
                "label": "Comparing learning progress"
                if stage["id"] == "compare_adaptive_progress" and adaptive_mode
                else stage["label"],
            }
            for stage in stages
        ]
        stage_label = next(stage["label"] for stage in stages if stage["id"] == stage_id)
        job.meta["interview_progress"] = {
            "stage": stage_id if stage_status == "processing" else None,
            "message": stage_label,
            "stages": stages,
        }
        job.save_meta()
        logger.info(
            "Interview evaluation node progress | interview_id=%s | job_id=%s | stage=%s | status=%s",
            job.meta.get("interview_session_id", "unknown"),
            job.id,
            stage_id,
            stage_status,
        )
    except Exception:
        logger.exception("Could not persist interview graph node progress | job_id=%s | stage=%s", job.id, stage_id)


def _report_resume_progress(resume_id: str, **fields):
    """Progress is observability; Redis reporting must never fail the AI job."""
    job = get_current_job()
    if not _source_is_active(
        "resume_tailoring",
        resume_id,
        job.id if job else None,
        allow_completed_resume=fields.get("status") == "completed",
    ):
        delete_progress(resume_id)
        return
    logger.info(
        "Resume worker progress | resume_id=%s | status=%s | stage=%s",
        resume_id,
        fields.get("status"),
        fields.get("stage"),
    )
    try:
        snapshot = write_progress(
            resume_id,
            jobId=job.id if job else None,
            **fields,
        )
        if job:
            job.meta["resume_progress"] = snapshot
            job.save_meta()
        if not _source_is_active(
            "resume_tailoring",
            resume_id,
            job.id if job else None,
            allow_completed_resume=fields.get("status") == "completed",
        ):
            delete_progress(resume_id)
    except Exception:
        logger.exception("Could not persist resume progress | resume_id=%s", resume_id)


def _remove_generated_resume_files(state: dict) -> None:
    from ai_engine.config.supabase_config import supabase

    paths = []
    for field in ("generated_docx_url", "generated_pdf_url"):
        value = state.get(field)
        prefix = "storage://resumes/"
        if isinstance(value, str) and value.startswith(prefix):
            path = value[len(prefix):]
            if path.startswith("tailored/") and ".." not in path.split("/"):
                paths.append(path)
    if paths:
        supabase.storage.from_("resumes").remove(list(set(paths)))


def enqueue_resume_tailoring_task(state: dict, callback_url: str):
    resume_id = str(state.get("resume_id", ""))
    job = get_current_job()
    logger.info("Resume worker started | resume_id=%s | job_id=%s", resume_id, job.id if job else None)
    if not _source_is_active("resume_tailoring", resume_id, job.id if job else None):
        delete_progress(resume_id)
        logger.info("Resume worker skipped because its source is no longer active | resume_id=%s", resume_id)
        return {"status": "ignored", "resume_id": resume_id}
    stages = [{**stage, "status": "pending"} for stage in _RESUME_STAGES]
    _report_resume_progress(
        resume_id,
        status="processing",
        stage="evaluate_ats",
        message="The resume and job requirements are being evaluated.",
        stages=[{**stages[0], "status": "running"}, *stages[1:]],
    )
    try:
        result_state = dict(state)

        async def collect_updates():
            completed: set[str] = set()
            async for update in compiled_workflow.astream(state, stream_mode="updates"):
                for node_id, node_result in update.items():
                    result_state.update(node_result)
                    completed.add(node_id)
                    next_stage = next(
                        (stage["id"] for stage in _RESUME_STAGES if stage["id"] not in completed),
                        None,
                    )
                    stage_states = [
                        {**stage, "status": "completed" if stage["id"] in completed else "running" if stage["id"] == next_stage else "pending"}
                        for stage in _RESUME_STAGES
                    ]
                    _report_resume_progress(
                        resume_id,
                        status="processing",
                        stage=next_stage or node_id,
                        message=(
                            "The final report is being saved." if next_stage is None
                            else next(item["label"] for item in _RESUME_STAGES if item["id"] == next_stage)
                        ),
                        stages=stage_states,
                    )

        asyncio.run(collect_updates())
    except Exception as error:
        # Keep provider names, raw prompts, and provider error details in server logs.
        # The client only needs a stable explanation after every fallback was tried.
        if isinstance(error, LLMServiceError):
            logger.exception("Resume analysis exhausted configured LLM fallbacks")
            failure_message = (
                "AI services could not complete this analysis right now. "
                "Please try again in a few minutes."
            )
            failure_code = "AI_UNAVAILABLE"
        else:
            logger.exception("Resume analysis job failed")
            failure_message = (
                "Resume analysis could not be completed. Please try again."
            )
            failure_code = "PROCESSING_FAILED"

        logger.error("Resume worker failed | resume_id=%s | job_id=%s", resume_id, job.id if job else None)

        if not _source_is_active("resume_tailoring", resume_id, job.id if job else None):
            delete_progress(resume_id)
            logger.info("Resume failure callback skipped because its source is no longer active | resume_id=%s", resume_id)
            return {"status": "ignored", "resume_id": resume_id}

        failure_payload = {
            "resume_id": state.get("resume_id"),
            "status": "failed",
            "error_code": failure_code,
            "message": failure_message,
        }
        _report_resume_progress(
            resume_id,
            status="failed",
            message=failure_message,
            errorCode=failure_code,
            stages=[
                {**stage, "status": "failed" if stage.get("status") == "running" else stage.get("status", "pending")}
                for stage in (_read_resume_stages(resume_id, _RESUME_STAGES))
            ],
        )
        try:
            callback_response = requests.post(
                callback_url,
                json=failure_payload,
                headers={"x-worker-secret": os.getenv("WORKER_SECRET")},
                timeout=30,
            )
            callback_response.raise_for_status()
        except Exception:
            logger.exception("Could not report failed resume job to Node backend")
        raise

    payload = {
        "resume_id": result_state["resume_id"],
        "ats_score": result_state["ats_score"],
        "tailored_ats_score": result_state["tailored_ats_score"],
        "score_delta": result_state["score_delta"],
        "resume_recommendation": result_state["resume_recommendation"],
        "recommendation_reason": result_state["recommendation_reason"],
        "unsupported_claims": result_state["unsupported_claims"],
        "supported_improvements": result_state["supported_improvements"],
        "tailored_formatting_alerts": result_state["tailored_formatting_alerts"],
        "score_breakdown": result_state["score_breakdown"],
        "tailored_score_breakdown": result_state["tailored_score_breakdown"],
        "matched_skills": result_state["matched_skills"],
        "missing_skills": result_state["missing_skills"],
        "weak_verbs": result_state["weak_verbs"],
        "formatting_alerts": result_state["formatting_alerts"],
        "requirement_analysis": result_state["requirement_analysis"],
        "experience_evidence": result_state["experience_evidence"],
        "experience_dimensions": result_state["experience_dimensions"],
        "tailored_experience_dimensions": result_state["tailored_experience_dimensions"],
        "tailored_experience_evidence": result_state["tailored_experience_evidence"],
        "experience_scoring_version": result_state["experience_scoring_version"],
        "curation_signals": result_state["curation_signals"],
        "strategic_recommendation": result_state["strategic_recommendation"],
        "tailored_bullets": result_state["tailored_bullets"],
        "project_recommendation_type": result_state["project_recommendation_type"],
        "project_advice_message": result_state["project_advice_message"],
        "cover_letter": result_state["cover_letter"],
        "cold_email": result_state["cold_email"],
        "linkedin_message": result_state["linkedin_message"],
        # These names are part of the Node callback contract.
        "tailoredResumeUrlDocx": result_state["generated_docx_url"],
        "tailoredResumeUrlPdf": result_state["generated_pdf_url"],
    }

    if not _source_is_active("resume_tailoring", resume_id, job.id if job else None):
        _remove_generated_resume_files(result_state)
        delete_progress(resume_id)
        logger.info("Resume result discarded because its source is no longer active | resume_id=%s", resume_id)
        return {"status": "ignored", "resume_id": resume_id}

    headers = {"x-worker-secret": os.getenv("WORKER_SECRET")}
    try:
        response = requests.post(callback_url, json=payload, headers=headers, timeout=30)
        if not response.ok:
            logger.error(
                "Resume callback rejected (status=%s): %s",
                response.status_code,
                response.text[:2000],
            )
        response.raise_for_status()
    except Exception:
        _report_resume_progress(
            resume_id,
            status="failed",
            message="The analysis finished, but the report could not be saved. Please retry.",
            errorCode="RESULT_DELIVERY_FAILED",
        )
        raise

    _report_resume_progress(
        resume_id,
        status="completed",
        stage=None,
        message="Your resume analysis is ready.",
        stages=[{**stage, "status": "completed"} for stage in _RESUME_STAGES],
    )
    logger.info("Resume worker callback delivered | resume_id=%s | job_id=%s", resume_id, job.id if job else None)

    return payload


def _read_resume_stages(resume_id: str, defaults: list[dict]):
    try:
        from ai_engine.queues.resume_progress import read_progress

        return (read_progress(resume_id) or {}).get("stages") or defaults
    except Exception:
        return defaults



def _post_interview_evaluation_callback(
    callback_url: str,
    payload: dict,
    headers: dict[str, str],
):
    response = requests.post(
        callback_url,
        json=payload,
        headers=headers,
        timeout=30,
        allow_redirects=False,
    )
    if not 200 <= response.status_code < 300:
        raise RuntimeError(
            "Interview evaluation callback returned HTTP "
            f"{response.status_code}: {response.text[:2000]}"
        )
    return response


def _evaluate_interview_with_transient_retry(
    session: InterviewSession,
    *,
    job_id: str | None = None,
    progress_callback=None,
):
    """Retry one complete model fallback pass after transient provider failures."""
    for attempt in range(2):
        try:
            return run_interview_evaluation(
                session,
                job_id=job_id,
                progress_callback=progress_callback,
            )
        except LLMServiceError as error:
            error_summary = str(error)
            is_transient = any(
                failure in error_summary for failure in _TRANSIENT_LLM_FAILURES
            )
            if attempt or not is_transient:
                raise

            logger.warning(
                "Interview evaluation models all failed transiently; retrying full model sequence | "
                "session_id=%s | delay_seconds=%s | failures=%s",
                session.id,
                _INTERVIEW_LLM_RETRY_DELAY_SECONDS,
                error_summary[-1000:],
            )
            # The LLM service places failed models on a 30-60 second cooldown.
            # Waiting past that cooldown gives the next full pass a chance to recover.
            time.sleep(_INTERVIEW_LLM_RETRY_DELAY_SECONDS)

    raise RuntimeError("Interview evaluation retry loop ended unexpectedly")


def enqueue_interview_evaluation_task(
    interview_data: dict,
    callback_url: str,
) -> dict:
    """Evaluate a queued interview and deliver its report to Node."""
    session_id = str(interview_data.get("id", ""))
    job = get_current_job()
    job_id = job.id if job else None
    worker_secret = os.getenv("WORKER_SECRET")
    if not worker_secret:
        raise RuntimeError("WORKER_SECRET is required for interview callbacks")

    headers = {"x-worker-secret": worker_secret}
    logger.info("Interview evaluation worker started | session_id=%s | job_id=%s", session_id, job_id)
    if not _source_is_active("interview_evaluation", session_id, job_id):
        logger.info("Interview evaluation skipped because its source is no longer active | session_id=%s", session_id)
        return {"status": "ignored", "interviewSessionId": session_id}
    if job:
        job.meta["interview_session_id"] = session_id
        job.save_meta()

    try:
        session = InterviewSession.model_validate(interview_data)
        if not session_id or session.id != session_id:
            raise ValueError("Interview session data is missing a valid session id")
        if job:
            job.meta["interview_mode"] = session.interviewMode
            job.save_meta()
        def report_node_progress(stage: str, stage_status: str) -> None:
            _write_interview_node_progress(job, stage, stage_status)

        report = _evaluate_interview_with_transient_retry(
            session,
            job_id=job_id,
            progress_callback=report_node_progress,
        )
    except Exception:
        if not _source_is_active("interview_evaluation", session_id, job_id):
            logger.info("Interview failure callback skipped because its source is no longer active | session_id=%s", session_id)
            return {"status": "ignored", "interviewSessionId": session_id}
        _fail_job_progress(
            job, "interview", _INTERVIEW_STAGES,
            "The evaluation could not be completed. You can retry it.",
        )
        logger.exception(
            "Interview evaluation job failed | session_id=%s | job_id=%s",
            session_id,
            job_id,
        )
        failure_payload = {
            "interviewSessionId": session_id,
            "jobId": job_id,
            "status": "failed",
            "errorMessage": (
                "Interview evaluation could not be completed. Please try again later."
            ),
            "schemaVersion": "1",
        }
        try:
            _post_interview_evaluation_callback(
                callback_url,
                failure_payload,
                headers,
            )
        except Exception:
            logger.exception(
                "Could not report failed interview evaluation to Node | session_id=%s",
                session_id,
            )
        raise

    completed_at = datetime.now(UTC).isoformat()
    callback_payload = {
        **report,
        "interviewSessionId": session.id,
        "jobId": job_id,
        "modelUsed": None,
        "status": "completed",
        "schemaVersion": "1",
        "completedAt": completed_at,
    }
    if not _source_is_active("interview_evaluation", session_id, job_id):
        logger.info("Interview result discarded because its source is no longer active | session_id=%s", session_id)
        return {"status": "ignored", "interviewSessionId": session_id}
    try:
        _post_interview_evaluation_callback(
            callback_url,
            callback_payload,
            headers,
        )
    except Exception:
        _fail_job_progress(
            job, "interview", _INTERVIEW_STAGES,
            "The evaluation report could not be saved. You can retry it.",
        )
        logger.exception(
            "Could not deliver interview evaluation to Node | session_id=%s",
            session.id,
        )
        raise

    logger.info(
        "Interview evaluation callback delivered | session_id=%s | job_id=%s",
        session.id,
        job_id,
    )
    _complete_job_progress(job, "interview", _INTERVIEW_STAGES, "Interview evaluation is ready.")
    return callback_payload


def enqueue_roadmap_generation_task(
    roadmap_generation_data: dict,
    callback_url: str,
) -> dict:
    """Generate an evidence-based roadmap, resolve video queries, and callback Node."""
    roadmap_id = str(roadmap_generation_data.get("roadmapId", ""))
    job = get_current_job()
    job_id = job.id if job else None
    worker_secret = os.getenv("WORKER_SECRET")
    if not worker_secret:
        raise RuntimeError("WORKER_SECRET is required for roadmap callbacks")
    if not roadmap_id:
        raise ValueError("Roadmap generation data is missing roadmapId")

    headers = {"x-worker-secret": worker_secret}
    logger.info("Roadmap worker started | roadmap_id=%s | job_id=%s", roadmap_id, job_id)
    if not _source_is_active("roadmap_generation", roadmap_id, job_id):
        logger.info("Roadmap generation skipped because its source is no longer active | roadmap_id=%s", roadmap_id)
        return {"status": "ignored", "roadmapId": roadmap_id}
    try:
        def report_progress(stage: str, message: str):
            _write_job_progress(job, "roadmap", _ROADMAP_STAGES, stage, message)

        _write_job_progress(
            job, "roadmap", _ROADMAP_STAGES,
            "generate_plan", "Building a learning plan from interview evidence.",
        )
        callback_payload = {
            "roadmapId": roadmap_id,
            "jobId": job_id,
            "status": "completed",
            "roadmap": generate_roadmap(roadmap_generation_data, report_progress),
        }
        _write_job_progress(
            job, "roadmap", _ROADMAP_STAGES,
            "prepare_result", "Sending the roadmap and resources to your history.",
        )
        if not _source_is_active("roadmap_generation", roadmap_id, job_id):
            logger.info("Roadmap result discarded because its source is no longer active | roadmap_id=%s", roadmap_id)
            return {"status": "ignored", "roadmapId": roadmap_id}
        _post_interview_evaluation_callback(callback_url, callback_payload, headers)
        logger.info(
            "Learning roadmap callback delivered | roadmap_id=%s | job_id=%s",
            roadmap_id,
            job_id,
        )
        _complete_job_progress(job, "roadmap", _ROADMAP_STAGES, "Your learning roadmap is ready.")
        return callback_payload
    except Exception:
        if not _source_is_active("roadmap_generation", roadmap_id, job_id):
            logger.info("Roadmap failure callback skipped because its source is no longer active | roadmap_id=%s", roadmap_id)
            return {"status": "ignored", "roadmapId": roadmap_id}
        _fail_job_progress(
            job, "roadmap", _ROADMAP_STAGES,
            "The roadmap could not be completed. You can retry generation.",
        )
        logger.exception(
            "Learning roadmap generation failed | roadmap_id=%s | job_id=%s",
            roadmap_id,
            job_id,
        )
        failure_payload = {
            "roadmapId": roadmap_id,
            "jobId": job_id,
            "status": "failed",
            "errorMessage": (
                "A personalized learning plan could not be generated. Please try again later."
            ),
        }
        try:
            _post_interview_evaluation_callback(callback_url, failure_payload, headers)
        except Exception:
            logger.exception(
                "Could not report failed roadmap generation to Node | roadmap_id=%s",
                roadmap_id,
            )
        raise
