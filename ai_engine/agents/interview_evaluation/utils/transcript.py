"""Transcript normalization and deterministic speech statistics."""

from ai_engine.schemas.interview_evaluation_schema import InterviewSession


def prepare_transcript(session: InterviewSession) -> tuple[list[dict], list[dict], list[dict], dict]:
    turns = [
        {
            "turnIndex": turn.idx,
            "role": turn.role,
            "text": turn.text.strip(),
            "wasInterrupted": turn.wasInterrupted,
        }
        for turn in session.turns
    ]
    return (
        turns,
        [turn for turn in turns if turn["role"] == "user"],
        [turn for turn in turns if turn["role"] == "agent"],
        {
            "turnCount": len(turns),
            "candidateTurnCount": sum(turn["role"] == "user" for turn in turns),
            "interviewerTurnCount": sum(turn["role"] == "agent" for turn in turns),
            "interruptedCandidateTurnCount": sum(
                turn["role"] == "user" and turn["wasInterrupted"] for turn in turns
            ),
        },
    )


def average_answer_words(candidate_turns: list[dict], answer_indices: set[int]) -> float | None:
    counts = [
        len(str(turn["text"]).split())
        for turn in candidate_turns
        if turn["turnIndex"] in answer_indices and str(turn["text"]).strip()
    ]
    return round(sum(counts) / len(counts), 2) if counts else None
