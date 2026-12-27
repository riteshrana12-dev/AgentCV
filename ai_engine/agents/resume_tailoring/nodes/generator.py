import json 
import logging
logger = logging.getLogger("uvicorn")
from uuid import uuid4
from ai_engine.config.supabase_config import supabase

from ai_engine.agents.resume_tailoring.state import AgentState
from ai_engine.agents.resume_tailoring.tools.exporter import ExportResumeData, ResumeSection, export_docx, export_pdf
from ai_engine.agents.resume_tailoring.prompts.generator_prompt import GENERATOR_PROMPT
from ai_engine.services.llm_service import generate_json
from ai_engine.agents.resume_tailoring.schemas.generator_schema import GeneratorResponse
logger = logging.getLogger("uvicorn")

def _validate_generator_result(result: dict):

    for field in (
        "cover_letter",
        "cold_email",
        "linkedin_message"
    ):

        if (
            not isinstance(result[field], str)
            or not result[field].strip()
        ):

            raise ValueError(
                f"Invalid generated content: {field}"
            )


def generate_docs_node(state: AgentState)-> dict:    

    # 1. Prepare existing prompt

    prompt = GENERATOR_PROMPT.format(
        matched_skills = json.dumps(state.get("matched_skills",[])),
        missing_skills = json.dumps(state.get("missing_skills",[])),
        tailored_resume = json.dumps(state.get("tailored_resume", {}), ensure_ascii=False, indent=2),
        raw_jd=state["raw_jd"],
        raw_resume=state["raw_resume"]
    )

    # LLM CALL
    result = generate_json(
    prompt=prompt,
    temperature=0.4,
    operation="document_generator",
    schema=GeneratorResponse,
    validator=_validate_generator_result
)
    
    tailored_resume = state.get("tailored_resume", {})
    if not tailored_resume or not tailored_resume.get("sections"):
        raise ValueError("tailor_resume node returned no structured resume sections")

    # 4. Normalize resume sections
    sections_by_title: dict[str, ResumeSection] = {}
    for section in tailored_resume["sections"]:
        title = str(section.get("title", "")).strip()
        lines = [str(line).strip() for line in section.get("lines", []) if str(line).strip()]
        if not title or not lines:
            continue
        if title not in sections_by_title:
            sections_by_title[title] = ResumeSection(title=title, lines=[])
        sections_by_title[title].lines.extend(lines)

    if not sections_by_title:
        raise ValueError("tailor_resume node returned only empty sections")

    # 5. Prepare exporter data
    resume_data = ExportResumeData(
        name=tailored_resume.get("name") or state.get("candidate_name") or "Candidate",
        contact=tailored_resume.get("contact", ""),
        sections=list(sections_by_title.values()),
    )

    # logger.info(
    #     "Exporting tailored resume: sections=%s lines=%d",
    #     list(sections_by_title),
    #     sum(len(section.lines) for section in resume_data.sections),
    # )
    
    
    # 6. Generate documents

    docx_bytes = export_docx(data=resume_data)

    pdf_bytes = export_pdf(data=resume_data)


    # 7. Generate storage paths
    resume_id = state["resume_id"]

    docx_storage_path = f"tailored/{resume_id}-{uuid4()}.docx"
    pdf_storage_path = f"tailored/{resume_id}-{uuid4()}.pdf"

    # 8. Upload generated documents
    try:
        supabase.storage.from_("resumes").upload(
            docx_storage_path,
            docx_bytes,
            {"content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
        )
        # logger.info("Uploaded tailored DOCX: path=%s bytes=%d", docx_storage_path, len(docx_bytes))

        supabase.storage.from_("resumes").upload(
            pdf_storage_path,
            pdf_bytes,
            {"content-type": "application/pdf"},
        )
        logger.info("Uploaded tailored PDF: path=%s bytes=%d", pdf_storage_path, len(pdf_bytes))
    except Exception:
        logger.exception("Failed to upload tailored resume files to Supabase Storage")
        raise

    # Keep documents private. The Node backend turns these storage references
    # into short-lived signed URLs only after checking the requesting user owns
    # the resume history item.
    docx_storage_reference = f"storage://resumes/{docx_storage_path}"
    pdf_storage_reference = f"storage://resumes/{pdf_storage_path}"

    node_result = {
        "cover_letter": result["cover_letter"],

        "cold_email": result["cold_email"],

        "linkedin_message": result["linkedin_message"],

        "generated_docx_url": docx_storage_reference,

        "generated_pdf_url": pdf_storage_reference
    }

    return node_result
