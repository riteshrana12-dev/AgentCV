import hmac
import os

from fastapi import APIRouter, HTTPException, UploadFile, File, Form, Header
from ai_engine.schemas.resume_schema import JdRequest
from ai_engine.tools.jd_parser import job_description_text
from ai_engine.services.resume_service import _extract_raw_text

router = APIRouter(prefix="/interview", tags=["interview data"])


@router.post("/create-session")
async def mock_interview_session(
    resume: UploadFile = File(...),
    sessionId: str = Form(...),
    jd: str = Form(...),
    x_worker_secret: str | None = Header(default=None),
):
    expected_secret = os.getenv("WORKER_SECRET", "")
    if not expected_secret or not x_worker_secret or not hmac.compare_digest(
        x_worker_secret, expected_secret
    ):
        raise HTTPException(status_code=401, detail="Unauthorized")

    if not resume.filename:
        raise HTTPException(status_code=400, detail="Resume file is missing a filename.")

    if len(sessionId) > 64 or len(jd) > 5000:
        raise HTTPException(status_code=422, detail="Interview context exceeds allowed limits.")
    if not resume.filename.lower().endswith((".pdf", ".docx")):
        raise HTTPException(status_code=400, detail="Only PDF and DOCX resumes are supported.")

    file_bytes = await resume.read(2 * 1024 * 1024 + 1)
    if len(file_bytes) > 2 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Resume file exceeds the 2 MB limit.")
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Failed to fetch the resume bytes.")

    try:
        resume_text, _file_type = _extract_raw_text(file_bytes, resume.filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not resume_text or not resume_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Failed to extract readable text from the uploaded resume.",
        )

    jd_text = (jd or "").strip()
    if not jd_text:
        raise HTTPException(status_code=400, detail="Job description is required.")

    parse_jd = job_description_text(JdRequest(text=jd_text))

    return {
        "sessionId": sessionId,
        "resumeText": resume_text,
        "parseJd": parse_jd.page_content,
    }

    
    
