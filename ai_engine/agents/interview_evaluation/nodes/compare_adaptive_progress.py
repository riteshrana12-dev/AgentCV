"""Compare current evidence with historical evidence for adaptive interviews."""

import json
import logging

from ai_engine.agents.interview_evaluation.prompts.adaptive_progress import ADAPTIVE_PROGRESS_PROMPT
from ai_engine.agents.interview_evaluation.schemas.adaptive_progress import (
    AdaptiveProgressAnalysis,
    AdaptiveProgressItem,
    AdaptiveProgressProposal,
)
from ai_engine.services.llm_service import generate_json

logger = logging.getLogger("uvicorn")


def _normalized(value: str) -> str:
    return " ".join(value.casefold().split())


def _attach_validated_evidence(proposal: AdaptiveProgressProposal, state: dict) -> AdaptiveProgressAnalysis:
    context = state["interview_configuration"]
    history = context["adaptiveContext"].get("interviews", [])
    history_records: dict[str, list[dict]] = {}
    for interview in history:
        if not isinstance(interview, dict):
            continue
        for item in interview.get("competencies", []):
            if not isinstance(item, dict) or not isinstance(item.get("competency"), str):
                continue
            history_records.setdefault(_normalized(item["competency"]), []).append(
                {"interview": interview, "competency": item}
            )

    current_records = {
        _normalized(item["competency"]): item
        for item in state["performance_analysis"].get("competencyEvaluations", [])
        if isinstance(item, dict) and isinstance(item.get("competency"), str)
    }
    candidate_turn_ids = {turn["turnIndex"] for turn in state["candidate_turns"]}
    comparisons = []
    limitations = list(proposal.limitations)
    for item in proposal.proposals:
        status = item.status
        rationale = item.rationale
        current = current_records.get(_normalized(item.competency))
        historical = []
        for label in item.historicalCompetencies:
            matched = history_records.get(_normalized(label))
            if not matched:
                limitations.append(f"A historical competency reference for {item.competency} could not be verified and was ignored.")
                continue
            historical.extend(matched)

        if status == "unassessed":
            current = None
        elif current is None or current.get("score") is None:
            status = "unassessed"
            current = None
            rationale = "The current interview did not produce a validated score for this competency."
        elif status in {"improved", "persistent_gap"} and not historical:
            status = "unassessed"
            current = None
            rationale = "There was no verified historical competency evidence for a reliable comparison."
        elif status == "new_gap" and historical:
            status = "unassessed"
            current = None
            rationale = "The supplied history contains related competency evidence, so this gap cannot be classified as new reliably."

        history_scores = [
            record["competency"].get("score")
            for record in historical
            if isinstance(record["competency"].get("score"), (int, float))
        ]
        previous_score = round(sum(history_scores) / len(history_scores), 2) if history_scores else None
        current_score = current.get("score") if current else None
        evidence_turns = current.get("evidenceTurns", []) if current else []
        evidence_turns = [index for index in evidence_turns if index in candidate_turn_ids]
        if current and current_score is not None and not evidence_turns:
            status = "unassessed"
            current_score = None
            evidence_turns = []
            rationale = "The current competency score could not be linked to a saved candidate answer."
        previous_evidence = []
        for record in historical:
            old_competency = record["competency"]
            old_interview = record["interview"]
            summary = old_competency.get("summary")
            if isinstance(summary, str) and summary.strip():
                previous_evidence.append(f"{old_interview.get('position', 'Past interview')}: {summary.strip()}")

        comparisons.append(
            AdaptiveProgressItem(
                competency=item.competency,
                status=status,
                previousScore=previous_score,
                currentScore=current_score,
                previousEvidence=previous_evidence,
                currentEvidenceTurns=evidence_turns,
                rationale=rationale,
            )
        )
    return AdaptiveProgressAnalysis(
        summary=proposal.summary,
        comparisons=comparisons,
        limitations=list(dict.fromkeys(limitations)),
    )


def compare_adaptive_progress_node(state: dict) -> dict:
    context = state["interview_configuration"]
    if context["mode"] != "adaptive":
        return {"adaptive_progress": None}

    prompt = ADAPTIVE_PROGRESS_PROMPT.format(
        learning_track=context["learningTrack"] or "Personalized learning",
        adaptive_context=json.dumps(
            context["adaptiveContext"], ensure_ascii=False, separators=(",", ":")
        )[:24000],
        performance_analysis=json.dumps(
            state["performance_analysis"], ensure_ascii=False, separators=(",", ":")
        ),
        question_evaluations=json.dumps(
            state["question_evaluations"], ensure_ascii=False, separators=(",", ":")
        ),
    )
    generated = generate_json(
        prompt=prompt,
        schema=AdaptiveProgressProposal,
        temperature=0.1,
        operation="adaptive_interview_progress_comparison",
    )
    proposal = AdaptiveProgressProposal.model_validate(generated)
    result = _attach_validated_evidence(proposal, state)
    logger.info(
        "Adaptive interview progress compared | interview_id=%s | comparisons=%s",
        state["interview_id"],
        len(result.comparisons),
    )
    return {"adaptive_progress": result.model_dump(mode="json")}
