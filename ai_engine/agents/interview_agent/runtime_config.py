"""Configuration and lightweight WebSocket parsing helpers for live interviews."""

import asyncio
import json

from fastapi import WebSocket

from pydantic import TypeAdapter

from .schema import InterviewInitMessage

INIT_TIMEOUT_SECONDS = 10
NO_RESPONSE_TIMEOUT_SECONDS = 4.0
# Allow Silero's speech-start confirmation window to recognize speech that begins
# just before the silence deadline.
NO_RESPONSE_TIMEOUT_GRACE_SECONDS = 0.35
async def receive_init(websocket: WebSocket) -> InterviewInitMessage | None:
    """Wait for Node's init message and validate its interview context."""
    try:
        message = await asyncio.wait_for(websocket.receive(), timeout=INIT_TIMEOUT_SECONDS)
        if message["type"] == "websocket.disconnect" or message.get("text") is None:
            return None
        payload = json.loads(message["text"])
        if payload.get("type") != "init":
            return None
        return TypeAdapter(InterviewInitMessage).validate_python(payload)
    except Exception:
        return None
