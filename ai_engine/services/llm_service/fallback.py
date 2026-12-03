"""Provider selection, fallback order, and JSON generation orchestration."""

import logging
import time
from collections.abc import Callable
from typing import Any

from .cooldown import is_provider_available, set_provider_cooldown
from .errors import LLMServiceError, classify_error, get_error_status
from .providers import get_model, is_provider_configured
from .responses import extract_response_text, parse_json_response
from .settings import PROVIDER_ORDER, PROVIDERS

logger = logging.getLogger("uvicorn")


def generate_json(
    prompt: str,
    temperature: float = 0.2,
    required_fields: tuple[str, ...] = (),
    preferred_provider: str | None = None,
    operation: str = "unknown",
    validator: Callable[[dict[str, Any]], Any] | None = None,
) -> dict[str, Any]:
    """Generate and validate JSON, switching providers after recognized failures.

    Configured providers are attempted in ``LLM_PROVIDER_ORDER``. Missing
    credentials and active cooldowns are skipped. Rate limits, provider outages,
    timeouts, and malformed responses are recorded and the next provider is
    tried. Unexpected exceptions are raised immediately.
    """
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("Prompt cannot be empty")

    provider_order = list(dict.fromkeys(PROVIDER_ORDER))
    if preferred_provider:
        if preferred_provider not in PROVIDERS:
            raise ValueError("Unsupported preferred provider")
        provider_order = [
            preferred_provider,
            *[provider for provider in provider_order if provider != preferred_provider],
        ]

    errors: list[str] = []
    for provider in provider_order:
        if not is_provider_configured(provider):
            errors.append(f"{provider}: NOT_CONFIGURED")
            continue

        if not is_provider_available(provider):
            errors.append(f"{provider}: COOLDOWN_ACTIVE")
            continue

        model_name = PROVIDERS[provider].model
        started_at = time.monotonic()
        logger.info(
            "LLM request | operation=%s | provider=%s | model=%s",
            operation,
            provider,
            model_name,
        )

        try:
            model = get_model(provider, temperature)
            response = model.invoke(prompt)
            response_text = extract_response_text(response)
            result = parse_json_response(
                response_text,
                required_fields=required_fields,
                validator=validator,
            )

            elapsed = round(time.monotonic() - started_at, 2)
            logger.info(
                "LLM success | operation=%s | provider=%s | latency=%ss",
                operation,
                provider,
                elapsed,
            )
            return result
        except Exception as error:
            reason, cooldown = classify_error(error)
            if reason == "UNKNOWN_ERROR":
                raise

            status = get_error_status(error)
            logger.warning(
                "LLM failed | operation=%s | provider=%s | status=%s | reason=%s",
                operation,
                provider,
                status,
                reason,
            )
            errors.append(f"{provider}: {reason}")
            if cooldown > 0:
                set_provider_cooldown(provider, cooldown)
            continue

    raise LLMServiceError(
        f"All LLM providers unavailable for {operation}. "
        f"Attempts: {'; '.join(errors)}"
    )
