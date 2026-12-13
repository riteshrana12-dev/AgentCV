"""One LiveSession per AI WebSocket; tracks candidate audio and interview turns."""

import logging

from .schema import InterviewPlan, SessionState, Turn
from .vad import FRAME_SAMPLES, SileroVAD, pcm16_bytes_to_float32

logger = logging.getLogger(__name__)

SILENCE_FRAMES_TO_END = 63    # ~2.0 seconds of silence after speech = end of turn
SPEECH_PROB_THRESHOLD = 0.08
MIN_SPEECH_FRAMES = 2         # ~64ms; energy fallback also catches quiet/missed VAD speech
PREROLL_BYTES = 16000         # keep ~0.5s before speech starts, drop the rest
MIN_SPEECH_RMS = 0.008
MIN_SILENCE_RMS = 0.005


class LiveSession:
    def __init__(self, session_id: str, plan: InterviewPlan, vad_model_path: str):
        self.session_id = session_id
        self.plan = plan
        self.state = SessionState.LISTENING
        self.current_question_idx = 0
        self.turns: list[Turn] = []

        self.vad = SileroVAD(vad_model_path)
        self._byte_carry = b""
        self._full_utterance = bytearray()
        self._speech_frame_count = 0
        self._silence_frame_count = 0
        self._triggered = False
        self._noise_rms = 0.002
        self._speech_started = False

    def has_pending_speech(self) -> bool:
        return self._triggered

    def feed_audio(self, pcm_chunk: bytes) -> bool:
        """Returns True exactly once, when end-of-turn is detected."""
        # Keep running VAD while the interviewer is speaking so candidate
        # speech can interrupt playback. THINKING remains a closed input state.
        if self.state not in (SessionState.LISTENING, SessionState.SPEAKING):
            return False

        self._full_utterance += pcm_chunk
        data = self._byte_carry + pcm_chunk

        frame_bytes = FRAME_SAMPLES * 2
        end_of_turn = False
        speech_started = False
        offset = 0

        while offset + frame_bytes <= len(data):
            frame_pcm = data[offset : offset + frame_bytes]
            offset += frame_bytes
            frame = pcm16_bytes_to_float32(frame_pcm)
            prob = self.vad.process_frame(frame)
            rms = float((frame @ frame) / len(frame)) ** 0.5
            # Learn the room noise only before speech begins. Updating it during a
            # candidate answer can raise the threshold above a quiet speaker.
            if not self._triggered:
                self._noise_rms = min(0.006, self._noise_rms * 0.98 + rms * 0.02)
            energy_threshold = max(MIN_SPEECH_RMS, self._noise_rms * 2.5)
            voiced = prob >= SPEECH_PROB_THRESHOLD or rms >= energy_threshold

            if voiced:
                self._speech_frame_count += 1
                self._silence_frame_count = 0
                if self._speech_frame_count >= MIN_SPEECH_FRAMES:
                    speech_started = not self._triggered
                    self._triggered = True
                    if speech_started and self.state == SessionState.SPEAKING:
                        self.state = SessionState.LISTENING
            else:
                if self._triggered and rms <= max(MIN_SILENCE_RMS, energy_threshold):
                    self._silence_frame_count += 1
                    if self._silence_frame_count >= SILENCE_FRAMES_TO_END:
                        end_of_turn = True
                        self.state = SessionState.THINKING  # blocks re-entry
                        offset = len(data)
                        break
                else:
                    self._speech_frame_count = 0

        self._byte_carry = data[offset:]

        if speech_started:
            self._speech_started = True
            logger.info("Session %s: candidate speech detected by VAD", self.session_id)
        if end_of_turn:
            logger.info("Session %s: candidate turn ended after VAD silence", self.session_id)

        # Before speech starts, don't let silence pile up in the STT buffer.
        if not self._triggered and len(self._full_utterance) > PREROLL_BYTES:
            del self._full_utterance[:-PREROLL_BYTES]

        return end_of_turn

    def consume_speech_started(self) -> bool:
        """Return and clear the speech-start edge for interruption handling."""
        speech_started = self._speech_started
        self._speech_started = False
        return speech_started

    def get_and_reset_utterance_audio(self) -> bytes:
        audio = bytes(self._full_utterance)
        self._full_utterance = bytearray()
        return audio

    def get_utterance_snapshot(self) -> bytes:
        """Copy the current candidate turn for interim transcription."""
        return bytes(self._full_utterance)

    def reset_for_next_turn(self):
        self.vad.reset_states()
        self._speech_frame_count = 0
        self._silence_frame_count = 0
        self._triggered = False
        self._speech_started = False
        self._noise_rms = 0.002
        self._byte_carry = b""
        self._full_utterance = bytearray()
        self.state = SessionState.LISTENING

    def add_turn(self, role: str, text: str):
        self.turns.append(Turn(role=role, text=text))

    def advance_question(self):
        self.current_question_idx = min(self.current_question_idx + 1, len(self.plan.questions) - 1)
