"""Construct and cache supported LLM provider clients."""

from functools import lru_cache

from langchain_google_genai import ChatGoogleGenerativeAI

from .config import GEMINI_API_KEY, LLM_TIMEOUT


@lru_cache(maxsize=32)
def get_model(provider: str, model_name: str, temperature: float = 0.2):
    common_config = {
        "model": model_name,
        "temperature": temperature,
        "timeout": LLM_TIMEOUT,
        "max_retries": 0,
    }

    if provider == "gemini":
        return ChatGoogleGenerativeAI(
            **common_config,
            google_api_key=GEMINI_API_KEY,
        )

    raise ValueError(f"Unsupported provider: {provider}")
