"""Deterministically merge, normalize, and validate the unchanged report."""

import logging

from ai_engine.agents.interview_evaluation.utils.report import (
    _enforce_insufficient_data_report,
    _normalize_evidence_references,
)
from ai_engine.agents.interview_evaluation.utils.scoring import overall_score, performance_level
from ai_engine.agents.interview_evaluation.utils.transcript import average_answer_words
from ai_engine.schemas.interview_evaluation_schema import (
    DimensionScores,
    InterviewEvaluationReport,
    InterviewSession,
    SpeechAnalytics,
)

logger = logging.getLogger("uvicorn")


def finalize_evaluation_node(state: dict) -> dict:
    session = InterviewSession.model_validate(state["session"])
    questions = state["question_evaluations"]["questionEvaluations"]
    performance = state["performance_analysis"]
    recommendations = state["recommendation_result"]
    substantive = [item for item in questions if item["questionType"] != "clarification"]
    report = InterviewEvaluationReport.model_validate(
        {
            "overallScore": None,
            "performanceLevel": None,
            "executiveSummary": recommendations["executiveSummary"],
            "assessmentCoverage": None,
            "dimensionScores": performance["dimensionScores"],
            "totalQuestions": len(substantive),
            "answeredQuestions": sum(bool(item["answered"]) for item in substantive),
            "questionEvaluations": questions,
            "competencyEvaluations": performance["competencyEvaluations"],
            "communicationAnalysis": performance["communicationAnalysis"],
            "strengths": performance["strengths"],
            "weaknesses": performance["weaknesses"],
            "speechAnalytics": performance["speechAnalytics"],
            "jobAlignmentScore": performance["jobAlignmentScore"],
            "jobAlignmentAnalysis": performance["jobAlignmentAnalysis"],
            "resumeClaimEvaluations": performance["resumeClaimEvaluations"],
            "typeSpecificAnalysis": performance["typeSpecificAnalysis"],
            "recommendations": recommendations["recommendations"],
            "adaptiveProgress": state.get("adaptive_progress"),
        }
    )
    report = _normalize_evidence_references(report, session)
    report = _enforce_insufficient_data_report(report, session)

    substantive = [item for item in report.questionEvaluations if item.questionType != "clarification"]
    total_questions = len(substantive)
    answered_questions = sum(item.answered for item in substantive)
    assessed_questions = sum(item.answered and item.score is not None for item in substantive)
    coverage = round(assessed_questions / total_questions * 100, 2) if total_questions else None
    summary = report.executiveSummary
    has_candidate_response = any(turn.role == "user" and turn.text.strip() for turn in session.turns)
    if has_candidate_response and coverage is not None and coverage < 50:
        summary = f"{summary.rstrip()} Assessment coverage was limited: fewer than half of the substantive questions had enough evidence to score."

    if report.performanceLevel != "insufficient_data":
        score = overall_score(report.dimensionScores)
        report = report.model_copy(
            update={
                "overallScore": score,
                "performanceLevel": performance_level(score),
                "assessmentCoverage": coverage,
                "totalQuestions": total_questions,
                "answeredQuestions": answered_questions,
                "executiveSummary": summary,
            }
        )
    else:
        report = report.model_copy(update={
            "overallScore": None,
            "performanceLevel": "insufficient_data",
            "assessmentCoverage": 0.0 if total_questions else None,
            "totalQuestions": total_questions,
            "answeredQuestions": 0,
            "dimensionScores": DimensionScores(
                technicalAccuracy=None,
                problemSolving=None,
                communication=None,
                answerRelevance=None,
                depthOfKnowledge=None,
                practicalApplication=None,
            ),
            "executiveSummary": report.executiveSummary,
        })

    answer_indices = {
        item.answerTurnIndex
        for item in report.questionEvaluations
        if item.questionType != "clarification" and item.answerTurnIndex is not None and item.answered
    }
    speech = report.speechAnalytics.model_copy(
        update={"averageAnswerWords": average_answer_words(state["candidate_turns"], answer_indices)}
    )
    report = report.model_copy(update={"speechAnalytics": SpeechAnalytics.model_validate(speech)})
    final_report = InterviewEvaluationReport.model_validate(report.model_dump(mode="python"))
    logger.info(
        "Interview evaluation finalized | interview_id=%s | questions=%s | answered=%s | coverage=%s",
        session.id,
        total_questions,
        answered_questions,
        final_report.assessmentCoverage,
    )
    return {"final_evaluation": final_report.model_dump(mode="json")}
