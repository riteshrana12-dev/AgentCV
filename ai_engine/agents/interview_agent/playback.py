"""Stream interviewer speech and coordinate interruption with live input."""

import asyncio
import json
import logging
import re
import time
from collections.abc import AsyncIterator, Awaitable, Callable

from fastapi import WebSocket

from .schema import SessionState, pack_audio_out
from .session import LiveSession
from .speech import synthesize

logger = logging.getLogger(__name__)
EventSender = Callable[..., Awaitable[None]]
TurnRecorder = Callable[[str, str], Awaitable[None]]
AudioMessageHandler = Callable[[dict], Awaitable[bool]]


async def _sentences(tokens: AsyncIterator[str], queue: asyncio.Queue[str | BaseException | None]):
    """Buffer model tokens to sentence-sized TTS inputs."""
    pending = ""
    try:
        async for token in tokens:
            pending += token
            while True:
                match = re.search(r"[.!?](?:\s+|$)", pending)
                if not match:
                    break
                sentence = pending[: match.end()].strip()
                pending = pending[match.end() :]
                if sentence:
                    await queue.put(sentence)
        if pending.strip():
            await queue.put(pending.strip())
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        await queue.put(exc)
    finally:
        await queue.put(None)


class InterviewSpeaker:
    """Stream sentence TTS while listening for candidate speech and stop events."""

    def __init__(
        self,
        session_id: str,
        websocket: WebSocket,
        live: LiveSession,
        outgoing_lock: asyncio.Lock,
        duration_expired: asyncio.Event,
        send_event: EventSender,
        record: TurnRecorder,
        on_audio_message: AudioMessageHandler | None = None,
    ):
        self.session_id = session_id
        self.websocket = websocket
        self.live = live
        self.outgoing_lock = outgoing_lock
        self.duration_expired = duration_expired
        self.send_event = send_event
        self.record = record
        self.on_audio_message = on_audio_message
        self.awaiting_playback_complete = False
        self.playback_completed_during_speech = False
        self.pending_response_text = ""

    async def speak(self, text: str) -> str:
        async def tokens():
            yield text

        return await self.speak_stream(tokens())

    async def speak_stream(self, tokens: AsyncIterator[str]) -> str:
        if self.duration_expired.is_set():
            return "stop"

        self.playback_completed_during_speech = False
        queue: asyncio.Queue[str | BaseException | None] = asyncio.Queue()
        producer = asyncio.create_task(_sentences(tokens, queue))
        next_sentence: asyncio.Task[str | BaseException | None] | None = asyncio.create_task(queue.get())
        receive: asyncio.Task[dict] | None = asyncio.create_task(self.websocket.receive())
        tts_task: asyncio.Task[bytes] | None = None
        tts_segment: str | None = None
        response_segments: list[str] = []
        completed = False
        audio_started = False
        synthesis_started_at = time.perf_counter()

        async def cancel_pending():
            for task in (producer, next_sentence, receive, tts_task):
                if task is not None and not task.done():
                    task.cancel()
            await asyncio.gather(
                *(task for task in (producer, next_sentence, receive, tts_task) if task is not None),
                return_exceptions=True,
            )

        try:
            self.live.state = SessionState.THINKING
            await self.send_event(type="state_change", state=SessionState.THINKING)

            while not completed:
                if self.duration_expired.is_set():
                    await cancel_pending()
                    return "stop"

                waiting = {task for task in (next_sentence, receive, tts_task) if task is not None}
                if not waiting:
                    break
                done, _ = await asyncio.wait(waiting, return_when=asyncio.FIRST_COMPLETED)

                # Handle user audio first if the TTS future completed in the same
                # event-loop tick, so an interruption never releases stale audio.
                if receive is not None and receive in done:
                    message = receive.result()
                    if message["type"] == "websocket.disconnect":
                        await cancel_pending()
                        return "disconnect"
                    text_message = message.get("text")
                    if text_message is not None:
                        try:
                            control = json.loads(text_message)
                        except json.JSONDecodeError:
                            control = {}
                        if isinstance(control, dict):
                            if control.get("type") == "stop":
                                await cancel_pending()
                                return "stop"
                            if control.get("type") == "agent_playback_complete":
                                self.playback_completed_during_speech = True
                                self.awaiting_playback_complete = False
                    elif self.on_audio_message and await self.on_audio_message(message):
                        logger.info("Session %s: cancelling streamed response after barge-in", self.session_id)
                        await cancel_pending()
                        return "interrupted"
                    receive = asyncio.create_task(self.websocket.receive())

                if tts_task is not None and tts_task in done:
                    audio = tts_task.result()
                    segment = tts_segment or ""
                    tts_task = None
                    tts_segment = None
                    if audio:
                        if not audio_started:
                            self.live.state = SessionState.SPEAKING
                            await self.send_event(type="state_change", state=SessionState.SPEAKING)
                            logger.info(
                                "Session %s: first TTS segment ready in %.0f ms",
                                self.session_id,
                                (time.perf_counter() - synthesis_started_at) * 1000,
                            )
                            audio_started = True
                        self.awaiting_playback_complete = True
                        response_segments.append(segment)
                        self.pending_response_text = " ".join(response_segments)
                        await self.send_event(type="agent_text", text=segment)
                        async with self.outgoing_lock:
                            await self.websocket.send_bytes(pack_audio_out(audio))
                    if next_sentence is None:
                        next_sentence = asyncio.create_task(queue.get())

                if next_sentence is not None and next_sentence in done:
                    segment = next_sentence.result()
                    next_sentence = None
                    if segment is None:
                        completed = True
                    elif isinstance(segment, BaseException):
                        raise RuntimeError(f"LLM question stream failed: {segment}") from segment
                    elif segment.strip() == "END_INTERVIEW" and not response_segments:
                        await cancel_pending()
                        return "ended"
                    else:
                        tts_task = asyncio.create_task(synthesize(segment))
                        tts_segment = segment

            await cancel_pending()
            if not audio_started:
                # Covers empty model output and TTS failure fallback without
                # publishing a speaking state before audio is actually ready.
                return "empty"
            await self.send_event(type="agent_audio_final")
            return "completed"
        except (ValueError, RuntimeError) as exc:
            await cancel_pending()
            logger.exception("Session %s: streamed TTS failed: %s", self.session_id, exc)
            await self.send_event(
                type="error",
                detail="The interviewer could not prepare its next question. Please try again.",
            )
            return "tts_error"
        except asyncio.CancelledError:
            await cancel_pending()
            raise
        except Exception:
            await cancel_pending()
            raise

    async def confirm_playback(self):
        """Commit the generated agent turn after the browser reports playback end."""
        if self.pending_response_text:
            text = self.pending_response_text
            self.pending_response_text = ""
            await self.record("agent", text)

    async def record_interrupted_response(self):
        """Keep the generated portion that was sent before barge-in."""
        await self.confirm_playback()
