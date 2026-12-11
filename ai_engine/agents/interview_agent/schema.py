"""Wire protocol, interview context sent by Node, plan and turn models."""

from enum import Enum, IntEnum
import struct
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class FrameType(IntEnum):
    AUDIO_IN = 0x01      # legacy browser -> server PCM16LE fallback
    AUDIO_OUT = 0x02     # server -> browser: encoded agent speech bytes
    OPUS_AUDIO_IN = 0x03 # browser -> server: encoded WebRTC Opus packet


class SessionState:
    PREPARING = "preparing"
    LISTENING = "listening"
    THINKING = "thinking"
    SPEAKING = "speaking"
    ENDED = "ended"


class ServerEvent(BaseModel):
    """JSON events meant for the browser."""
    type: str
    state: str | None = None
    text: str | None = None
    is_final: bool | None = None
    detail: str | None = None
    remaining_seconds: int | None = None
    duration_seconds: int | None = None
    reason: str | None = None
    server_denoising: bool | None = None


def pack_audio_out(payload: bytes) -> bytes:
    return bytes([FrameType.AUDIO_OUT]) + payload


def unpack_binary_frame(data: bytes) -> tuple[FrameType, bytes]:
    if len(data) < 1:
        raise ValueError("empty binary frame")
    return FrameType(data[0]), data[1:]  # unknown type byte raises ValueError


def unpack_opus_audio_frame(data: bytes) -> tuple[int, int, bytes]:
    """Read sequence number, RTP timestamp, and Opus payload from a bridge frame."""
    if len(data) <= 6:
        raise ValueError("Opus frame is missing its RTP metadata or payload")
    sequence, timestamp = struct.unpack(">HI", data[:6])
    return sequence, timestamp, data[6:]


class GitHubProjectContext(BaseModel):
    name: str
    description: str = ""
    language: str = ""
    stars: int = 0
    url: str = ""
    topics: list[str] = Field(default_factory=list)
    readme: str = ""


class InterviewContext(BaseModel):
    """Sent by Node as the first message: {"type": "init", "context": {...}}"""
    resume_text: str = Field(..., min_length=50)
    jd_text: str = Field(..., min_length=20)
    position: str
    company_name: str = ""
    difficulty: Literal["intern","junior", "mid", "senior"] = "mid"
    interview_type: Literal["technical", "behavioral", "mixed"] = "mixed"
    focus_areas: str = ""
    duration_minutes: int = Field(default=15, ge=5, le=60)
    githubUsername: str = ""
    github_projects: list[GitHubProjectContext] = Field(default_factory=list)


class QuestionCategory(str, Enum):
    INTRO = "intro"
    PROJECT_DEEP_DIVE = "project_deep_dive"
    TECHNICAL = "technical"
    BEHAVIORAL = "behavioral"
    JD_GAP = "jd_gap"
    CLOSING = "closing"


class PlannedQuestion(BaseModel):
    id: str
    category: QuestionCategory
    question: str = Field(..., min_length=10, max_length=400)
    source_hook: str = ""
    follow_up_hint: str = ""


class InterviewPlan(BaseModel):
    role: str
    difficulty: str = "mid"
    estimated_minutes: int = Field(default=15, ge=5, le=30)
    questions: list[PlannedQuestion] = Field(default_factory=list, max_length=14)
    opening_line: str = ""
    closing_line: str = ""


class Turn(BaseModel):
    role: str  # "agent" | "user"
    text: str
