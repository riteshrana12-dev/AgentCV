"""Interview audio decoding, Groq Whisper transcription, and Kokoro synthesis."""

import logging
import os
import struct
from fractions import Fraction
from functools import lru_cache

import av
import numpy as np
from groq import AsyncGroq
from pipecat.frames.frames import ErrorFrame, TTSAudioRawFrame
from pipecat.services.kokoro.tts import KokoroTTSService
from pipecat.transcriptions.language import Language

logger = logging.getLogger(__name__)

STT_MODEL = "whisper-large-v3-turbo"
OPUS_CLOCK_RATE = 48_000
TARGET_SAMPLE_RATE = 16_000

# Starting values; loosen if good speech gets dropped (watch the log lines).
NO_SPEECH_PROB_MAX = 0.6
AVG_LOGPROB_MIN = -1.0
COMPRESSION_RATIO_MAX = 2.4


@lru_cache
def get_groq_client() -> AsyncGroq:
    api_key = os.environ.get("GROQ_API_KEY")
    if not api_key:
        raise RuntimeError("GROQ_API_KEY is not set")
    return AsyncGroq(api_key=api_key)


def _get(seg, key, default=0.0):
    return seg.get(key, default) if isinstance(seg, dict) else getattr(seg, key, default)


class OpusPcmDecoder:
    """Decode Opus and suppress background noise before VAD and transcription."""

    def __init__(self):
        self.codec = av.CodecContext.create("libopus", "r")
        self.codec.format = "s16"
        self.codec.layout = "stereo"
        self.codec.sample_rate = OPUS_CLOCK_RATE
        self.codec.open()
        self.resampler = av.AudioResampler(
            format="s16", layout="mono", rate=TARGET_SAMPLE_RATE
        )
        self.noise_suppressor = None
        self.denoising_enabled = False
        try:
            from pyrnnoise import RNNoise

            self.noise_suppressor = RNNoise(sample_rate=TARGET_SAMPLE_RATE)
            self.denoising_enabled = True
            logger.info("RNNoise suppression enabled for interview audio")
        except Exception as exc:
            logger.warning("RNNoise unavailable; passing browser-processed audio through: %s", exc)
        self.last_sequence: int | None = None

    def decode(self, payload: bytes, sequence: int, timestamp: int) -> list[bytes]:
        if self.last_sequence is not None:
            sequence_distance = (sequence - self.last_sequence) & 0xFFFF
            if sequence_distance == 0 or sequence_distance >= 0x8000:
                return []
            if sequence_distance > 1:
                logger.warning(
                    "Opus RTP packet gap: skipped %d packet(s)", sequence_distance - 1
                )
        self.last_sequence = sequence

        packet = av.Packet(payload)
        packet.pts = timestamp
        packet.time_base = Fraction(1, OPUS_CLOCK_RATE)

        pcm_chunks: list[bytes] = []
        for decoded_frame in self.codec.decode(packet):
            for pcm_frame in self.resampler.resample(decoded_frame):
                pcm = pcm_frame.to_ndarray().reshape(-1).astype(np.int16, copy=False).tobytes()
                pcm_chunks.extend(self.denoise_pcm(pcm))
        return pcm_chunks

    def denoise_pcm(self, pcm: bytes) -> list[bytes]:
        """Apply RNNoise to mono PCM16 audio at 16 kHz, preserving streaming state."""
        if not pcm:
            return []
        if self.noise_suppressor is None:
            return [pcm]

        filtered_frames: list[bytes] = []
        samples = np.frombuffer(pcm, dtype=np.int16)
        try:
            for _, filtered in self.noise_suppressor.denoise_chunk(samples):
                output = np.asarray(filtered)
                if np.issubdtype(output.dtype, np.floating):
                    if output.size and np.max(np.abs(output)) <= 1.5:
                        output = output * 32767.0
                    output = np.clip(output, -32768, 32767)
                filtered_frames.append(output.reshape(-1).astype(np.int16).tobytes())
            return filtered_frames
        except Exception:
            logger.exception("RNNoise failed while processing audio; disabling denoising for this session")
            self.noise_suppressor = None
            self.denoising_enabled = False
            return [pcm]

    def close(self) -> None:
        if self.noise_suppressor is not None:
            try:
                self.noise_suppressor.reset()
            except Exception:
                logger.debug("Could not reset RNNoise state during interview cleanup", exc_info=True)
            self.noise_suppressor = None
        self.denoising_enabled = False


async def transcribe_audio(
    audio_bytes: bytes, client: AsyncGroq, language: str = "en"
) -> str:
    """Returns the transcript ("" if no speech). Raises RuntimeError if STT fails."""
    if not audio_bytes:
        raise ValueError("audio_bytes is empty")

    kwargs = {
        "file": ("turn.wav", audio_bytes),
        "model": STT_MODEL,
        "response_format": "verbose_json",
        "language": language,
        "temperature": 0.0,
    }
    try:
        response = await client.audio.transcriptions.create(**kwargs)
    except Exception as e:
        logger.error("Groq transcription failed: %s", e)
        raise RuntimeError(f"Transcription failed: {e}") from e

    segments = getattr(response, "segments", None) or []
    if not segments:
        return response.text.strip()

    kept = []
    for seg in segments:
        looks_like_silence = (
            _get(seg, "no_speech_prob") > NO_SPEECH_PROB_MAX
            and _get(seg, "avg_logprob") < AVG_LOGPROB_MIN
        )
        looks_like_loop = _get(seg, "compression_ratio") > COMPRESSION_RATIO_MAX
        if looks_like_silence or looks_like_loop:
            logger.info("Dropped suspect segment: %r", _get(seg, "text", ""))
            continue
        kept.append(_get(seg, "text", "").strip())
    filtered_text = " ".join(kept).strip()
    # Segment confidence metadata can be noisy. Do not silently discard a
    # non-empty transcript if the segment filter rejected every segment.
    return filtered_text or response.text.strip()


@lru_cache(maxsize=4)
def _get_kokoro_service(voice: str) -> KokoroTTSService:
    """Reuse the local Kokoro model for the legacy sentence playback adapter."""
    return KokoroTTSService(
        settings=KokoroTTSService.Settings(
            voice=voice,
            language=Language.EN_US,
            speed=1.0,
        )
    )


async def synthesize(text: str, voice: str | None = None) -> bytes:
    """Return Kokoro-generated mono PCM audio in a WAV container."""
    if not text.strip():
        raise ValueError("text is empty")

    selected_voice = voice or os.getenv("KOKORO_TTS_VOICE") or "am_michael"
    service = _get_kokoro_service(selected_voice)
    pcm_chunks: list[bytes] = []
    sample_rate = 24000
    async for frame in service.run_tts(text, context_id="legacy-interview-playback"):
        if isinstance(frame, ErrorFrame):
            raise RuntimeError(f"Kokoro TTS failed: {frame.error}")
        if isinstance(frame, TTSAudioRawFrame):
            pcm_chunks.append(frame.audio)
            sample_rate = int(frame.sample_rate or sample_rate)

    pcm_audio = b"".join(pcm_chunks)
    if not pcm_audio:
        raise RuntimeError("Kokoro TTS returned no audio")
    return pcm16_to_wav(pcm_audio, sample_rate=sample_rate)


def pcm16_to_wav(pcm: bytes, sample_rate: int = 16000) -> bytes:
    """44-byte WAV header on raw PCM16 mono, in memory."""
    channels, bits = 1, 16
    byte_rate = sample_rate * channels * bits // 8
    block_align = channels * bits // 8
    header = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVE"
    header += b"fmt " + struct.pack("<IHHIIHH", 16, 1, channels, sample_rate, byte_rate, block_align, bits)
    header += b"data" + struct.pack("<I", len(pcm))
    return header + pcm
