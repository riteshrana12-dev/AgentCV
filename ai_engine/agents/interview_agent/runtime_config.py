"""Configuration and lightweight WebSocket parsing helpers for live interviews."""

import asyncio
import json
import logging

from fastapi import WebSocket
from pydantic import TypeAdapter, ValidationError

from .schema import InterviewInitMessage

logger = logging.getLogger(__name__)

INIT_TIMEOUT_SECONDS = 10
NO_RESPONSE_TIMEOUT_SECONDS = 4.0
# Allow Silero's speech-start confirmation window to recognize speech that begins
# just before the silence deadline.
NO_RESPONSE_TIMEOUT_GRACE_SECONDS = 0.35
async def receive_init(websocket: WebSocket) -> InterviewInitMessage | None:
    """Wait for Node's init message and validate its interview context."""
    session_id = websocket.path_params.get("session_id", "unknown")
    try:
        message = await asyncio.wait_for(websocket.receive(), timeout=INIT_TIMEOUT_SECONDS)
        if message["type"] == "websocket.disconnect":
            logger.warning(
                "Interview init not received: WebSocket disconnected first | session_id=%s | close_code=%s",
                session_id,
                message.get("code", "unknown"),
            )
            return None
        if message.get("text") is None:
            binary_data = message.get("bytes")
            logger.warning(
                "Interview init not received: first frame was not text | session_id=%s | frame_type=%s | bytes=%s",
                session_id,
                message.get("type", "unknown"),
                len(binary_data) if binary_data else 0,
            )
            return None
        try:
            payload = json.loads(message["text"])
        except json.JSONDecodeError as error:
            logger.warning(
                "Interview init rejected: first text frame was invalid JSON | session_id=%s | error=%s | position=%s",
                session_id,
                error.msg,
                error.pos,
            )
            return None
        if not isinstance(payload, dict):
            logger.warning(
                "Interview init rejected: expected a JSON object | session_id=%s | payload_type=%s",
                session_id,
                type(payload).__name__,
            )
            return None
        if payload.get("type") != "init":
            logger.warning(
                "Interview init rejected: unexpected first message type | session_id=%s | received_type=%s",
                session_id,
                payload.get("type", "missing"),
            )
            return None
        try:
            init_message = TypeAdapter(InterviewInitMessage).validate_python(payload)
        except ValidationError as error:
            fields = [
                {
                    "path": ".".join(str(part) for part in issue["loc"]),
                    "type": issue["type"],
                }
                for issue in error.errors(
                    include_url=False,
                    include_context=False,
                    include_input=False,
                )
            ]
            logger.warning(
                "Interview init rejected: schema validation failed | session_id=%s | fields=%s",
                session_id,
                fields,
            )
            return None
        context = init_message.context
        logger.info(
            "Interview init accepted | session_id=%s | mode=%s | duration_minutes=%s | reconnect=%s | resume_turns=%s",
            session_id,
            context.mode,
            context.duration_minutes,
            bool(init_message.resume_state and init_message.resume_state.is_reconnect),
            len(init_message.resume_state.turns) if init_message.resume_state else 0,
        )
        return init_message
    except asyncio.TimeoutError:
        logger.warning(
            "Interview init timed out | session_id=%s | timeout_seconds=%s",
            session_id,
            INIT_TIMEOUT_SECONDS,
        )
        return None
    except Exception as error:
        logger.exception(
            "Interview init receive failed | session_id=%s | error_type=%s",
            session_id,
            type(error).__name__,
        )
        return None
