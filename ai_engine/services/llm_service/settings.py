"""Environment-backed LLM provider settings and provider order."""

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv


# This module lives at ai_engine/services/llm_service/settings.py.
load_dotenv(dotenv_path=Path(__file__).resolve().parents[2] / ".env")


@dataclass(frozen=True)
class ProviderConfig:
    """Connection details for one compatible chat-model provider."""

    api_key: str | None
    model: str | None
    base_url: str | None = None
    account_id: str | None = None


LLM_TIMEOUT = int(os.getenv("LLM_TIMEOUT", "45"))
LLM_COOLDOWN = int(os.getenv("LLM_COOLDOWN", "60"))

PROVIDER_ORDER = tuple(
    provider.strip().lower()
    for provider in os.getenv(
        "LLM_PROVIDER_ORDER",
        "gemini,groq,openrouter,cloudflare",
    ).split(",")
    if provider.strip()
)

PROVIDERS: dict[str, ProviderConfig] = {
    "gemini": ProviderConfig(
        api_key=os.getenv("GEMINI_API_KEY"),
        model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    ),
    "groq": ProviderConfig(
        api_key=os.getenv("GROQ_API_KEY"),
        model=os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"),
    ),
    "openrouter": ProviderConfig(
        api_key=os.getenv("OPENROUTER_API_KEY"),
        model=os.getenv("OPENROUTER_MODEL", "google/gemma-4-26b-a4b-it:free"),
        base_url="https://openrouter.ai/api/v1",
    ),
    "cloudflare": ProviderConfig(
        api_key=os.getenv("CLOUDFLARE_API_KEY"),
        model=os.getenv("CLOUDFLARE_MODEL", "@cf/openai/gpt-oss-120b"),
        account_id=os.getenv("CLOUDFLARE_ACCOUNT_ID"),
    ),
}
