"""Configuration for the Gemini-first, Groq-second LLM service."""

import os
from pathlib import Path

from dotenv import load_dotenv


load_dotenv(dotenv_path=Path(__file__).resolve().parents[2] / ".env")

LLM_TIMEOUT = int(os.getenv("LLM_TIMEOUT", "45"))
LLM_COOLDOWN = int(os.getenv("LLM_COOLDOWN", "60"))

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_PRIMARY_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip()
GEMINI_FALLBACK_MODELS = tuple(
    model.strip()
    for model in os.getenv(
        "GEMINI_FALLBACK_MODELS",
        "gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite",
    ).split(",")
    if model.strip()
)
GEMINI_MODELS = tuple(
    dict.fromkeys((GEMINI_PRIMARY_MODEL, *GEMINI_FALLBACK_MODELS))
)

# Groq is retained as a final provider fallback. Interview STT/TTS uses its own
# GROQ_* settings and does not depend on this model configuration.
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()


def is_model_configured(provider: str, model_name: str) -> bool:
    if provider == "gemini":
        return bool(GEMINI_API_KEY and model_name)
    if provider == "groq":
        return bool(GROQ_API_KEY and model_name)
    return False
