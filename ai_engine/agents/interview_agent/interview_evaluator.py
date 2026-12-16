"""Generate a validated, evidence-based evaluation for an interview session."""

import json
import logging

from ai_engine.agents.system_prompts.interview_evaluator_prompt import (
    INTERVIEW_EVALUATOR_PROMPT,
)
from ai_engine.schemas.interview_evaluation_schema import (
    CommunicationAnalysis,
    DimensionScores,
    InterviewEvaluationReport,
    InterviewSession,
    SpeechAnalytics,
)
from ai_engine.services.llm_service import generate_json

logger = logging.getLogger("uvicorn")

_DIMENSION_WEIGHTS = {
    "technicalAccuracy": 0.30,
    "problemSolving": 0.20,
    "depthOfKnowledge": 0.15,
    "practicalApplication": 0.15,
    "answerRelevance": 0.10,
    "communication": 0.10,
}


def _overall_score(report: InterviewEvaluationReport) -> float | None:
    scores = report.dimensionScores.model_dump()
    available = [
        (scores[name], weight)
        for name, weight in _DIMENSION_WEIGHTS.items()
        if scores[name] is not None
    ]
    if not available:
        return None

    weighted_score = sum(score * weight for score, weight in available)
    available_weight = sum(weight for _, weight in available)
    return round(weighted_score / available_weight, 2)


def _performance_level(score: float | None) -> str:
    if score is None:
        return "insufficient_data"
    if score >= 85:
        return "exceptional"
    if score >= 70:
        return "strong"
    if score >= 55:
        return "competent"
    return "developing"


def _normalize_evidence_references(
    report: InterviewEvaluationReport,
    session: InterviewSession,
) -> InterviewEvaluationReport:
    """Drop model-generated turn references that do not exist in the transcript."""
    agent_turn_ids = {turn.idx for turn in session.turns if turn.role == "agent"}
    candidate_turns = {turn.idx: turn for turn in session.turns if turn.role == "user"}
    user_turn_ids = set(candidate_turns)
    executive_summary = report.executiveSummary
    invalid_question_references = False
    question_evaluations = []

    for item in report.questionEvaluations:
        if item.turnIndex not in agent_turn_ids:
            invalid_question_references = True
            continue

        answer_turn_index = item.answerTurnIndex
        answer_exists = (
            answer_turn_index in user_turn_ids
            and answer_turn_index is not None
            and answer_turn_index > item.turnIndex
        )
        if not answer_exists:
            item = item.model_copy(
                update={
                    "answerTurnIndex": None,
                    "answered": False,
                    "score": None,
                    "evidence": None,
                }
            )
        else:
            answer_text = candidate_turns[answer_turn_index].text
            normalized_answer = " ".join(answer_text.casefold().split())
            normalized_evidence = " ".join((item.evidence or "").casefold().split())
            if not normalized_evidence or normalized_evidence not in normalized_answer:
                # Keep the saved answer linked, but remove unsupported quotes and
                # its score so the report never presents invented evidence as fact.
                item = item.model_copy(update={"score": None, "evidence": None})
        question_evaluations.append(item)

    if invalid_question_references:
        executive_summary = (
            f"{executive_summary.rstrip()} Some generated question feedback could not be linked to saved transcript turns and was omitted."
        )

    competencies = []
    for item in report.competencyEvaluations:
        evidence_turns = [
            turn_id for turn_id in item.evidenceTurns if turn_id in user_turn_ids
        ]
        if evidence_turns:
            competencies.append(item.model_copy(update={"evidenceTurns": evidence_turns}))

    strengths = []
    for item in report.strengths:
        evidence_turns = [
            turn_id for turn_id in item.evidenceTurns if turn_id in user_turn_ids
        ]
        if evidence_turns:
            strengths.append(item.model_copy(update={"evidenceTurns": evidence_turns}))

    weaknesses = []
    for item in report.weaknesses:
        evidence_turns = [
            turn_id for turn_id in item.evidenceTurns if turn_id in user_turn_ids
        ]
        if evidence_turns:
            weaknesses.append(item.model_copy(update={"evidenceTurns": evidence_turns}))

    resume_claims = report.resumeClaimEvaluations
    if resume_claims is not None:
        normalized_claims = []
        for item in resume_claims:
            evidence_turns = [
                turn_id for turn_id in item.evidenceTurns if turn_id in user_turn_ids
            ]
            if evidence_turns:
                normalized_claims.append(
                    item.model_copy(update={"evidenceTurns": evidence_turns})
                )
            else:
                normalized_claims.append(
                    item.model_copy(
                        update={
                            "status": "not_assessed",
                            "evidenceTurns": [],
                            "note": "No saved candidate turn provided evidence for this claim.",
                        }
                    )
                )
        resume_claims = normalized_claims

    return report.model_copy(
        update={
            "questionEvaluations": question_evaluations,
            "competencyEvaluations": competencies,
            "strengths": strengths,
            "weaknesses": weaknesses,
            "resumeClaimEvaluations": resume_claims,
            "executiveSummary": executive_summary,
        }
    )


def _enforce_insufficient_data_report(
    report: InterviewEvaluationReport,
    session: InterviewSession,
) -> InterviewEvaluationReport:
    """Prevent a generated score when the persisted session has no candidate turns."""
    has_candidate_response = any(
        turn.role == "user" and turn.text.strip() for turn in session.turns
    )
    has_assessable_answer = any(
        question.questionType != "clarification"
        and question.answered
        and question.score is not None
        for question in report.questionEvaluations
    )
    if has_candidate_response and has_assessable_answer:
        return report

    limitation = (
        "No candidate responses were saved, so interview performance and role fit could not be assessed."
        if not has_candidate_response
        else "Candidate responses were saved, but none could be reliably linked to an assessable interview question."
    )
    resume_claims = report.resumeClaimEvaluations
    if resume_claims is not None:
        resume_claims = [
            item.model_copy(
                update={
                    "status": "not_assessed",
                    "evidenceTurns": [],
                    "note": "No candidate responses were available to assess this resume claim.",
                }
            )
            for item in resume_claims
        ]

    response_note = (
        "No candidate responses were saved."
        if not has_candidate_response
        else "No candidate answer could be reliably linked to an assessable question."
    )
    behavioral = report.typeSpecificAnalysis.behavioralAnalysis
    if behavioral is not None:
        behavioral = behavioral.model_copy(
            update={
                "situation": None,
                "task": None,
                "action": None,
                "result": None,
                "notes": response_note,
            }
        )
    system_design = report.typeSpecificAnalysis.systemDesignAnalysis
    if system_design is not None:
        system_design = system_design.model_copy(
            update={
                "requirementsGathering": None,
                "architecture": None,
                "scalability": None,
                "tradeoffs": None,
                "notes": response_note,
            }
        )

    return report.model_copy(
        update={
            "overallScore": None,
            "performanceLevel": "insufficient_data",
            "executiveSummary": limitation,
            "assessmentCoverage": 0.0 if report.totalQuestions else None,
            "dimensionScores": DimensionScores(
                technicalAccuracy=None,
                problemSolving=None,
                communication=None,
                answerRelevance=None,
                depthOfKnowledge=None,
                practicalApplication=None,
            ),
            "answeredQuestions": 0,
            "competencyEvaluations": [],
            "communicationAnalysis": CommunicationAnalysis(
                clarity=None,
                structure=None,
                conciseness=None,
                notes=response_note,
            ),
            "strengths": [],
            "weaknesses": [],
            "speechAnalytics": SpeechAnalytics(
                fillerWordCount=None,
                averageAnswerWords=None,
                hedgingInstances=None,
                notes="No assessable candidate transcript was available for speech analysis.",
            ),
            "jobAlignmentScore": None,
            "jobAlignmentAnalysis": report.jobAlignmentAnalysis.model_copy(
                update={
                    "coverage": 0.0,
                    "matchedRequirements": [],
                    "missingRequirements": [],
                    "summary": response_note,
                }
            ),
            "resumeClaimEvaluations": resume_claims,
            "typeSpecificAnalysis": report.typeSpecificAnalysis.model_copy(
                update={
                    "behavioralAnalysis": behavioral,
                    "systemDesignAnalysis": system_design,
                }
            ),
            "recommendations": report.recommendations.model_copy(
                update={
                    "roadmap": [],
                    "practiceQuestions": [],
                    "nextSteps": [
                        "Complete an interview with assessable candidate responses to receive evidence-based feedback."
                    ],
                }
            ),
        }
    )


def interview_evaluation(session: InterviewSession) -> dict:
    """Evaluate one session and return fields matching InterviewEvaluation."""
    if not isinstance(session, InterviewSession):
        session = InterviewSession.model_validate(session)

    transcript = json.dumps(
        [
            {
                "turnIndex": turn.idx,
                "role": turn.role,
                "text": turn.text,
                "wasInterrupted": turn.wasInterrupted,
            }
            for turn in session.turns
        ],
        ensure_ascii=False,
        indent=2,
    )
    prompt = INTERVIEW_EVALUATOR_PROMPT.format(
        company_name=session.companyName or "Not provided",
        position=session.position,
        interview_level=session.difficulty,
        interview_type=session.interviewType,
        interview_duration=f"{session.duration} minutes",
        focus_areas=session.focusAreas or "Not specified",
        job_description=session.jd,
        resume_text=session.resumeText or "Not provided",
        transcript=transcript,
    )

    generated = generate_json(
        prompt=prompt,
        temperature=0.1,
        operation="interview_evaluation",
        schema=InterviewEvaluationReport,
    )
    report = InterviewEvaluationReport.model_validate(generated)
    report = _normalize_evidence_references(report, session)
    report = _enforce_insufficient_data_report(report, session)

    substantive_questions = [
        question
        for question in report.questionEvaluations
        if question.questionType != "clarification"
    ]
    total_questions = len(substantive_questions)
    answered_questions = sum(question.answered for question in substantive_questions)
    assessed_questions = sum(
        question.answered and question.score is not None
        for question in substantive_questions
    )
    assessment_coverage = (
        round(assessed_questions / total_questions * 100, 2)
        if total_questions
        else None
    )

    executive_summary = report.executiveSummary
    has_candidate_response = any(
        turn.role == "user" and turn.text.strip() for turn in session.turns
    )
    if (
        has_candidate_response
        and assessment_coverage is not None
        and assessment_coverage < 50
    ):
        executive_summary = (
            f"{executive_summary.rstrip()} Assessment coverage was limited: "
            "fewer than half of the substantive questions had enough evidence to score."
        )

    overall_score = _overall_score(report)
    report = report.model_copy(
        update={
            "overallScore": overall_score,
            "performanceLevel": _performance_level(overall_score),
            "assessmentCoverage": assessment_coverage,
            "totalQuestions": total_questions,
            "answeredQuestions": answered_questions,
            "executiveSummary": executive_summary,
        }
    )

    logger.info(
        "Interview evaluation generated | session_id=%s | questions=%s | answered=%s | coverage=%s",
        session.id,
        total_questions,
        answered_questions,
        assessment_coverage,
    )
    return report.model_dump(mode="json")
