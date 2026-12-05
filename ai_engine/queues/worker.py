from dotenv import load_dotenv
import os

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))
import asyncio
import requests
from rq import Queue
from redis import Redis
import logging

from ai_engine.agents.graph import compiled_workflow

logger = logging.getLogger("uvicorn")

redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
redis_conn = Redis.from_url(redis_url, decode_responses=True)
queue = Queue("resume_tailoring", connection=redis_conn, default_timeout=600)

def enqueue_resume_tailoring_task(state: dict, callback_url: str):
    result_state = asyncio.run(compiled_workflow.ainvoke(state))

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



