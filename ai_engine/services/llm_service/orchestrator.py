"""Gemini model fallback followed by the retained Groq provider fallback."""

import logging
import time

from pydantic import BaseModel

from .config import GEMINI_MODELS, GROQ_MODEL, is_model_configured
from .cooldown_manager import is_model_available, set_model_cooldown
from .error_handler import classify_error, get_error_status, get_rate_limit_source
from .exceptions import InvalidLLMResponse, LLMServiceError
from .model_factory import get_model
from .structured_output import invoke_model


logger = logging.getLogger(__name__)

PROVIDER_ORDER = ("gemini", "groq")


def get_provider_order(preferred_provider: str | None = None) -> list[str]:
    """Return supported providers, optionally moving Gemini or Groq first."""
    if preferred_provider is None:
        return list(PROVIDER_ORDER)

    preferred_provider = preferred_provider.strip().lower()
    if preferred_provider not in PROVIDER_ORDER:
        raise ValueError(
            f"Unsupported provider '{preferred_provider}'. Choose gemini or groq."
        )
    return [preferred_provider, *(p for p in PROVIDER_ORDER if p != preferred_provider)]


def _attempts(preferred_provider: str | None) -> list[tuple[str, str]]:
    providers = get_provider_order(preferred_provider)
    attempts: list[tuple[str, str]] = []
    for provider in providers:
        models = GEMINI_MODELS if provider == "gemini" else (GROQ_MODEL,)
        attempts.extend((provider, model_name) for model_name in models)
    return attempts


def generate_json(
    prompt: str,
    schema: type[BaseModel],
    temperature: float = 0.2,
    preferred_provider: str | None = None,
    operation: str = "unknown",
) -> dict:
    """Generate schema-valid JSON, trying configured Gemini models then Groq."""
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("Prompt must be a non-empty string")
    if not isinstance(schema, type) or not issubclass(schema, BaseModel):
        raise TypeError("schema must be a Pydantic BaseModel class")

    attempts: list[str] = []
    operation_started_at = time.monotonic()

    for provider, model_name in _attempts(preferred_provider):
        cooldown_key = f"{provider}:{model_name}"
        if not is_model_configured(provider, model_name):
            attempts.append(f"{cooldown_key}: NOT_CONFIGURED")
            logger.warning(
                "LLM skipped | operation=%s | provider=%s | model=%s | reason=NOT_CONFIGURED",
                operation, provider, model_name,
            )
            continue

        if not is_model_available(cooldown_key):
            attempts.append(f"{cooldown_key}: ON_COOLDOWN")
            logger.info(
                "LLM skipped | operation=%s | provider=%s | model=%s | reason=ON_COOLDOWN",
                operation, provider, model_name,
            )
            continue

        started_at = time.monotonic()
        try:
            logger.info(
                "LLM request | operation=%s | provider=%s | model=%s",
                operation, provider, model_name,
            )
            model = get_model(provider, model_name, temperature)
            result = invoke_model(
                model=model,
                provider=provider,
                model_name=model_name,
                prompt=prompt,
                operation=operation,
                schema=schema,
            )
            logger.info(
                "LLM success | operation=%s | provider=%s | model=%s | latency=%ss | total_latency=%ss",
                operation,
                provider,
                model_name,
                round(time.monotonic() - started_at, 2),
                round(time.monotonic() - operation_started_at, 2),
            )
            return result
        except Exception as error:
            reason, cooldown = classify_error(error)
            status = get_error_status(error)
            rate_limit_source = get_rate_limit_source(error) if reason == "RATE_LIMIT" else None
            response_detail = str(error) if isinstance(error, InvalidLLMResponse) else "-"
            logger.warning(
                "LLM failed | operation=%s | provider=%s | model=%s | status=%s | reason=%s | "
                "error_type=%s | latency=%ss | rate_limit_source=%s | response_detail=%s",
                operation,
                provider,
                model_name,
                status,
                reason,
                type(error).__name__,
                round(time.monotonic() - started_at, 2),
                rate_limit_source,
                response_detail,
            )

            if reason == "UNKNOWN_ERROR":
                raise
            attempts.append(f"{cooldown_key}: {reason}")
            if cooldown > 0:
                set_model_cooldown(cooldown_key, cooldown)

    total_latency = round(time.monotonic() - operation_started_at, 2)
    raise LLMServiceError(
        f"All configured LLM models failed for {operation}. "
        f"Total latency: {total_latency}s. Attempts: {'; '.join(attempts)}"
    )
