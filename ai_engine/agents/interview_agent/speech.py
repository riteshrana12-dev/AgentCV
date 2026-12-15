"""Decode incoming Opus audio and apply optional server-side denoising."""

import logging
from fractions import Fraction

import av
import numpy as np

logger = logging.getLogger(__name__)

OPUS_CLOCK_RATE = 48_000
TARGET_SAMPLE_RATE = 16_000


class OpusPcmDecoder:
    """Decode Opus and suppress background noise before VAD and transcription."""

    def __init__(self):
        self.codec = av.CodecContext.create("libopus", "r")
        self.codec.format = "s16"
        self.codec.layout = "stereo"
        self.codec.sample_rate = OPUS_CLOCK_RATE
        self.codec.open()
        self.denoise_resampler = av.AudioResampler(
            format="s16", layout="mono", rate=OPUS_CLOCK_RATE
        )
        self.resampler = av.AudioResampler(
            format="s16", layout="mono", rate=TARGET_SAMPLE_RATE
        )
        self.noise_suppressor = None
        self.denoising_enabled = False
        try:
            from pyrnnoise import RNNoise

            self.noise_suppressor = RNNoise(sample_rate=OPUS_CLOCK_RATE)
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
            for mono_frame in self.denoise_resampler.resample(decoded_frame):
                pcm_48khz = mono_frame.to_ndarray().reshape(-1).astype(np.int16, copy=False)
                for denoised_pcm in self.denoise_pcm(pcm_48khz.tobytes()):
                    denoised_samples = np.frombuffer(denoised_pcm, dtype=np.int16)
                    if not denoised_samples.size:
                        continue
                    denoised_frame = av.AudioFrame.from_ndarray(
                        denoised_samples.reshape(1, -1),
                        format="s16",
                        layout="mono",
                    )
                    denoised_frame.sample_rate = OPUS_CLOCK_RATE
                    for pcm_frame in self.resampler.resample(denoised_frame):
                        pcm = pcm_frame.to_ndarray().reshape(-1).astype(np.int16, copy=False).tobytes()
                        if pcm:
                            pcm_chunks.append(pcm)
        return pcm_chunks

    def denoise_pcm(self, pcm: bytes) -> list[bytes]:
        """Apply RNNoise to mono PCM16 audio at 48 kHz, preserving streaming state."""
        if not pcm:
            return []
        if self.noise_suppressor is None:
            return [pcm]

        filtered_frames: list[bytes] = []
        samples = np.frombuffer(pcm, dtype=np.int16).reshape(1, -1)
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
