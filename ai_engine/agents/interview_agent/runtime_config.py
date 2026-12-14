"""Configuration and lightweight WebSocket parsing helpers for live interviews."""

import asyncio
import json
import os

from fastapi import WebSocket

from .schema import InterviewContext

VAD_MODEL_PATH = os.path.join(os.path.dirname(__file__), "models", "silero_vad.onnx")
INIT_TIMEOUT_SECONDS = 10
INTERIM_TRANSCRIBE_INTERVAL_SECONDS = 1.5
NO_RESPONSE_TIMEOUT_SECONDS = 4.0
# Allow Silero's speech-start confirmation window to recognize speech that begins
# just before the silence deadline.
NO_RESPONSE_TIMEOUT_GRACE_SECONDS = 0.35
MIN_INTERIM_AUDIO_BYTES = 32_000  # 1 second of 16 kHz mono PCM16
INTERIM_AUDIO_STEP_BYTES = 32_000  # refresh after each additional second

SAMPLE_RATE = 16000
MIN_TURN_BYTES = int(SAMPLE_RATE * 2 * 0.6)  # ignore turns shorter than 0.6s
MIN_STOP_BYTES = int(SAMPLE_RATE * 2 * 0.3)  # ignore a final clip shorter than 0.3s
STT_PROMPT = "Job interview. Technical terms: Node.js, FastAPI, WebSocket, React, Redis, Postgres, Docker."


def process_rss_mb() -> float | None:
    """Read Linux resident memory without adding a runtime dependency."""
    try:
        with open("/proc/self/status", encoding="utf-8") as status_file:
            for line in status_file:
                if line.startswith("VmRSS:"):
                    return round(int(line.split()[1]) / 1024, 1)
    except (OSError, ValueError, IndexError):
        pass
    return None


async def receive_init(websocket: WebSocket) -> InterviewContext | None:
    """Wait for Node's init message and validate its interview context."""
    try:
        message = await asyncio.wait_for(websocket.receive(), timeout=INIT_TIMEOUT_SECONDS)
        if message["type"] == "websocket.disconnect" or message.get("text") is None:
            return None
        payload = json.loads(message["text"])
        if payload.get("type") != "init":
            return None
        return InterviewContext.model_validate(payload["context"])
    except Exception:
        return None
