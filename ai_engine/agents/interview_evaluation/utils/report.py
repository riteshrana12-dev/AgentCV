"""Evidence-reference normalization and insufficient-evidence rules."""

from ai_engine.schemas.interview_evaluation_schema import (
    CommunicationAnalysis,
    DimensionScores,
    InterviewEvaluationReport,
    InterviewSession,
    SpeechAnalytics,
)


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

    if session.interviewMode == "adaptive":
        limitation = (
            "No candidate responses were saved, so adaptive learning progress could not be assessed."
            if not has_candidate_response
            else "Candidate responses were saved, but none could be reliably linked to an assessable adaptive interview question."
        )
    else:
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
    adaptive_progress = report.adaptiveProgress
    if session.interviewMode == "adaptive" and isinstance(adaptive_progress, dict):
        adaptive_progress = {
            **adaptive_progress,
            "summary": limitation,
            "comparisons": [
                {
                    **item,
                    "status": "unassessed",
                    "currentScore": None,
                    "currentEvidenceTurns": [],
                    "rationale": response_note,
                }
                for item in adaptive_progress.get("comparisons", [])
                if isinstance(item, dict)
            ],
            "limitations": list(adaptive_progress.get("limitations", [])) + [response_note],
        }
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
            ) if report.jobAlignmentAnalysis is not None else None,
            "resumeClaimEvaluations": resume_claims,
            "adaptiveProgress": adaptive_progress,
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


