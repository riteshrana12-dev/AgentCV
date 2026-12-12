"""Generate and deliver one agent utterance over the interview WebSocket."""

import asyncio
import json
import logging
import time
from collections.abc import Awaitable, Callable

from fastapi import WebSocket

from .schema import SessionState, pack_audio_out
from .session import LiveSession
from .speech import synthesize

logger = logging.getLogger(__name__)
EventSender = Callable[..., Awaitable[None]]
TurnRecorder = Callable[[str, str], Awaitable[None]]


class InterviewSpeaker:
    """Synthesize agent text, handle stop controls, and deliver generated audio."""

    def __init__(
        self,
        session_id: str,
        websocket: WebSocket,
        live: LiveSession,
        outgoing_lock: asyncio.Lock,
        duration_expired: asyncio.Event,
        send_event: EventSender,
        record: TurnRecorder,
    ):
        self.session_id = session_id
        self.websocket = websocket
        self.live = live
        self.outgoing_lock = outgoing_lock
        self.duration_expired = duration_expired
        self.send_event = send_event
        self.record = record
        self.awaiting_playback_complete = False

    async def speak(self, text: str) -> str:
        if self.duration_expired.is_set():
            return "stop"
        self.live.state = SessionState.SPEAKING
        await self.send_event(type="state_change", state=SessionState.SPEAKING)

        synthesis_started_at = time.perf_counter()
        synthesis = asyncio.create_task(synthesize(text))
        try:
            while not synthesis.done():
                receive = asyncio.create_task(self.websocket.receive())
                done, _ = await asyncio.wait(
                    {synthesis, receive}, return_when=asyncio.FIRST_COMPLETED
                )

                if receive in done:
                    message = receive.result()
                    if message["type"] == "websocket.disconnect":
                        synthesis.cancel()
                        await asyncio.gather(synthesis, return_exceptions=True)
                        return "disconnect"

                    text_message = message.get("text")
                    if text_message is not None:
                        try:
                            control = json.loads(text_message)
                        except json.JSONDecodeError:
                            control = {}

                        if isinstance(control, dict) and control.get("type") == "stop":
                            synthesis.cancel()
                            await asyncio.gather(synthesis, return_exceptions=True)
                            return "stop"

                        # Audio packets received while the agent speaks are muted
                        # by the browser and must not queue behind TTS.
                        continue

                    # Drop incoming media while the agent is speaking. The browser
                    # disables its mic track during this state.
                    continue

                if synthesis in done:
                    if not receive.done():
                        receive.cancel()
                        await asyncio.gather(receive, return_exceptions=True)
                    break

            mp3 = synthesis.result()
        except (ValueError, RuntimeError) as exc:
            logger.warning(
                "TTS failed for interview line; browser fallback will speak the text: %s",
                exc,
            )
            self.awaiting_playback_complete = True
            await self.send_event(type="agent_text", text=text)
            await self.send_event(type="agent_audio_fallback", text=text)
            await self.record("agent", text)
            return "completed"

        if self.duration_expired.is_set():
            return "stop"

        if mp3:
            logger.info(
                "Session %s: speech synthesis completed in %.0f ms",
                self.session_id,
                (time.perf_counter() - synthesis_started_at) * 1000,
            )
            # Reveal text when generated audio is ready to keep them aligned.
            self.awaiting_playback_complete = True
            await self.send_event(type="agent_text", text=text)
            async with self.outgoing_lock:
                await self.websocket.send_bytes(pack_audio_out(mp3))
        else:
            logger.warning("TTS returned no audio; browser fallback will speak the interview line")
            self.awaiting_playback_complete = True
            await self.send_event(type="agent_text", text=text)
            await self.send_event(type="agent_audio_fallback", text=text)
        await self.record("agent", text)
        return "completed"
