import json
from dotenv import load_dotenv
# import logging
# logger = logging.getLogger("uvicorn")
from ai_engine.agents.resume_tailoring.state import AgentState
from ai_engine.agents.resume_tailoring.tools.deterministic_matcher import calculate_deterministic_metrics
from ai_engine.agents.resume_tailoring.tools.flatten_tailored_resume import _flatten_tailored_resume
from ai_engine.agents.resume_tailoring.prompts.evaluator_prompt import EVALUATOR_PROMPT
from ai_engine.agents.resume_tailoring.prompts.re_evaluator_prompt import RE_EVALUATOR_PROMPT
from ai_engine.services.llm_service import generate_json
from ai_engine.agents.resume_tailoring.schemas.re_evaluator_schema import ReEvaluatorResponse
from ai_engine.agents.resume_tailoring.schemas.evaluator_schema import ResumeAnalysis
from ai_engine.agents.resume_tailoring.schemas.experience_evaluation import ExperienceDimensions
from ai_engine.agents.resume_tailoring.tools.experience_scoring import (
    EXPERIENCE_SCORING_VERSION,
    calculate_experience_score,
    validate_consistent_experience_applicability,
)

ATS_SCORE_TIE_MARGIN = 3


def _build_resume_recommendation(
    original_score: int,
    tailored_score: int,
    unsupported_claims: list[dict],
    original_formatting_score: int,
    tailored_formatting_score: int,
) -> tuple[str, str, int]:
    score_delta = tailored_score - original_score

    if unsupported_claims:
        return (
            "original",
            (
                f"Use the original resume for now. The tailored version contains "
                f"{len(unsupported_claims)} claim(s) that could not be verified "
                "against the supplied resume evidence. Review those claims before using it."
            ),
            score_delta,
        )

    if tailored_formatting_score < original_formatting_score:
        return (
            "original",
            (
                "The tailored resume is missing standard sections present in the "
                "original. Keep the original unless you restore those sections."
            ),
            score_delta,
        )

    if score_delta > ATS_SCORE_TIE_MARGIN:
        return (
            "tailored",
            (
                f"The tailored version scores {score_delta} points higher under "
                "the shared scoring rubric, with no unsupported claims detected."
            ),
            score_delta,
        )

    if score_delta < -ATS_SCORE_TIE_MARGIN:
        return (
            "original",
            (
                f"The original scores {abs(score_delta)} points higher under "
                "the shared scoring rubric. Tailoring reduced the estimated match, "
                "so keep the original for this job."
            ),
            score_delta,
        )

    return (
        "comparable",
        (
            f"The scores differ by {abs(score_delta)} point(s), within the "
            f"{ATS_SCORE_TIE_MARGIN}-point comparison margin. Treat them as comparable "
            "and choose the version whose wording and evidence you prefer."
        ),
        score_delta,
    )


def evaluate_ats_node(state: AgentState) -> dict:
    """
    Evaluates resume using deterministic matching
    and the centralized LLM service.
    """
    # 1. Run Deterministic Engine (spaCy + rapidfuzz)
    deterministic = calculate_deterministic_metrics(state["raw_resume"], state["raw_jd"])
    
    # 2. Run Gemini 2.5 Flash Engine
    prompt = EVALUATOR_PROMPT.format(
        raw_resume=state["raw_resume"],
        raw_jd=state["raw_jd"]
    )
    
    # 3. Generate LLM evaluation with fallback

    llm_result = generate_json(
            prompt=prompt,
            temperature=0.0,
            operation="ats_evaluator",
            schema=ResumeAnalysis,
        )
    
    # 4. Calculate composite score
    keyword_score = deterministic["exact_keyword_score"]
    experience_dimensions = ExperienceDimensions.model_validate(
        llm_result["experience_dimensions"]
    )
    exp_score = calculate_experience_score(experience_dimensions)
    fmt_score = 100 if not deterministic["missing_sections"] else 50
    
    final_score = int((keyword_score * 0.4) + (exp_score * 0.4) + (fmt_score * 0.2))
    
    # 5. Merge deterministic and semantic matches
    combined_matched = list(set(deterministic["matched_keywords"] + llm_result.get("matched_skills", [])))
    combined_missing = {
        "truly_missing": llm_result.get("missing_skills", {}).get("truly_missing", []),
        "partially_supported": llm_result.get("missing_skills", {}).get("partially_supported", [])
    }
    
     # 6. Formatting alerts
    formatting_alerts = [f"Missing standard section: {sec}" for sec in deterministic["missing_sections"]]
    red_flags = llm_result.get("red_flags", [])
    formatting_alerts.extend([rf["issue"] for rf in red_flags if isinstance(rf, dict) and "issue" in rf])

    # 7. Return updated LangGraph state
    return {
        "ats_score": final_score,

        "score_breakdown": {
            "keyword_match_score": keyword_score,
            "experience_match_score": exp_score,
            "formatting_score": fmt_score
        },

        "matched_skills": combined_matched,

        "missing_skills": combined_missing,

        "weak_verbs": llm_result.get(
            "weak_verbs", []
        ),

        "formatting_alerts": formatting_alerts,

        "requirement_analysis": llm_result.get(
            "requirement_analysis", []
        ),

        "experience_evidence": llm_result.get(
            "experience_evidence", []
        ),

        "experience_dimensions": experience_dimensions.model_dump(),
        "experience_scoring_version": EXPERIENCE_SCORING_VERSION,

        "curation_signals": llm_result.get(
            "curation_signals", {}
        ),

        "strategic_recommendation": llm_result.get(
            "strategic_recommendation", ""
        )
    }



# TAILORED RESUME RE-EVALUATION
def re_evaluate_tailored_ats_node(state: AgentState) -> dict:
    """NODE 4: Re-evaluates the tailored resume using
    deterministic matching and LLM analysis.

    Experience claims are compared against
    the original resume."""
    
    tailored_data = state.get("tailored_resume", {})
    
    # Convert structured dictionary into a plain string format
    tailored_text = _flatten_tailored_resume(tailored_data)
    
    if not tailored_text:
        # Fallback to raw resume if tailored text generation failed
        tailored_text = state.get("raw_resume", "")

    # 1. Deterministic evaluation
    deterministic = calculate_deterministic_metrics(tailored_text, state["raw_jd"])
    
    # 2. Dynamic Keyword Score from the updated document
    keyword_score = deterministic["exact_keyword_score"]
    
    original_dimensions = ExperienceDimensions.model_validate(
        state["experience_dimensions"]
    )

    # 3. Prepare re-evaluator prompt
    prompt = RE_EVALUATOR_PROMPT.format(

        raw_resume=state["raw_resume"],

        tailored_resume=tailored_text,

        raw_jd=state["raw_jd"],

        original_dimension_applicability=json.dumps(
            {
                name: getattr(original_dimensions, name).score is not None
                for name in (
                    "technical_experience",
                    "responsibility_alignment",
                    "experience_level_and_type",
                    "technical_depth",
                    "evidence_strength",
                )
            },
            indent=2,
        ),

        missing_skills=json.dumps(
            state.get("missing_skills", {}),
            indent=2
        ),

        experience_evidence=json.dumps(
            state.get("experience_evidence", []),
            indent=2
        ),

        requirement_analysis=json.dumps(
            state.get("requirement_analysis", []),
            indent=2
        )
    )

     # 4. LLM-based re-evaluation

    llm_result = generate_json(
        prompt=prompt,
        temperature=0.0,
        operation="ats_re_evaluator",
        schema=ReEvaluatorResponse
    )

    experience_dimensions = ExperienceDimensions.model_validate(
        llm_result["experience_dimensions"]
    )
    validate_consistent_experience_applicability(
        original_dimensions,
        experience_dimensions,
    )
    experience_score = calculate_experience_score(experience_dimensions)

    unsupported_claims = llm_result["unsupported_claims"]
    supported_improvements = llm_result["supported_improvements"]


    # 5. Deterministic formatting score and warnings.
    fmt_score = 100 if not deterministic["missing_sections"] else 50
    tailored_formatting_alerts = [
        f"Missing standard section: {section}"
        for section in deterministic["missing_sections"]
    ]
    
    # 6. Final composite ATS score
    tailored_final_score = int((keyword_score * 0.4) + (experience_score * 0.4) + (fmt_score * 0.2))
    resume_recommendation, recommendation_reason, score_delta = _build_resume_recommendation(
        int(state["ats_score"]),
        tailored_final_score,
        unsupported_claims,
        int(state.get("score_breakdown", {}).get("formatting_score", 0)),
        fmt_score,
    )

    return {
        "tailored_ats_score": tailored_final_score,
        "score_delta": score_delta,
        "resume_recommendation": resume_recommendation,
        "recommendation_reason": recommendation_reason,
        "unsupported_claims": unsupported_claims,
        "supported_improvements": supported_improvements,
        "tailored_experience_dimensions": experience_dimensions.model_dump(),
        "tailored_experience_evidence": llm_result["experience_evidence"],
        "experience_scoring_version": EXPERIENCE_SCORING_VERSION,
        "tailored_formatting_alerts": tailored_formatting_alerts,

        "tailored_score_breakdown": {
            "keyword_match_score": keyword_score,
            "experience_match_score": experience_score,
            "formatting_score": fmt_score
        }
    }
