"""FastAPI WebSocket entrypoint for the Pipecat-backed interview session."""

import asyncio
import hmac
import json
import logging
import os

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pipecat.frames.frames import InputAudioRawFrame, LLMMessagesAppendFrame
from pipecat.workers.runner import WorkerRunner
from .pipecat_pipeline import create_interview_pipeline
from .brain import get_turn_instruction
from .runtime_config import (
    NO_RESPONSE_TIMEOUT_GRACE_SECONDS,
    NO_RESPONSE_TIMEOUT_SECONDS,
    receive_init,
)
from .schema import (
    FrameType,
    ServerEvent,
    unpack_binary_frame,
    unpack_opus_audio_frame,
)
from .speech import OpusPcmDecoder

logger = logging.getLogger(__name__)
router = APIRouter()


@router.websocket("/interview/ws/{session_id}")
async def interview_ws(websocket: WebSocket, session_id: str):
    """Bridge existing Node/WebRTC messages into a per-session Pipecat worker."""
    expected_secret = os.getenv("WORKER_SECRET", "")
    supplied_secret = websocket.headers.get("x-worker-secret", "")
    if not expected_secret or not hmac.compare_digest(supplied_secret, expected_secret):
        logger.warning(
            "Interview WebSocket authorization rejected | session_id=%s",
            session_id,
        )
        await websocket.close(code=4401, reason="Unauthorized")
        return

    await websocket.accept()
    logger.info("Interview WebSocket accepted | session_id=%s", session_id)
    init_message = await receive_init(websocket)

    if init_message is None:
        logger.warning(
            "Interview WebSocket closing because init was unavailable or invalid | session_id=%s | close_code=4400",
            session_id,
        )
        await websocket.close(code=4400)
        return

    context = init_message.context
    resume_state = init_message.resume_state
    is_resuming = bool(resume_state and resume_state.is_reconnect)
    duration_seconds = (
        resume_state.remaining_seconds
        if is_resuming and resume_state is not None
        else context.duration_minutes * 60
    )

    outgoing_lock = asyncio.Lock()
    ended = asyncio.Event()
    state = {
        "turn_index": (
            max((turn.idx for turn in resume_state.turns), default=-1) + 1
            if is_resuming and resume_state is not None
            else 0
        ),
        "no_response_deadline": None,
        "barge_in_pending": False,
        "candidate_speaking": False,
        "candidate_spoke_since_playback": False,
    }

    async def send_event(**event_fields):
        event = ServerEvent(**event_fields).model_dump(exclude_none=True)
        event_type = event.get("type", "unknown")
        try:
            async with outgoing_lock:
                await websocket.send_json(event)
            if event_type in {"state_change", "interview_ready", "ended", "error"}:
                logger.info(
                    "Interview event sent | session_id=%s | type=%s | state=%s | reason=%s",
                    session_id,
                    event_type,
                    event.get("state", ""),
                    event.get("reason", ""),
                )
        except WebSocketDisconnect as error:
            logger.warning(
                "Interview event send failed: bridge WebSocket disconnected | session_id=%s | type=%s | close_code=%s",
                session_id,
                event_type,
                error.code,
            )
            raise
        except Exception as error:
            logger.warning(
                "Interview event send failed | session_id=%s | type=%s | error_type=%s",
                session_id,
                event_type,
                type(error).__name__,
            )
            raise

    async def send_audio(payload: bytes):
        try:
            async with outgoing_lock:
                await websocket.send_bytes(payload)
        except WebSocketDisconnect as error:
            logger.warning(
                "Interview audio send failed: bridge WebSocket disconnected | session_id=%s | payload_bytes=%s | close_code=%s",
                session_id,
                len(payload),
                error.code,
            )
            raise

    async def record_turn(role: str, text: str):
        text = text.strip()
        if not text:
            return
        async with outgoing_lock:
            await websocket.send_json(
                {
                    "type": "persist_turn",
                    "idx": state["turn_index"],
                    "role": role,
                    "text": text,
                }
            )
            logger.info(
                "Interview turn persistence event sent | session_id=%s | role=%s | turn_index=%s | text_length=%s",
                session_id,
                role,
                state["turn_index"],
                len(text),
            )
            state["turn_index"] += 1
    async def prepare_turn_instruction(trigger: str) -> str:
        if trigger == "candidate_answered" and state.get("barge_in_pending"):
            trigger = "barge_in"
            state["barge_in_pending"] = False
        return get_turn_instruction(trigger, context)

    def on_user_speech():
        state["candidate_speaking"] = True
        state["candidate_spoke_since_playback"] = True
        if state["no_response_deadline"] is not None:
            logger.info("Session %s: candidate speech detected; cancelling silence follow-up", session_id)
        state["no_response_deadline"] = None

    def on_user_speech_stopped():
        state["candidate_speaking"] = False

    def on_interviewer_response_started():
        # Candidate speech from the previous answer must not suppress the silence
        # timer for the new question. Only speech after this response begins is
        # still pending for the question currently being delivered.
        state["candidate_spoke_since_playback"] = False
        state["no_response_deadline"] = None

    def on_barge_in():
        state["barge_in_pending"] = True

    await send_event(type="state_change", state="preparing")

    try:
        from pipecat.services.groq.tts import GroqTTSService

        groq_api_key = os.environ.get("GROQ_API_KEY")
        if not groq_api_key:
            raise RuntimeError("GROQ_API_KEY is required for interview TTS.")
        tts_service = GroqTTSService(
            api_key=groq_api_key,
            output_format="wav",
            settings=GroqTTSService.Settings(
                model=os.environ.get(
                    "GROQ_TTS_MODEL", "canopylabs/orpheus-v1-english"
                ),
                voice=os.environ.get("GROQ_TTS_VOICE", "troy"),
            ),
        )
        worker, output_observer, user_aggregator = create_interview_pipeline(
            context,
            send_event=send_event,
            send_audio=send_audio,
            record_turn=record_turn,
            on_user_speech=on_user_speech,
            on_user_speech_stopped=on_user_speech_stopped,
            on_interviewer_response_started=on_interviewer_response_started,
            on_barge_in=on_barge_in,
            tts_service=tts_service,
            prepare_turn_instruction=prepare_turn_instruction,
            resume_turns=(
                resume_state.turns
                if is_resuming and resume_state is not None
                else []
            ),
        )
    except Exception as exc:
        logger.exception("Session %s: could not initialize Pipecat interview pipeline", session_id)
        await send_event(
            type="error",
            detail="The interviewer could not start. Please try again in a moment.",
        )
        await websocket.close(code=4500)
        return

    pipeline_started = asyncio.Event()

    @worker.event_handler("on_pipeline_started")
    async def on_pipeline_started(_worker, _frame):
        pipeline_started.set()
        logger.info(
            "Pipecat interview pipeline ready | session_id=%s | mode=%s | reconnect=%s | resume_turns=%s",
            session_id,
            context.mode,
            is_resuming,
            len(resume_state.turns) if is_resuming and resume_state else 0,
        )

    @worker.event_handler("on_pipeline_error")
    async def on_pipeline_error(_worker, frame):
        processor_name = type(frame.processor).__name__ if frame.processor else "unknown"
        if "TTS" in processor_name:
            # The response observer sends a user-facing audio error and lets the
            # interview turn finish cleanly when Groq cannot synthesize.
            logger.warning(
                "Session %s: TTS processor error (%s): %s",
                session_id,
                processor_name,
                frame.error,
            )
            return
        logger.error("Session %s: Pipecat processor error: %s", session_id, frame.error)
        await send_event(
            type="error",
            detail="The interview service hit a temporary issue. Please end this session and try again.",
        )

    runner = WorkerRunner(handle_sigint=False)
    await runner.add_workers(worker)
    runner_task = asyncio.create_task(runner.run(), name=f"pipecat-interview-{session_id}")
    decoder = None
    duration_seconds = (
        resume_state.remaining_seconds
        if is_resuming and resume_state is not None
        else context.duration_minutes * 60
    )
    deadline = None
    interview_started = False
    last_timer_value = -1
    last_audio_processing_state = False

    try:
        logger.info(
            "Pipecat worker startup waiting | session_id=%s | startup_timeout_seconds=30",
            session_id,
        )
        await asyncio.wait_for(pipeline_started.wait(), timeout=30.0)
        decoder = OpusPcmDecoder()
        last_audio_processing_state = decoder.denoising_enabled
        await send_event(
            type="audio_processing",
            server_denoising=decoder.denoising_enabled,
        )
        await send_event(type="interview_ready")
        opening_instruction = await prepare_turn_instruction(
            "resume_interview" if is_resuming else "opening"
        )
        logger.info(
            "Preparing opening response before candidate start | session_id=%s | reconnect=%s",
            session_id,
            is_resuming,
        )
        await user_aggregator.queue_frame(
            LLMMessagesAppendFrame(
                [{"role": "user", "content": opening_instruction}],
                run_llm=True,
            )
        )

        while not ended.is_set():
            loop = asyncio.get_running_loop()
            remaining = (
                max(0, int(deadline - loop.time() + 0.999))
                if deadline is not None
                else None
            )
            if remaining == 0 and interview_started:
                await send_event(type="ended", reason="duration_elapsed")
                ended.set()
                break

            # Check on every loop pass, not only on receive timeout. The browser
            # continuously sends silent mic packets for VAD/barge-in, so receive()
            # normally stays active even when the candidate is not speaking.
            no_response_deadline = state["no_response_deadline"]
            if (
                interview_started
                and no_response_deadline is not None
                and loop.time() >= no_response_deadline + NO_RESPONSE_TIMEOUT_GRACE_SECONDS
            ):
                state["no_response_deadline"] = None
                logger.info(
                    "Session %s: candidate silent for %.1f seconds; queueing next question",
                    session_id,
                    NO_RESPONSE_TIMEOUT_SECONDS,
                )
                await send_event(type="state_change", state="thinking")
                silence_instruction = await prepare_turn_instruction("silence_timeout")
                await user_aggregator.queue_frame(
                    LLMMessagesAppendFrame(
                        [{"role": "user", "content": silence_instruction}],
                        run_llm=True,
                    )
                )
                continue

            if remaining is not None and remaining != last_timer_value:
                await send_event(
                    type="timer",
                    remaining_seconds=remaining,
                    duration_seconds=duration_seconds,
                )
                last_timer_value = remaining

            timeout = min(1.0, remaining) if remaining is not None else 1.0
            try:
                message = await asyncio.wait_for(websocket.receive(), timeout=timeout)
            except asyncio.TimeoutError:
                continue

            if message["type"] == "websocket.disconnect":
                logger.warning(
                    "Interview bridge disconnected | session_id=%s | close_code=%s | interview_started=%s | remaining_seconds=%s",
                    session_id,
                    message.get("code", "unknown"),
                    interview_started,
                    remaining,
                )
                ended.set()
                break

            if message.get("text") is not None:
                try:
                    control = json.loads(message["text"])
                except json.JSONDecodeError:
                    continue
                if not isinstance(control, dict):
                    logger.warning(
                        "Interview control frame ignored: expected object | session_id=%s",
                        session_id,
                    )
                    continue

                if control.get("type") == "stop":
                    logger.info(
                        "Interview stop command received | session_id=%s | interview_started=%s",
                        session_id,
                        interview_started,
                    )
                    await send_event(type="ended", reason="user_stopped")
                    ended.set()
                    break
                if control.get("type") == "start_interview" and not interview_started:
                    interview_started = True
                    deadline = loop.time() + duration_seconds
                    logger.info(
                        "Interview start command received | session_id=%s | duration_seconds=%s | reconnect=%s",
                        session_id,
                        duration_seconds,
                        is_resuming,
                    )
                    await send_event(type="state_change", state="thinking")
                    output_observer.release_output()
                    logger.info(
                        "Opening response released after candidate start | session_id=%s",
                        session_id,
                    )
                    continue
                if control.get("type") == "agent_playback_complete":
                    await send_event(type="state_change", state="listening")
                    if state["candidate_speaking"]:
                        state["no_response_deadline"] = None
                        logger.info(
                            "Session %s: playback completed while candidate speech is active; silence timer deferred",
                            session_id,
                        )
                    elif state["candidate_spoke_since_playback"]:
                        # STT can still be processing speech captured during playback.
                        state["no_response_deadline"] = None
                        logger.info(
                            "Session %s: playback completed with candidate speech pending; silence timer deferred",
                            session_id,
                        )
                    else:
                        state["no_response_deadline"] = (
                            asyncio.get_running_loop().time() + NO_RESPONSE_TIMEOUT_SECONDS
                        )
                        logger.info(
                            "Session %s: agent playback completed; armed %.1f-second silence timer",
                            session_id,
                            NO_RESPONSE_TIMEOUT_SECONDS,
                        )
                    state["candidate_spoke_since_playback"] = False
                continue

            raw = message.get("bytes")
            if raw is None or decoder is None:
                continue
            if not interview_started:
                continue
            try:
                frame_type, payload = unpack_binary_frame(raw)
            except ValueError:
                logger.warning("Session %s: ignored invalid incoming binary frame", session_id)
                continue

            if frame_type == FrameType.OPUS_AUDIO_IN:
                try:
                    sequence, timestamp, opus_payload = unpack_opus_audio_frame(payload)
                    pcm_chunks = decoder.decode(opus_payload, sequence, timestamp)
                except Exception:
                    logger.exception("Session %s: Opus packet decode failed", session_id)
                    continue
            elif frame_type == FrameType.AUDIO_IN:
                # Legacy AUDIO_IN payloads are already 16 kHz mono PCM. RNNoise
                # requires 48 kHz, so leave this fallback on browser processing.
                pcm_chunks = [payload] if payload else []
            else:
                continue

            if last_audio_processing_state and not decoder.denoising_enabled:
                await send_event(type="audio_processing", server_denoising=False)
                last_audio_processing_state = False

            for pcm in pcm_chunks:
                if pcm:
                    await worker.queue_frame(
                        InputAudioRawFrame(audio=pcm, sample_rate=16000, num_channels=1)
                    )

    except asyncio.TimeoutError:
        logger.error("Session %s: Pipecat pipeline did not start before timeout", session_id)
        await send_event(
            type="error",
            detail="The interview service took too long to start. Please try again.",
        )
    except WebSocketDisconnect as error:
        logger.warning(
            "Interview pipeline stopped after WebSocket disconnect | session_id=%s | close_code=%s | interview_started=%s",
            session_id,
            error.code,
            interview_started,
        )
    except Exception:
        logger.exception("Session %s: Pipecat interview session failed", session_id)
        try:
            await send_event(
                type="error",
                detail="The interview connection ended unexpectedly. Please try again.",
            )
        except Exception:
            pass
    finally:
        logger.info(
            "Pipecat interview cleanup started | session_id=%s | ended=%s | interview_started=%s | pipeline_finished=%s",
            session_id,
            ended.is_set(),
            interview_started,
            worker.has_finished(),
        )
        ended.set()
        if decoder is not None:
            decoder.close()
        if not worker.has_finished():
            try:
                await worker.cancel(reason="interview session ended")
            except Exception:
                logger.debug("Session %s: worker cancellation cleanup failed", session_id, exc_info=True)
        if not runner_task.done():
            try:
                await asyncio.wait_for(runner_task, timeout=10.0)
            except asyncio.TimeoutError:
                runner_task.cancel()
                await asyncio.gather(runner_task, return_exceptions=True)
            except Exception:
                logger.debug("Session %s: worker runner ended with an error", session_id, exc_info=True)
        try:
            await websocket.close()
        except Exception:
            pass
