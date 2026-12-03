"""Provider configuration checks and chat-model client construction."""

from functools import lru_cache

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI

from .settings import LLM_TIMEOUT, PROVIDERS


def is_provider_configured(provider: str) -> bool:
    """Return whether all credentials needed by this provider are available."""
    config = PROVIDERS.get(provider)
    if not config or not config.api_key or not config.model:
        return False
    if provider == "cloudflare" and not config.account_id:
        return False
    return True


@lru_cache(maxsize=32)
def get_model(provider: str, temperature: float = 0.2):
    """Build and cache the LangChain chat client for a configured provider."""
    config = PROVIDERS.get(provider)
    if config is None:
        raise ValueError(f"Unsupported LLM provider: {provider}")

    common_config = {
        "model": config.model,
        "api_key": config.api_key,
        "temperature": temperature,
        "timeout": LLM_TIMEOUT,
        "max_retries": 0,
    }

    if provider == "gemini":
        return ChatGoogleGenerativeAI(**common_config).bind(
            response_mime_type="application/json"
        )

    if provider == "groq":
        return ChatGroq(**common_config).bind(
            response_format={"type": "json_object"}
        )

    if provider == "openrouter":
        return ChatOpenAI(
            **common_config,
            base_url=config.base_url,
        )

    if provider == "cloudflare":
        base_url = (
            "https://api.cloudflare.com/client/v4/"
            f"accounts/{config.account_id}/ai/v1"
        )
        return ChatOpenAI(
            **common_config,
            base_url=base_url,
        )

    raise ValueError(f"Unsupported LLM provider: {provider}")
