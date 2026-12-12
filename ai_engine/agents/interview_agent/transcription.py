"""Speech-to-text operations for candidate turns and live transcript updates."""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable

from .schema import SessionState
from .session import LiveSession
from .speech import pcm16_to_wav, transcribe_audio
from .runtime_config import (
    INTERIM_AUDIO_STEP_BYTES,
    INTERIM_TRANSCRIBE_INTERVAL_SECONDS,
    MIN_INTERIM_AUDIO_BYTES,
    STT_PROMPT,
)

logger = logging.getLogger(__name__)
EventSender = Callable[..., Awaitable[None]]


class InterviewTranscriber:
    """Own final transcription and periodic partial transcript requests."""

    def __init__(self, session_id: str, live: LiveSession, groq_client, send_event: EventSender):
        self.session_id = session_id
        self.live = live
        self.groq_client = groq_client
        self.send_event = send_event
        self.partial_request: asyncio.Task[str] | None = None

    async def transcribe(self, pcm: bytes) -> str:
        started_at = time.perf_counter()
        text = await transcribe_audio(
            pcm16_to_wav(pcm), self.groq_client, language="en", prompt=STT_PROMPT
        )
        logger.info(
            "Session %s: speech transcription completed in %.0f ms",
            self.session_id,
            (time.perf_counter() - started_at) * 1000,
        )
        return text

    async def partial_transcription_loop(self):
        last_snapshot_bytes = 0
        while True:
            await asyncio.sleep(INTERIM_TRANSCRIBE_INTERVAL_SECONDS)
            if self.live.state != SessionState.LISTENING or not self.live.has_pending_speech():
                last_snapshot_bytes = 0
                continue

            snapshot = self.live.get_utterance_snapshot()
            if len(snapshot) < MIN_INTERIM_AUDIO_BYTES:
                continue
            if len(snapshot) - last_snapshot_bytes < INTERIM_AUDIO_STEP_BYTES:
                continue

            last_snapshot_bytes = len(snapshot)
            request = asyncio.create_task(self.transcribe(snapshot))
            self.partial_request = request
            try:
                text = await request
            except asyncio.CancelledError:
                if asyncio.current_task() and asyncio.current_task().cancelling():
                    raise
                continue
            except Exception:
                logger.exception("Session %s: interim transcription failed", self.session_id)
                continue
            finally:
                if self.partial_request is request:
                    self.partial_request = None

            if text and self.live.state == SessionState.LISTENING and self.live.has_pending_speech():
                await self.send_event(type="transcript", text=text, is_final=False)

    async def cancel_partial_request(self):
        if self.partial_request and not self.partial_request.done():
            self.partial_request.cancel()
            await asyncio.gather(self.partial_request, return_exceptions=True)
