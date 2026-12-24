"""Compiled sequential LangGraph for interview evaluation."""

import logging
from collections.abc import Callable
from typing import Any

from langchain_core.runnables import RunnableConfig
from langgraph.graph import END, START, StateGraph

from ai_engine.agents.interview_evaluation.nodes.analyze_performance import analyze_performance_node
from ai_engine.agents.interview_evaluation.nodes.compare_adaptive_progress import compare_adaptive_progress_node
from ai_engine.agents.interview_evaluation.nodes.evaluate_questions import evaluate_questions_node
from ai_engine.agents.interview_evaluation.nodes.finalize_evaluation import finalize_evaluation_node
from ai_engine.agents.interview_evaluation.nodes.generate_recommendations import generate_recommendations_node
from ai_engine.agents.interview_evaluation.nodes.prepare_context import prepare_context_node
from ai_engine.agents.interview_evaluation.state import InterviewEvaluationState
from ai_engine.schemas.interview_evaluation_schema import InterviewSession

logger = logging.getLogger("uvicorn")
ProgressCallback = Callable[[str, str], None]

_NODES = (
    ("prepare_context", "Preparing interview context", prepare_context_node),
    ("evaluate_questions", "Evaluating your answers", evaluate_questions_node),
    ("analyze_performance", "Analyzing current performance", analyze_performance_node),
    ("compare_adaptive_progress", "Preparing report insights", compare_adaptive_progress_node),
    ("generate_recommendations", "Building improvement recommendations", generate_recommendations_node),
    ("finalize_evaluation", "Finalizing evaluation report", finalize_evaluation_node),
)


def _instrument(node_id: str, label: str, node):
    def wrapped(state: InterviewEvaluationState, config: RunnableConfig | None = None) -> dict[str, Any]:
        config = config or {}
        callback = (config.get("configurable") or {}).get("progress_callback")
        if callback:
            callback(node_id, "processing")
        logger.info("Interview evaluation node started | interview_id=%s | node=%s", state.get("interview_id"), node_id)
        try:
            result = node(state)
            if callback:
                callback(node_id, "completed")
            logger.info("Interview evaluation node completed | interview_id=%s | node=%s", state.get("interview_id"), node_id)
            return result
        except Exception:
            if callback:
                callback(node_id, "failed")
            logger.exception("Interview evaluation node failed | interview_id=%s | node=%s", state.get("interview_id"), node_id)
            raise
    return wrapped


_workflow = StateGraph(InterviewEvaluationState)
for node_id, label, node in _NODES:
    _workflow.add_node(node_id, _instrument(node_id, label, node))
for previous, following in zip([item[0] for item in _NODES], [item[0] for item in _NODES][1:]):
    _workflow.add_edge(previous, following)
_workflow.add_edge(START, _NODES[0][0])
_workflow.add_edge(_NODES[-1][0], END)
interview_evaluation_graph = _workflow.compile()


def run_interview_evaluation(
    session: InterviewSession,
    *,
    job_id: str | None = None,
    progress_callback: ProgressCallback | None = None,
) -> dict[str, Any]:
    validated_session = InterviewSession.model_validate(session)
    initial_state: InterviewEvaluationState = {
        "interview_id": validated_session.id,
        "evaluation_job_id": job_id,
        "session": validated_session,
        "original_transcript": [turn.model_dump(mode="json") for turn in validated_session.turns],
    }
    result = interview_evaluation_graph.invoke(
        initial_state,
        config={"configurable": {"progress_callback": progress_callback}},
    )
    if not result.get("final_evaluation"):
        raise RuntimeError("Interview evaluation graph ended without a validated report.")
    return result["final_evaluation"]
