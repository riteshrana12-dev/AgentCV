"""Level-specific expectations shared by all curated interview types."""

_LEVEL_GUIDANCE = {
    "intern": (
        "Prioritize role fundamentals and basic problem-solving, then "
        "check how the candidate applied those concepts in coursework "
        "or personal projects. When project context is available, ask "
        "what a feature does, how the candidate built it, and how its "
        "relevant parts work behind the scenes. Expect correct core "
        "concepts and simple practical examples. Accept academic and "
        "personal project evidence. "
        "Do not penalize lack of production experience, advanced "
        "architecture knowledge, or professional ownership unless "
        "explicitly required by the role."
    ),

    "junior": (
        "Assess sound role fundamentals and practical implementation, "
        "then connect them to the candidate's project work. Ask how a "
        "feature works behind the scenes, what the candidate personally "
        "implemented, and why. Include common debugging, code quality, "
        "and basic technical decisions. Expect the ability to explain "
        "how and why a solution works and handle common errors. "
        "Do not require senior-level architecture, scaling, "
        "or technical leadership unless explicitly required."
    ),

    "mid": (
        "Assess independent implementation, end-to-end feature delivery, "
        "design decisions, debugging, testing, maintainability, "
        "and practical trade-offs. "
        "Expect clear reasoning about constraints, alternative solutions, "
        "failure scenarios, and ownership of technical outcomes. "
        "Fundamental knowledge alone is insufficient for a strong "
        "assessment when deeper practical knowledge is tested."
    ),

    "senior": (
        "Assess architectural reasoning, system design, reliability, "
        "scalability, security, complex trade-offs, technical leadership, "
        "and engineering impact. "
        "Expect evidence-backed decisions, awareness of failure modes, "
        "operational constraints, and long-term maintainability. "
        "Distinguish theoretical familiarity from demonstrated expertise. "
        "Do not assume experience with a specific infrastructure, "
        "organization size, or technology unless required by the role."
    ),
}


def get_level_guidance(level: str) -> str:
    """Return concise expectations for a supported candidate level."""
    try:
        return _LEVEL_GUIDANCE[level]
    except KeyError as exc:
        raise ValueError(f"Unsupported interview level: {level!r}") from exc
