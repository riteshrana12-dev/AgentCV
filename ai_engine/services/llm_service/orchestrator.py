"""Public LLM generation flow with provider fallback and schema validation."""

import logging
import time

from pydantic import BaseModel

from .config import PROVIDERS, PROVIDER_ORDER, is_provider_configured
from .cooldown_manager import is_provider_available, set_provider_cooldown
from .error_handler import (
    classify_error,
    get_error_status,
    get_rate_limit_source,
)
from .exceptions import InvalidLLMResponse, LLMServiceError
from .model_factory import get_model
from .structured_output import invoke_model


logger = logging.getLogger(__name__)


def get_provider_order(preferred_provider: str | None = None) -> list[str]:
    providers = list(dict.fromkeys(PROVIDER_ORDER))
    if preferred_provider is None:
        return providers

    preferred_provider = preferred_provider.strip().lower()
    if preferred_provider not in PROVIDERS:
        raise ValueError(f"Unknown provider: {preferred_provider}")

    return [
        preferred_provider,
        *(provider for provider in providers if provider != preferred_provider),
    ]


def generate_json(
    prompt: str,
    schema: type[BaseModel],
    temperature: float = 0.2,
    preferred_provider: str | None = None,
    operation: str = "unknown",
) -> dict:
    """Generate a JSON object, validate it against a Pydantic schema, and fall back.

    Every provider attempt must return data matching ``schema`` before the
    result is returned to an agent node.
    """
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("Prompt must be a non-empty string")
    if not isinstance(schema, type) or not issubclass(schema, BaseModel):
        raise TypeError("schema must be a Pydantic BaseModel class")

    providers = get_provider_order(preferred_provider)
    attempts: list[str] = []
    operation_started_at = time.monotonic()

    for provider in providers:
        if not is_provider_configured(provider):
            attempts.append(f"{provider}: NOT_CONFIGURED")
            logger.warning(
                "LLM skipped | operation=%s | provider=%s | reason=NOT_CONFIGURED",
                operation,
                provider,
            )
            continue

        if not is_provider_available(provider):
            attempts.append(f"{provider}: ON_COOLDOWN")
            logger.info(
                "LLM skipped | operation=%s | provider=%s | reason=ON_COOLDOWN",
                operation,
                provider,
            )
            continue

        model_name = PROVIDERS[provider]["model"]
        started_at = time.monotonic()

        try:
            logger.info(
                "LLM request | operation=%s | provider=%s | model=%s",
                operation,
                provider,
                model_name,
            )
            model = get_model(provider, temperature)
            result = invoke_model(
                model=model,
                provider=provider,
                model_name=model_name,
                prompt=prompt,
                operation=operation,
                schema=schema,
            )

            latency = round(time.monotonic() - started_at, 2)
            total_latency = round(time.monotonic() - operation_started_at, 2)
            logger.info(
                "LLM success | operation=%s | provider=%s | model=%s | "
                "latency=%ss | total_latency=%ss",
                operation,
                provider,
                model_name,
                latency,
                total_latency,
            )
            return result

        except Exception as error:
            reason, cooldown = classify_error(error)
            status = get_error_status(error)
            rate_limit_source = (
                get_rate_limit_source(error) if reason == "RATE_LIMIT" else None
            )
            latency = round(time.monotonic() - started_at, 2)
            response_detail = (
                str(error) if isinstance(error, InvalidLLMResponse) else "-"
            )

            logger.warning(
                "LLM failed | operation=%s | provider=%s | model=%s | "
                "status=%s | reason=%s | error_type=%s | latency=%ss | "
                "rate_limit_source=%s | response_detail=%s",
                operation,
                provider,
                model_name,
                status,
                reason,
                type(error).__name__,
                latency,
                rate_limit_source,
                response_detail,
            )

            if reason == "UNKNOWN_ERROR":
                raise

            attempts.append(f"{provider}: {reason}")
            if cooldown > 0:
                set_provider_cooldown(provider, cooldown)

    total_latency = round(time.monotonic() - operation_started_at, 2)
    raise LLMServiceError(
        f"All LLM providers unavailable for {operation}. "
        f"Total latency: {total_latency}s. Attempts: {'; '.join(attempts)}"
    )
