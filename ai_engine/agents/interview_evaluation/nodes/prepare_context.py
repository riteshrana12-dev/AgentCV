"""Deterministic validation and preparation of persisted interview evidence."""

import logging

from ai_engine.schemas.interview_evaluation_schema import InterviewSession
from ai_engine.agents.interview_evaluation.utils.transcript import prepare_transcript

logger = logging.getLogger("uvicorn")


def prepare_context_node(state: dict) -> dict:
    session = InterviewSession.model_validate(state["session"])
    indices = [turn.idx for turn in session.turns]
    if len(indices) != len(set(indices)):
        raise ValueError("Interview transcript contains duplicate turn indices.")
    normalized, candidate, interviewer, stats = prepare_transcript(session)
    if not normalized:
        raise ValueError("Interview transcript is empty.")
    configuration = {
        "mode": session.interviewMode,
        "adaptiveContext": session.adaptiveContext,
        "projectContext": session.projectContext,
        "learningTrack": session.learningTrack,
        "companyName": session.companyName,
        "position": session.position,
        "level": session.difficulty,
        "type": session.interviewType,
        "duration": session.duration,
        "focusAreas": session.focusAreas,
        "jobDescription": session.jd,
        "resumeText": session.resumeText,
    }
    logger.info(
        "Interview evaluation context prepared | interview_id=%s | turns=%s | candidate_turns=%s",
        session.id,
        stats["turnCount"],
        stats["candidateTurnCount"],
    )
    return {
        "interview_id": session.id,
        "interview_configuration": configuration,
        "original_transcript": [turn.model_dump(mode="json") for turn in session.turns],
        "normalized_transcript": normalized,
        "candidate_turns": candidate,
        "interviewer_turns": interviewer,
        "transcript_statistics": stats,
    }
