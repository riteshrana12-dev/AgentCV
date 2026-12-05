from dotenv import load_dotenv
import os

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))
import asyncio
import requests
from rq import Queue
from redis import Redis
import logging

from ai_engine.agents.graph import compiled_workflow
from ai_engine.services.llm_service.exceptions import LLMServiceError

logger = logging.getLogger("uvicorn")

redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
redis_conn = Redis.from_url(redis_url, decode_responses=True)
queue = Queue("resume_tailoring", connection=redis_conn, default_timeout=600)

def enqueue_resume_tailoring_task(state: dict, callback_url: str):
    try:
        result_state = asyncio.run(compiled_workflow.ainvoke(state))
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

        failure_payload = {
            "resume_id": state.get("resume_id"),
            "status": "failed",
            "error_code": failure_code,
            "message": failure_message,
        }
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
        "score_breakdown": result_state["score_breakdown"],
        "tailored_score_breakdown": result_state["tailored_score_breakdown"],
        "matched_skills": result_state["matched_skills"],
        "missing_skills": result_state["missing_skills"],
        "weak_verbs": result_state["weak_verbs"],
        "formatting_alerts": result_state["formatting_alerts"],
        "requirement_analysis": result_state["requirement_analysis"],
        "experience_evidence": result_state["experience_evidence"],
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

    headers = {"x-worker-secret": os.getenv("WORKER_SECRET")}
    response = requests.post(callback_url, json=payload, headers=headers, timeout=30)
    if not response.ok:
        logger.error(
            "Resume callback rejected (status=%s): %s",
            response.status_code,
            response.text[:2000],
        )
    response.raise_for_status()


    return payload



