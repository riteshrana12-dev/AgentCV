"""Bounded, process-cached Kokoro runtime for interview TTS."""

from __future__ import annotations

import logging
import os
import threading
from functools import lru_cache

import onnxruntime as ort
from kokoro_onnx import Kokoro
from pipecat.services.kokoro import tts as pipecat_kokoro
from pipecat.transcriptions.language import Language

logger = logging.getLogger(__name__)
_service_factory_lock = threading.Lock()


def _thread_count() -> int:
    try:
        return max(1, min(4, int(os.getenv("KOKORO_ORT_THREADS", "2"))))
    except ValueError:
        logger.warning("Invalid KOKORO_ORT_THREADS; using 2")
        return 2


@lru_cache(maxsize=1)
def _load_onnx_session(model_path: str, thread_count: int) -> ort.InferenceSession:
    """Load one shared CPU session instead of a host-sized pool per interview."""
    options = ort.SessionOptions()
    options.intra_op_num_threads = thread_count
    options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    logger.info(
        "Loading shared Kokoro ONNX session | threads=%s | model=%s",
        thread_count,
        model_path,
    )
    return ort.InferenceSession(
        model_path,
        sess_options=options,
        providers=["CPUExecutionProvider"],
    )


def _kokoro_from_shared_session(model_path: str, voices_path: str) -> Kokoro:
    session = _load_onnx_session(model_path, _thread_count())
    return Kokoro.from_session(session, voices_path)


def create_kokoro_tts_service(voice: str | None = None):
    """Create a per-pipeline Pipecat service backed by the shared ONNX session."""
    selected_voice = voice or os.getenv("KOKORO_TTS_VOICE") or "am_michael"
    with _service_factory_lock:
        original_factory = pipecat_kokoro.Kokoro
        pipecat_kokoro.Kokoro = _kokoro_from_shared_session
        try:
            return pipecat_kokoro.KokoroTTSService(
                settings=pipecat_kokoro.KokoroTTSService.Settings(
                    voice=selected_voice,
                    language=Language.EN_US,
                    speed=1.0,
                )
            )
        finally:
            pipecat_kokoro.Kokoro = original_factory
