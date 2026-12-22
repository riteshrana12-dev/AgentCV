"""Cross-check model-generated references against saved transcript turns."""

from ai_engine.agents.interview_evaluation.schemas.question_evaluation import QuestionEvaluationResult


def validate_question_references(result: dict, state: dict) -> None:
    parsed = QuestionEvaluationResult.model_validate(result)
    agent_turns = {turn["turnIndex"] for turn in state["interviewer_turns"]}
    user_turns = {turn["turnIndex"]: turn for turn in state["candidate_turns"]}
    seen: set[int] = set()
    for question in parsed.questionEvaluations:
        if question.turnIndex not in agent_turns:
            raise ValueError(f"Question references non-interviewer turn {question.turnIndex}.")
        if question.turnIndex in seen:
            raise ValueError(f"Duplicate question evaluation for turn {question.turnIndex}.")
        seen.add(question.turnIndex)
        answer_index = question.answerTurnIndex
        if answer_index is not None and (
            answer_index not in user_turns or answer_index <= question.turnIndex
        ):
            raise ValueError(f"Question references invalid candidate turn {answer_index}.")
        if question.evidence:
            if answer_index is None:
                raise ValueError("Evidence quote requires a candidate answer turn.")
            if " ".join(question.evidence.casefold().split()) not in " ".join(
                str(user_turns[answer_index]["text"]).casefold().split()
            ):
                raise ValueError(f"Question evidence is not a verbatim quote from turn {answer_index}.")
