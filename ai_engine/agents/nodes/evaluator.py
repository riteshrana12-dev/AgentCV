import json
from dotenv import load_dotenv
# import logging
# logger = logging.getLogger("uvicorn")
from ai_engine.agents.state import AgentState
from ai_engine.tools.deterministic_matcher import calculate_deterministic_metrics
from ai_engine.tools.flatten_tailored_resume import _flatten_tailored_resume
from ai_engine.agents.system_prompts.evaluator_prompt import EVALUATOR_PROMPT
from ai_engine.agents.system_prompts.re_evaluator_prompt import RE_EVALUATOR_PROMPT
from ai_engine.services.llm_service import generate_json
from ai_engine.schemas.re_evaluator_schema import ReEvaluatorResponse
from ai_engine.schemas.evaluator_schema import ResumeAnalysis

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
    exp_score = llm_result.get("experience_score")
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
    
    # 3. Dynamic experience calculation based on resolved missing skills
    baseline_exp_score = state.get("score_breakdown", {}).get("experience_match_score", 50)

    # 3. Prepare re-evaluator prompt
    prompt = RE_EVALUATOR_PROMPT.format(

        raw_resume=state["raw_resume"],

        tailored_resume=tailored_text,

        raw_jd=state["raw_jd"],

        baseline_experience_score=baseline_exp_score,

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

    experience_score = llm_result[
        "experience_score"
    ]

    unsupported_claims = llm_result[
        "unsupported_claims"
    ]

    # Fail safely rather than rewarding fabrication.

    if unsupported_claims:

        raise ValueError(
            "Tailored resume contains potentially "
            "unsupported experience claims"
        )


    new_exp_score = llm_result["experience_score"]

    # differnt provider evaluate the experience score different way so for smoothing the experience score this below commented code will get use

    # exp_score = round(
    #     (baseline_score * 0.3)
    #     + (new_exp_score * 0.7),
    #     2
    # )

    # baseline_score = state.get(
    # "score_breakdown", {}
    # ).get("experience_match_score", 50)

    # fmt_score = 100 if not deterministic["missing_sections"] else 50
    # tailored_final_score = int((keyword_score * 0.4) + (exp_score * 0.4) + (fmt_score * 0.2))

    # return {
    #     "tailored_ats_score": tailored_final_score,
    #     "tailored_score_breakdown": {
    #         "keyword_match_score": keyword_score,
    #         "experience_match_score": exp_score,
    #         "formatting_score": fmt_score
    #     }
    # }


    # 5. Deterministic formatting score
    
    fmt_score = 100 if not deterministic["missing_sections"] else 50
    
    # 6. Final composite ATS score
    tailored_final_score = int((keyword_score * 0.4) + (experience_score * 0.4) + (fmt_score * 0.2))

    return {
        "tailored_ats_score": tailored_final_score,

        "tailored_score_breakdown": {
            "keyword_match_score": keyword_score,
            "experience_match_score": new_exp_score,
            "formatting_score": fmt_score
        }
    }
