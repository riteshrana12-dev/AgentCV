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

# VALIDATE EVALUATOR RESPONSE
def _validate_evaluator_result(result:dict):
    experience_score = result["experience_score"]

    if(type(experience_score) not in (int, float) or not 0 <= experience_score <= 100):
        raise ValueError("Invalid experience score")

    if not isinstance(result["matched_skills"], list):
        raise ValueError(
            "matched_skills must be a list"
        )

    if not isinstance(result["missing_skills"], dict):
        raise ValueError(
            "missing_skills must be a dictionary"
        )

    for field in (
        "truly_missing",
        "partially_supported"
    ):

        if not isinstance(
            result["missing_skills"].get(field),
            list
        ):
            raise ValueError(
                f"Invalid missing_skills.{field}"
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
        required_fields=(
            "experience_score",
            "matched_skills",
            "missing_skills",
            "weak_verbs",
            "red_flags",
            "requirement_analysis",
            "experience_evidence",
            "curation_signals",
            "strategic_recommendation"
        ),
        validator=_validate_evaluator_result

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



# VALIDATE RE-EVALUATOR RESPONSE

def _validate_re_evaluator_result(result: dict):

    score = result["experience_score"]

    if (
        type(score) not in (int, float)
        or not 0 <= score <= 100
    ):
        raise ValueError(
            "Invalid re-evaluated experience score"
        )

    if not isinstance(
        result["unsupported_claims"],
        list
    ):
        raise ValueError(
            "unsupported_claims must be a list"
        )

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
        required_fields=(
            "experience_score",
            "unsupported_claims",
            "supported_improvements",
            "evaluation_reason"
        ),
        validator=_validate_re_evaluator_result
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



    baseline_score = state.get(
    "score_breakdown", {}
    ).get("experience_match_score", 50)

    new_exp_score = llm_result["experience_score"]

    exp_score = round(
        (baseline_score * 0.3)
        + (new_exp_score * 0.7),
        2
    )


    # differnt provider evaluate the experience score different way so for smoothing the experience score this below commented code will get use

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
            "experience_match_score": experience_score,
            "formatting_score": fmt_score
        }
    }