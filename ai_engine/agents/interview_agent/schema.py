"""Wire protocol and interview context sent by the Node bridge."""

from enum import IntEnum
import struct
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class FrameType(IntEnum):
    AUDIO_IN = 0x01      # legacy browser -> server PCM16LE fallback
    AUDIO_OUT = 0x02     # server -> browser: encoded agent speech bytes
    OPUS_AUDIO_IN = 0x03 # browser -> server: encoded WebRTC Opus packet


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


class GitHubCommitContext(BaseModel):
    sha: str = ""
    message: str = ""
    author: str = ""
    committed_at: str = ""
    url: str = ""


class GitHubProjectContext(BaseModel):
    repository_id: int | None = None
    commit_sha: str = ""
    owner: str = ""
    name: str
    description: str = ""
    language: str | None = None
    stars: int = 0
    url: str = ""
    topics: list[str] = Field(default_factory=list)
    default_branch: str = ""
    readme: str = ""
    recent_commits: list[GitHubCommitContext] = Field(
        default_factory=list, max_length=400
    )
    resume_project_match: bool = False


class StrictContextModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class StandardInterviewContext(StrictContextModel):
    mode: Literal["standard"]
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


class AdaptiveInterviewContext(StrictContextModel):
    mode: Literal["adaptive"]
    duration_minutes: int = Field(ge=5, le=60)
    learning_track: str | None = Field(default=None, max_length=100)
    sourceInterviewCount: int = Field(ge=3, le=4)
    interviews: list[dict[str, Any]] = Field(min_length=3, max_length=4)
    roadmaps: list[dict[str, Any]] = Field(default_factory=list, max_length=4)


class ProjectInterviewContext(StrictContextModel):
    mode: Literal["project"]
    duration_minutes: int = Field(default=15, ge=10, le=30)
    difficulty: Literal["intern", "junior", "mid", "senior"] = "mid"
    project: GitHubProjectContext


InterviewContext = Annotated[
    StandardInterviewContext | AdaptiveInterviewContext | ProjectInterviewContext,
    Field(discriminator="mode"),
]


class InterviewResumeTurn(BaseModel):
    idx: int = Field(ge=0)
    role: Literal["user", "agent"]
    text: str = Field(min_length=1, max_length=20_000)


class InterviewResumeState(BaseModel):
    is_reconnect: bool = False
    started_at: str
    duration_minutes: int = Field(ge=1, le=60)
    remaining_seconds: int = Field(ge=0, le=3600)
    turns: list[InterviewResumeTurn] = Field(default_factory=list, max_length=500)


class InterviewInitMessage(BaseModel):
    type: Literal["init"]
    context: InterviewContext
    resume_state: InterviewResumeState | None = None
