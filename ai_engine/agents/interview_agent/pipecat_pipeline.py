"""Pipecat pipeline adapters for the existing Node/WebRTC interview bridge.

The Node service remains the WebRTC peer and sends decoded/framed browser media
through its private WebSocket to this process. This module feeds those PCM frames
into Pipecat and serializes Pipecat events/audio back onto the existing protocol.
"""

from __future__ import annotations

import asyncio
import logging
import os
import struct
from collections.abc import Awaitable, Callable

from pipecat.frames.frames import (
    InterruptionFrame,
    LLMTextFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMContextUserTurnFrame,
    OutputAudioRawFrame,
    TTSAudioRawFrame,
    TTSTextFrame,
    TTSStoppedFrame,
    TranscriptionFrame,
    UserStartedSpeakingFrame,
    UserStoppedSpeakingFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.processors.aggregators.llm_context import (
    LLMContext,
)
from pipecat.processors.aggregators.llm_response_universal import (
    LLMContextAggregatorPair,
    LLMUserAggregatorParams,
)
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.services.groq.stt import GroqSTTService
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.turns.user_start import VADUserTurnStartStrategy
from pipecat.turns.user_stop import SpeechTimeoutUserTurnStopStrategy
from pipecat.turns.user_turn_strategies import UserTurnStrategies

from .brain import MODEL_NAME, _build_interview_prompt
from .fallback_llm import GeminiWithOpenRouterFallback
from .schema import InterviewContext, InterviewResumeTurn, pack_audio_out

logger = logging.getLogger(__name__)

EventSender = Callable[..., Awaitable[None]]
TurnRecorder = Callable[[str, str], Awaitable[None]]
TurnInstructionProvider = Callable[[str], Awaitable[str]]

WHISPER_NO_SPEECH_THRESHOLD = 0.6


def _transcription_is_likely_silence(frame: TranscriptionFrame) -> bool:
    """Reject Whisper text that its own segment metrics identify as silence."""
    result = frame.result
    if isinstance(result, dict):
        segments = result.get("segments")
    else:
        segments = getattr(result, "segments", None)

    if not isinstance(segments, (list, tuple)) or not segments:
        return False

    no_speech_probabilities: list[float] = []
    for segment in segments:
        if isinstance(segment, dict):
            value = segment.get("no_speech_prob")
        else:
            value = getattr(segment, "no_speech_prob", None)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            no_speech_probabilities.append(float(value))

    # Keep normal transcription behavior if the provider omits confidence data.
    return bool(no_speech_probabilities) and all(
        probability >= WHISPER_NO_SPEECH_THRESHOLD
        for probability in no_speech_probabilities
    )


def _pcm_wav(audio: bytes, sample_rate: int, channels: int) -> bytes:
    """Wrap a Pipecat PCM frame in WAV so the existing browser can decode it."""
    channels = max(1, channels)
    bits_per_sample = 16
    byte_rate = sample_rate * channels * bits_per_sample // 8
    block_align = channels * bits_per_sample // 8
    header = b"RIFF" + struct.pack("<I", 36 + len(audio)) + b"WAVE"
    header += b"fmt " + struct.pack(
        "<IHHIIHH", 16, 1, channels, sample_rate, byte_rate, block_align, bits_per_sample
    )
    header += b"data" + struct.pack("<I", len(audio))
    return header + audio


class InterviewLLMTextObserver(FrameProcessor):
    """Keep generated words available when TTS fails or is rate limited."""

    def __init__(self, response_text: list[str]):
        super().__init__()
        self._response_text = response_text

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, LLMFullResponseStartFrame):
            self._response_text.clear()
        elif isinstance(frame, LLMTextFrame) and frame.text:
            self._response_text.append(frame.text)
        elif isinstance(frame, InterruptionFrame):
            self._response_text.clear()
        await self.push_frame(frame, direction)


class InterviewFrameObserver(FrameProcessor):
    """Forward audio/events while adapting Pipecat turn frames to the app protocol."""

    def __init__(
        self,
        *,
        send_event: EventSender,
        send_audio: Callable[[bytes], Awaitable[None]],
        record_turn: TurnRecorder,
        on_user_speech: Callable[[], None],
        on_user_speech_stopped: Callable[[], None],
        on_interviewer_response_started: Callable[[], None],
        on_barge_in: Callable[[], None],
        llm_response_text: list[str],
        hold_output_until_release: bool = False,
    ):
        super().__init__()
        self._send_event = send_event
        self._send_audio = send_audio
        self._record_turn = record_turn
        self._on_user_speech = on_user_speech
        self._on_user_speech_stopped = on_user_speech_stopped
        self._on_interviewer_response_started = on_interviewer_response_started
        self._on_barge_in = on_barge_in
        self._llm_response_text = llm_response_text
        self._assistant_parts: list[str] = []
        # TTS can emit text and audio in either order. Hold both until
        # TTSStoppedFrame so the
        # browser receives the transcript before the audio it describes.
        self._pending_text: dict[str, list[str]] = {}
        self._pending_audio: dict[str, list[tuple[bytes, int, int]]] = {}
        self._audio_final_sent = False
        self._audio_started = False
        self._interrupted = False
        self._response_had_output = False
        self._output_released = asyncio.Event()
        if not hold_output_until_release:
            self._output_released.set()

    def release_output(self) -> None:
        """Allow a response prepared before Start to reach the browser."""
        self._output_released.set()

    @staticmethod
    def _context_id(frame) -> str:
        return str(getattr(frame, "context_id", None) or "__default__")

    async def _flush_tts_context(self, context_id: str) -> None:
        if not self._output_released.is_set():
            return
        text = "".join(self._pending_text.pop(context_id, [])).strip()
        audio_frames = self._pending_audio.pop(context_id, [])

        if self._interrupted:
            return
        logger.debug(
            "Flushing TTS context %s: text_chars=%d audio_frames=%d audio_bytes=%d",
            context_id,
            len(text),
            len(audio_frames),
            sum(len(audio) for audio, _, _ in audio_frames),
        )
        if text:
            self._assistant_parts.append(text)

        if text and not self._audio_started:
            self._audio_started = True
            await self._send_event(type="state_change", state="speaking")

        if text and audio_frames:
            # The frontend gates audio on agent_text. Always deliver the matching
            # text first, then the complete ordered audio context.
            self._response_had_output = True
            await self._send_event(type="agent_text", text=text)
        elif text:
            # Do not switch to a different voice in the browser if Edge fails.
            self._response_had_output = True
            logger.error("Groq TTS context %s had text but no audio", context_id)
            await self._send_event(
                type="error",
                detail="The interviewer could not generate audio for that question. Please try again.",
            )
        elif audio_frames:
            # Do not play unlabelled speech: it would make the transcript and voice
            # diverge. This also makes a missing Pipecat text frame visible in logs.
            logger.warning("TTS context %s had audio but no spoken-text frame; dropping it", context_id)
            return

        for audio, sample_rate, channels in audio_frames:
            await self._send_audio(pack_audio_out(_pcm_wav(audio, sample_rate, channels)))

    async def _flush_pending_contexts(self) -> None:
        context_ids = list(dict.fromkeys([*self._pending_text, *self._pending_audio]))
        for context_id in context_ids:
            await self._flush_tts_context(context_id)

    async def _commit_assistant_turn(self) -> None:
        text = " ".join(part.strip() for part in self._assistant_parts if part.strip()).strip()
        self._assistant_parts.clear()
        if text:
            await self._record_turn("agent", text)

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)

        if isinstance(frame, InterruptionFrame):
            # Pipecat's user turn controller emits this on VAD speech start. It
            # cancels in-flight LLM/TTS work upstream; this event clears browser audio.
            logger.info(
                "Pipecat confirmed candidate interruption (tts_active=%s, pending_contexts=%d)",
                self._audio_started,
                len(set(self._pending_text) | set(self._pending_audio)),
            )
            await self._send_event(type="barge_in")
            await self._send_event(type="state_change", state="listening")
            self._on_user_speech()
            self._on_barge_in()
            self._interrupted = True
            # A context interrupted before its stop frame was not fully synthesized;
            # discard its unplayed text/audio instead of persisting or exposing it.
            self._pending_text.clear()
            self._pending_audio.clear()
            self._audio_started = False
            await self._commit_assistant_turn()

        elif isinstance(frame, LLMFullResponseStartFrame):
            logger.info("Pipecat started an interviewer response")
            self._on_interviewer_response_started()
            self._interrupted = False
            self._audio_final_sent = False
            self._audio_started = False
            self._response_had_output = False

        elif isinstance(frame, UserStartedSpeakingFrame):
            logger.info(
                "Pipecat VAD detected candidate speech start (tts_active=%s)",
                self._audio_started,
            )
            self._on_user_speech()
            await self._send_event(type="state_change", state="listening")

        elif isinstance(frame, UserStoppedSpeakingFrame):
            self._on_user_speech_stopped()

        elif isinstance(frame, TTSTextFrame):
            text = frame.text
            if text.strip() and getattr(frame, "will_be_spoken", True):
                context_id = self._context_id(frame)
                self._pending_text.setdefault(context_id, []).append(text)

        elif isinstance(frame, (TTSAudioRawFrame, OutputAudioRawFrame)):
            audio = getattr(frame, "audio", b"")
            if audio:
                sample_rate = int(getattr(frame, "sample_rate", 24000) or 24000)
                channels = int(getattr(frame, "num_channels", 1) or 1)
                context_id = self._context_id(frame)
                self._pending_audio.setdefault(context_id, []).append((audio, sample_rate, channels))

        elif isinstance(frame, TTSStoppedFrame):
            await self._flush_tts_context(self._context_id(frame))

        elif isinstance(frame, LLMFullResponseEndFrame):
            # TTSService queues this frame behind all of the turn's audio contexts.
            # It is the whole LLM/TTS response boundary; TTSStoppedFrame is only a
            # sentence/context boundary and must not end browser playback.
            await self._output_released.wait()
            await self._flush_pending_contexts()
            if not self._interrupted and not self._response_had_output:
                fallback_text = "".join(self._llm_response_text).strip()
                if fallback_text:
                    logger.warning(
                        "No Groq TTS output for interviewer response (%d chars)",
                        len(fallback_text),
                    )
                    self._assistant_parts.append(fallback_text)
                    self._response_had_output = True
                    await self._send_event(
                        type="error",
                        detail="The interviewer could not generate audio for that question. Please try again.",
                    )
                else:
                    logger.error("Pipecat completed an interviewer response without speakable output")
                    await self._send_event(
                        type="error",
                        detail="The interviewer could not prepare its next question. Please try again.",
                    )
            elif not self._interrupted:
                # Groq is the only speech voice. Report an incomplete spoken
                # response instead of switching to browser speech for its tail.
                llm_text = "".join(self._llm_response_text).strip()
                spoken_text = " ".join(part.strip() for part in self._assistant_parts).strip()
                if llm_text and spoken_text:
                    spoken_end = llm_text.lower().find(spoken_text.lower())
                    if spoken_end >= 0:
                        remaining_text = llm_text[spoken_end + len(spoken_text):].strip()
                        if remaining_text:
                            logger.warning(
                                "Groq TTS produced a partial response; %d characters remain unspoken",
                                len(remaining_text),
                            )
                            await self._send_event(
                                type="error",
                                detail="The interviewer audio stopped before the question finished. Please try again.",
                            )
            await self._commit_assistant_turn()
            if not self._interrupted and self._response_had_output and not self._audio_final_sent:
                logger.info("Pipecat completed an interviewer response with playable output")
                self._audio_final_sent = True
                await self._send_event(type="agent_audio_final")

        await self.push_frame(frame, direction)


class InterviewTranscriptObserver(FrameProcessor):
    """Send Whisper results as live fragments; turns are finalized downstream."""

    def __init__(self, *, send_event: EventSender):
        super().__init__()
        self._send_event = send_event

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, TranscriptionFrame):
            text = frame.text.strip()
            if _transcription_is_likely_silence(frame):
                logger.info(
                    "Dropped likely-silence Whisper transcription (chars=%d)",
                    len(text),
                )
                return
            if text:
                # A Whisper result is only a fragment. Keep it live in the UI;
                # the aggregator decides when the complete answer has ended.
                await self._send_event(type="transcript", text=text, is_final=False)
        await self.push_frame(frame, direction)


class InterviewUserTurnObserver(FrameProcessor):
    """Publish and persist one complete candidate answer per Pipecat turn."""

    def __init__(
        self,
        *,
        send_event: EventSender,
        record_turn: TurnRecorder,
        llm_context: LLMContext,
        prepare_turn_instruction: TurnInstructionProvider,
    ):
        super().__init__()
        self._send_event = send_event
        self._record_turn = record_turn
        self._llm_context = llm_context
        self._prepare_turn_instruction = prepare_turn_instruction

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, LLMContextUserTurnFrame):
            text = frame.text.strip()
            if text:
                # This frame is broadcast when Pipecat closes the user turn,
                # after the configured four-second speech-silence window and
                # before the next LLM response starts.
                await self._send_event(type="state_change", state="thinking")
                await self._send_event(type="transcript", text=text, is_final=True)
                await self._record_turn("user", text)
                instruction = await self._prepare_turn_instruction("candidate_answered")
                # The user-turn frame is broadcast before Pipecat runs the LLM.
                # Add the selected turn instruction to this context so Pipecat
                # generates one response for the completed candidate answer.
                self._llm_context.add_message({"role": "user", "content": instruction})
        await self.push_frame(frame, direction)


def create_interview_pipeline(
    context: InterviewContext,
    *,
    send_event: EventSender,
    send_audio: Callable[[bytes], Awaitable[None]],
    record_turn: TurnRecorder,
    on_user_speech: Callable[[], None],
    on_user_speech_stopped: Callable[[], None],
    on_interviewer_response_started: Callable[[], None],
    on_barge_in: Callable[[], None],
    tts_service: FrameProcessor,
    prepare_turn_instruction: TurnInstructionProvider,
    resume_turns: list[InterviewResumeTurn] | None = None,
) -> tuple[PipelineWorker, InterviewFrameObserver, FrameProcessor]:
    """Build the STT -> turn manager -> streaming LLM -> interruptible TTS flow."""
    groq_api_key = os.environ.get("GROQ_API_KEY")
    gemini_api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    openrouter_api_key = os.environ.get("OPENROUTER_API_KEY")
    if not groq_api_key:
        raise RuntimeError("GROQ_API_KEY is required for interview transcription.")
    if not gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is required for interview question generation.")

    system_prompt = _build_interview_prompt(context) + """

This is a live spoken interview. For a new session, welcome the candidate briefly and ask
one concise opening question. For a resumed session, follow the recovery instruction and
continue from the saved conversation without restarting the interview. On later turns,
respond to the candidate's latest answer and ask exactly one relevant follow-up or next
interview question. Keep every turn to one or two short spoken sentences. Do not output
analysis, labels, or markdown.
"""

    llm_context = LLMContext()
    # Keep recovery context bounded so a long session cannot inflate every LLM
    # request. The persisted transcript remains complete in Node and the database.
    for turn in (resume_turns or [])[-32:]:
        text = turn.text.strip()
        if not text:
            continue
        llm_context.add_message(
            {
                "role": "assistant" if turn.role == "agent" else "user",
                "content": text[:2_000],
            }
        )
    # Require a sustained, confident speech signal before starting a user turn.
    # The mic remains live during TTS for barge-in, so this filters brief echo/noise
    # spikes without disabling interruption detection.
    vad_analyzer = SileroVADAnalyzer(
        params=VADParams(
            confidence=0.8,
            start_secs=0.35,
            # Ignore brief VAD dropouts so answers are less likely to be split
            # into many short STT requests.
            stop_secs=0.75,
            min_volume=0.6,
        )
    )
    user_aggregator, assistant_aggregator = LLMContextAggregatorPair(
        llm_context,
        user_params=LLMUserAggregatorParams(
            vad_analyzer=vad_analyzer,
            user_turn_strategies=UserTurnStrategies(
                start=[VADUserTurnStartStrategy(enable_interruptions=True)],
                # Let the candidate pause or think without splitting their answer
                # into several STT turns. Once speech has stopped for four seconds,
                # finalize the answer and let the interviewer continue.
                stop=[SpeechTimeoutUserTurnStopStrategy(user_speech_timeout=4.0)],
            ),
            user_turn_stop_timeout=12.0,
        ),
    )

    stt = GroqSTTService(
        api_key=groq_api_key,
        settings=GroqSTTService.Settings(
            model=os.environ.get("GROQ_STT_MODEL", "whisper-large-v3-turbo"),
            language="en",
            temperature=0.0,
        ),
        include_prob_metrics=True,
    )
    fallback_model = os.environ.get(
        "OPENROUTER_INTERVIEW_FALLBACK_MODEL", "google/gemma-4-31b-it:free"
    )
    llm_settings = GeminiWithOpenRouterFallback.Settings(
        model=os.environ.get("INTERVIEW_LLM_MODEL", MODEL_NAME),
        system_instruction=system_prompt,
        temperature=0.5,
        max_tokens=512,
    )
    llm = GeminiWithOpenRouterFallback(
        gemini_api_key=gemini_api_key,
        openrouter_api_key=openrouter_api_key,
        fallback_model=fallback_model,
        settings=llm_settings,
    )
    if not openrouter_api_key:
        logger.warning(
            "OPENROUTER_API_KEY is not configured; interview will use Gemini without fallback"
        )
    transcript_observer = InterviewTranscriptObserver(
        send_event=send_event,
    )
    user_turn_observer = InterviewUserTurnObserver(
        send_event=send_event,
        record_turn=record_turn,
        llm_context=llm_context,
        prepare_turn_instruction=prepare_turn_instruction,
    )
    llm_response_text: list[str] = []
    llm_text_observer = InterviewLLMTextObserver(llm_response_text)
    output_observer = InterviewFrameObserver(
        send_event=send_event,
        send_audio=send_audio,
        record_turn=record_turn,
        on_user_speech=on_user_speech,
        on_user_speech_stopped=on_user_speech_stopped,
        on_interviewer_response_started=on_interviewer_response_started,
        on_barge_in=on_barge_in,
        llm_response_text=llm_response_text,
        hold_output_until_release=True,
    )

    pipeline = Pipeline(
        [
            stt,
            transcript_observer,
            user_aggregator,
            user_turn_observer,
            llm,
            llm_text_observer,
            tts_service,
            output_observer,
            assistant_aggregator,
        ]
    )
    worker = PipelineWorker(
        pipeline,
        params=PipelineParams(
            audio_in_sample_rate=16000,
            audio_out_sample_rate=24000,
            enable_metrics=True,
        ),
        idle_timeout_secs=None,
        cancel_on_idle_timeout=False,
        enable_rtvi=False,
        enable_turn_tracking=True,
    )
    return worker, output_observer, user_aggregator

