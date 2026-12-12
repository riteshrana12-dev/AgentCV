"""AI interview session carried over the internal Node-to-Python WebSocket."""

import asyncio
import json
import logging
import os
import time

from fastapi import APIRouter, WebSocket

from ai_engine.tools.github_tool import fetch_github_user_repos
from .brain import (
    generate_next_question,
    generate_opening_question,
    get_genai_client,
    get_groq_llm_client,
)
from .schema import (
    FrameType,
    InterviewPlan,
    GitHubProjectContext,
    ServerEvent,
    SessionState,
    unpack_binary_frame,
    unpack_opus_audio_frame,
)
from .session import LiveSession
from .speech import OpusPcmDecoder, get_groq_client
from .playback import InterviewSpeaker
from .runtime_config import (
    MIN_STOP_BYTES,
    MIN_TURN_BYTES,
    NO_RESPONSE_TIMEOUT_SECONDS,
    VAD_MODEL_PATH,
    process_rss_mb,
    receive_init,
)
from .transcription import InterviewTranscriber

logger = logging.getLogger(__name__)
router = APIRouter()


@router.websocket("/interview/ws/{session_id}")
async def interview_ws(websocket: WebSocket, session_id: str):
    # Node already authenticated the user and loaded the session.
    await websocket.accept()

    context = await receive_init(websocket)
    if context is None:
        logger.warning("Session %s: missing or invalid init message", session_id)
        await websocket.close(code=4400)
        return

    outgoing_lock = asyncio.Lock()

    async def send_event(**kwargs):
        async with outgoing_lock:
            await websocket.send_json(ServerEvent(**kwargs).model_dump(exclude_none=True))

    await send_event(type="state_change", state=SessionState.PREPARING)
    if context.githubUsername.strip():
        try:
            github_projects = await asyncio.wait_for(
                fetch_github_user_repos(
                    context.githubUsername,
                    max_repos=3,
                    max_readme_chars=3000,
                ),
                timeout=8.0,
            )
            context = context.model_copy(
                update={
                    "github_projects": [
                        GitHubProjectContext.model_validate(project)
                        for project in github_projects
                    ]
                }
            )
            logger.info(
                "Session %s: fetched %d public GitHub project contexts",
                session_id,
                len(github_projects),
            )
        except Exception as exc:
            logger.warning(
                "Session %s: GitHub project lookup failed; continuing without it: %s",
                session_id,
                exc,
            )

    try:
        if os.environ.get("GROQ_API_KEY"):
            llm_client = get_groq_llm_client()
        else:
            llm_client = get_genai_client()
        groq_client = get_groq_client()
    except RuntimeError as e:
        logger.error("Session %s: could not prepare interview: %s", session_id, e)
        await send_event(type="error", detail="Could not prepare the interview. Please try again.")
        await websocket.close(code=4500)
        return

    opus_decoder = OpusPcmDecoder()
    await send_event(
        type="audio_processing",
        server_denoising=opus_decoder.denoising_enabled,
    )

    rss_before_vad = process_rss_mb()
    logger.info(
        "Session %s: initializing interview VAD (process_rss_mb=%s)",
        session_id,
        rss_before_vad if rss_before_vad is not None else "unavailable",
    )
    live = LiveSession(
        session_id,
        InterviewPlan(
            role="dynamic-interview-agent",
            difficulty=context.difficulty,
            estimated_minutes=context.duration_minutes,
            questions=[],
            opening_line="",
            closing_line="",
        ),
        VAD_MODEL_PATH,
    )
    rss_after_vad = process_rss_mb()
    logger.info(
        "Session %s: interview VAD initialized (process_rss_mb=%s)",
        session_id,
        rss_after_vad if rss_after_vad is not None else "unavailable",
    )
    duration_seconds = context.duration_minutes * 60
    duration_deadline = asyncio.get_running_loop().time() + duration_seconds
    duration_expired = asyncio.Event()

    async def interview_duration_timer():
        while live.state != SessionState.ENDED:
            remaining = max(
                0,
                int(duration_deadline - asyncio.get_running_loop().time() + 0.999),
            )
            await send_event(
                type="timer",
                remaining_seconds=remaining,
                duration_seconds=duration_seconds,
            )
            if remaining == 0:
                duration_expired.set()
                live.state = SessionState.ENDED
                await send_event(type="ended", reason="duration_elapsed")
                try:
                    await websocket.close()
                except Exception:
                    pass
                return
            await asyncio.sleep(min(1, remaining))

    duration_task = asyncio.create_task(interview_duration_timer())

    async def record(role: str, text: str):
        live.add_turn(role, text)
        async with outgoing_lock:
            await websocket.send_json(
                {"type": "persist_turn", "idx": len(live.turns) - 1, "role": role, "text": text}
            )

    no_response_deadline: float | None = None

    async def back_to_listening():
        nonlocal no_response_deadline
        live.reset_for_next_turn()
        no_response_deadline = asyncio.get_running_loop().time() + NO_RESPONSE_TIMEOUT_SECONDS
        await send_event(type="state_change", state=SessionState.LISTENING)

    queued_messages: asyncio.Queue[dict] = asyncio.Queue()

    async def next_message():
        if not queued_messages.empty():
            return await queued_messages.get()
        return await websocket.receive()

    transcriber = InterviewTranscriber(session_id, live, groq_client, send_event)
    speaker = InterviewSpeaker(
        session_id,
        websocket,
        live,
        outgoing_lock,
        duration_expired,
        send_event,
        record,
    )

    async def finish_on_stop():
        live.state = SessionState.THINKING
        await transcriber.cancel_partial_request()
        pending = live.has_pending_speech()
        utterance = live.get_and_reset_utterance_audio()
        if pending and len(utterance) >= MIN_STOP_BYTES:
            try:
                text = await transcriber.transcribe(utterance)
            except RuntimeError:
                text = ""
                await send_event(type="error", detail="Could not transcribe the final audio.")
            if text:
                await record("user", text)
                await send_event(type="transcript", text=text, is_final=True)

        live.state = SessionState.ENDED
        await send_event(type="ended")

    async def advance_after_no_response() -> str:
        nonlocal no_response_deadline
        no_response_deadline = None
        live.state = SessionState.THINKING
        await send_event(type="state_change", state=SessionState.THINKING)
        logger.info(
            "Session %s: no candidate speech for %.1f seconds; generating follow-up",
            session_id,
            NO_RESPONSE_TIMEOUT_SECONDS,
        )

        started_at = time.perf_counter()
        next_question = await generate_next_question(
            context,
            live.turns,
            llm_client,
            candidate_silent=True,
        )
        logger.info(
            "Session %s: no-response follow-up generation completed in %.0f ms",
            session_id,
            (time.perf_counter() - started_at) * 1000,
        )
        if duration_expired.is_set():
            return "stop"
        if not next_question or next_question.strip() == "END_INTERVIEW":
            live.state = SessionState.ENDED
            await send_event(type="ended")
            return "ended"
        return await speaker.speak(next_question)

    async def resume_after_no_response() -> bool:
        result = await advance_after_no_response()
        if result == "stop":
            if not duration_expired.is_set():
                await finish_on_stop()
            return False
        return result not in ("disconnect", "ended")

    partial_task = asyncio.create_task(transcriber.partial_transcription_loop())
    try:
        opening_question = await generate_opening_question(context, llm_client)
        if duration_expired.is_set():
            return
        opening_result = await speaker.speak(opening_question)
        if opening_result == "stop":
            await finish_on_stop()
            return
        if opening_result == "disconnect":
            return

        while True:
            message = None
            if (
                live.state == SessionState.LISTENING
                and not live.has_pending_speech()
                and no_response_deadline is not None
            ):
                remaining = no_response_deadline - asyncio.get_running_loop().time()
                try:
                    # Keep waiting for mic packets, but also fire the no-response
                    # timeout if the browser/network sends no packets during silence.
                    message = await asyncio.wait_for(
                        next_message(), timeout=max(remaining, 0.05)
                    )
                except asyncio.TimeoutError:
                    message = None
            else:
                message = await next_message()

            if message is None:
                if (
                    live.state == SessionState.LISTENING
                    and not live.has_pending_speech()
                    and no_response_deadline is not None
                    and asyncio.get_running_loop().time() >= no_response_deadline
                ):
                    if not await resume_after_no_response():
                        break
                continue

            if message["type"] == "websocket.disconnect":
                break

            if message.get("text") is not None:
                try:
                    control = json.loads(message["text"])
                except json.JSONDecodeError:
                    continue
                if isinstance(control, dict):
                    if control.get("type") == "stop":
                        await finish_on_stop()
                        break
                    if (
                        control.get("type") == "agent_playback_complete"
                        and speaker.awaiting_playback_complete
                        and live.state == SessionState.SPEAKING
                    ):
                        speaker.awaiting_playback_complete = False
                        await back_to_listening()
                continue

            raw = message.get("bytes")
            if raw is None:
                continue
            try:
                frame_type, payload = unpack_binary_frame(raw)
            except ValueError:
                logger.warning("Session %s: invalid binary frame received from browser", session_id)
                continue

            denoising_was_enabled = opus_decoder.denoising_enabled
            if frame_type == FrameType.AUDIO_IN:
                pcm_chunks = opus_decoder.denoise_pcm(payload)
            elif frame_type == FrameType.OPUS_AUDIO_IN:
                try:
                    sequence, timestamp, opus_payload = unpack_opus_audio_frame(payload)
                    pcm_chunks = opus_decoder.decode(opus_payload, sequence, timestamp)
                except Exception:
                    logger.exception("Session %s: failed to decode a WebRTC Opus packet", session_id)
                    continue
            else:
                continue

            if denoising_was_enabled and not opus_decoder.denoising_enabled:
                await send_event(type="audio_processing", server_denoising=False)

            logger.info(
                "Session %s: received browser audio packet bytes=%d",
                session_id,
                len(payload),
            )

            turn_ended = False
            for pcm_chunk in pcm_chunks:
                if live.feed_audio(pcm_chunk):
                    turn_ended = True
                    break

            if live.has_pending_speech():
                no_response_deadline = None

            if not turn_ended:
                if (
                    live.state == SessionState.LISTENING
                    and no_response_deadline is not None
                    and asyncio.get_running_loop().time() >= no_response_deadline
                ):
                    if not await resume_after_no_response():
                        break
                continue

            await transcriber.cancel_partial_request()
            await send_event(type="state_change", state=SessionState.THINKING)
            utterance = live.get_and_reset_utterance_audio()

            if len(utterance) < MIN_TURN_BYTES:
                logger.info(
                    "Session %s: ignored short candidate turn (%d bytes; need %d)",
                    session_id,
                    len(utterance),
                    MIN_TURN_BYTES,
                )
                await send_event(type="error", detail="That answer was too short to transcribe. Please answer again.")
                retry_result = await speaker.speak("I didn't catch enough of that answer. Could you please repeat it?")
                if retry_result == "stop":
                    await finish_on_stop()
                    break
                if retry_result == "disconnect":
                    break
                continue

            try:
                user_text = await transcriber.transcribe(utterance)
            except RuntimeError:
                logger.exception("Session %s: candidate transcription request failed", session_id)
                await send_event(type="error", detail="Speech transcription failed. Please try your answer again.")
                retry_result = await speaker.speak(
                    "I had trouble transcribing that answer. Could you please repeat it?"
                )
                if retry_result == "stop":
                    await finish_on_stop()
                    break
                if retry_result == "disconnect":
                    break
                continue

            if duration_expired.is_set():
                break

            if not user_text:
                logger.info("Session %s: transcription returned no text", session_id)
                await send_event(type="error", detail="I couldn't make out that answer. Please repeat it, a little closer to the microphone if possible.")
                retry_result = await speaker.speak(
                    "I couldn't make out your answer. Could you repeat it, a little closer to the microphone?"
                )
                if retry_result == "stop":
                    await finish_on_stop()
                    break
                if retry_result == "disconnect":
                    break
                continue

            logger.info("Session %s: transcribed user speech: %s", session_id, user_text)
            await record("user", user_text)
            await send_event(type="transcript", text=user_text, is_final=True)

            llm_started_at = time.perf_counter()
            next_question = await generate_next_question(context, live.turns, llm_client)
            if duration_expired.is_set():
                break
            logger.info(
                "Session %s: next-question generation completed in %.0f ms",
                session_id,
                (time.perf_counter() - llm_started_at) * 1000,
            )
            if not next_question or next_question.strip() == "END_INTERVIEW":
                live.state = SessionState.ENDED
                await send_event(type="ended")
                break

            speech_result = await speaker.speak(next_question)
            if speech_result == "stop":
                await finish_on_stop()
                break
            if speech_result == "disconnect":
                break

    except Exception:
        if not duration_expired.is_set():
            logger.exception("Live session %s crashed", session_id)
            try:
                await send_event(type="error", detail="Internal error, ending session.")
            except Exception:
                pass
    finally:
        opus_decoder.close()
        if not duration_task.done():
            duration_task.cancel()
        if partial_task and not partial_task.done():
            partial_task.cancel()
        await transcriber.cancel_partial_request()
        if partial_task:
            await asyncio.gather(partial_task, return_exceptions=True)
        await asyncio.gather(duration_task, return_exceptions=True)
        try:
            await websocket.close()
        except Exception:
            pass
