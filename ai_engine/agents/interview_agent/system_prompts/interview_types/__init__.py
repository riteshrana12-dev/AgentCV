"""Curated interviewer guidance selected by the requested interview type."""

from .behavioral import BEHAVIORAL_INTERVIEW_GUIDANCE
from .mixed import MIXED_INTERVIEW_GUIDANCE
from .technical import TECHNICAL_INTERVIEW_GUIDANCE

_INTERVIEW_TYPE_GUIDANCE = {
    "technical": TECHNICAL_INTERVIEW_GUIDANCE,
    "behavioral": BEHAVIORAL_INTERVIEW_GUIDANCE,
    "mixed": MIXED_INTERVIEW_GUIDANCE,
}


def get_interview_type_guidance(interview_type: str) -> str:
    """Return the curated question scope for a supported interview type."""
    try:
        return _INTERVIEW_TYPE_GUIDANCE[interview_type]
    except KeyError as exc:
        raise ValueError(f"Unsupported interview type: {interview_type!r}") from exc
