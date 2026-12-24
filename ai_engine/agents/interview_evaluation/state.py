"""Typed state shared by the sequential interview evaluation graph."""

from typing import TypedDict

from ai_engine.schemas.interview_evaluation_schema import InterviewSession


class InterviewEvaluationState(TypedDict, total=False):
    interview_id: str
    evaluation_job_id: str | None
    interview_configuration: dict[str, object]
    original_transcript: list[dict[str, object]]
    session: InterviewSession
    normalized_transcript: list[dict[str, object]]
    candidate_turns: list[dict[str, object]]
    interviewer_turns: list[dict[str, object]]
    transcript_statistics: dict[str, int | float]
    question_evaluations: dict[str, object]
    performance_analysis: dict[str, object]
    adaptive_progress: dict[str, object] | None
    recommendation_result: dict[str, object]
    final_evaluation: dict[str, object]
