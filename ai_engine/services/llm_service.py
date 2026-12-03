
import os
import json
import time
import re
import logging

from pathlib import Path
from threading import Lock
from functools import lru_cache

from dotenv import load_dotenv

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI


# ==========================================
# ENVIRONMENT CONFIGURATION
# ==========================================

load_dotenv(
    dotenv_path=Path(__file__).resolve().parents[1] / ".env"
)

logger = logging.getLogger("uvicorn")

LLM_TIMEOUT = int(os.getenv("LLM_TIMEOUT", "45"))
LLM_COOLDOWN = int(os.getenv("LLM_COOLDOWN", "60"))

PROVIDER_ORDER = [
    provider.strip().lower()
    for provider in os.getenv(
        "LLM_PROVIDER_ORDER",
        "gemini,groq,openrouter,cloudflare"
    ).split(",")
    if provider.strip()
]


# ==========================================
# CUSTOM EXCEPTIONS
# ==========================================

class LLMServiceError(RuntimeError):
    """Raised when all available LLM providers fail."""
    pass


class InvalidLLMResponse(ValueError):
    """Raised when the model returns invalid JSON."""
    pass


# ==========================================
# PROVIDER CONFIGURATION
# ==========================================

PROVIDERS = {
    "gemini": {
        "api_key": os.getenv("GEMINI_API_KEY"),
        "model": os.getenv(
            "GEMINI_MODEL",
            "gemini-3.5-flash-lite"
        ),
    },

    "groq": {
        "api_key": os.getenv("GROQ_API_KEY"),
        "model": os.getenv(
            "GROQ_MODEL",
            "openai/gpt-oss-120b"
        ),
    },

    "openrouter": {
        "api_key": os.getenv("OPENROUTER_API_KEY"),
        "model": os.getenv(
            "OPENROUTER_MODEL",
            "google/gemma-4-26b-a4b-it:free"
        ),
        "base_url": "https://openrouter.ai/api/v1",
    },

    "cloudflare": {
        "api_key": os.getenv("CLOUDFLARE_API_KEY"),
        "account_id": os.getenv("CLOUDFLARE_ACCOUNT_ID"),
        "model": os.getenv(
            "CLOUDFLARE_MODEL",
            "@cf/openai/gpt-oss-120b"
        ),
    },
}


# ==========================================
# PROVIDER COOLDOWN STATE
# ==========================================

_provider_cooldowns: dict[str, float] = {}

_cooldown_lock = Lock()


def is_provider_available(provider: str) -> bool:

    with _cooldown_lock:

        cooldown_until = _provider_cooldowns.get(
            provider,
            0
        )

        return time.monotonic() >= cooldown_until


def set_provider_cooldown(
    provider: str,
    seconds: float
) -> None:

    with _cooldown_lock:

        cooldown_until = time.monotonic() + seconds

        _provider_cooldowns[provider] = max(
            _provider_cooldowns.get(provider, 0),
            cooldown_until
        )

    logger.warning(
        "LLM provider %s placed on cooldown for %s seconds",
        provider,
        seconds
    )


def clear_provider_cooldown(provider: str) -> None:

    with _cooldown_lock:
        _provider_cooldowns.pop(provider, None)


# ==========================================
# PROVIDER CONFIGURATION VALIDATION
# ==========================================

def is_provider_configured(provider: str) -> bool:

    config = PROVIDERS.get(provider)

    if not config:
        return False

    if not config.get("api_key"):
        return False

    if not config.get("model"):
        return False

    if provider == "cloudflare":
        if not config.get("account_id"):
            return False

    return True


# ==========================================
# LLM MODEL FACTORY
# ==========================================

@lru_cache(maxsize=32)
def get_model(
    provider: str,
    temperature: float = 0.2
):

    config = PROVIDERS[provider]

    common_config = {
        "model": config["model"],
        "api_key": config["api_key"],
        "temperature": temperature,
        "timeout": LLM_TIMEOUT,
        "max_retries": 0,
    }

    # --------------------------------------
    # GEMINI
    # --------------------------------------

    if provider == "gemini":

        return ChatGoogleGenerativeAI(
            **common_config
        ).bind(
            response_mime_type="application/json"
        )

    # --------------------------------------
    # GROQ
    # --------------------------------------

    elif provider == "groq":

        return ChatGroq(
            **common_config
        ).bind(
            response_format={
                "type": "json_object"
            }
        )

    # --------------------------------------
    # OPENROUTER
    # --------------------------------------

    elif provider == "openrouter":

        return ChatOpenAI(
            **common_config,
            base_url=config["base_url"]
        )

    # --------------------------------------
    # CLOUDFLARE
    # --------------------------------------

    elif provider == "cloudflare":

        account_id = config["account_id"]

        base_url = (
            "https://api.cloudflare.com/client/v4/"
            f"accounts/{account_id}/ai/v1"
        )

        return ChatOpenAI(
            **common_config,
            base_url=base_url
        )

    raise ValueError(
        f"Unsupported LLM provider: {provider}"
    )


# ==========================================
# EXCEPTION STATUS EXTRACTION
# ==========================================

def get_error_status(error: Exception):

    current = error
    visited = set()

    while current is not None:

        if id(current) in visited:
            break

        visited.add(id(current))

        status = getattr(current, "status_code", None)

        if status is None:
            status = getattr(current, "code", None)

        if status is None:
            response = getattr(current, "response", None)

            status = getattr(
                response,
                "status_code",
                None
            )

        if status is not None:

            try:
                return int(status)

            except (ValueError, TypeError):
                pass

        current = (
            getattr(current, "__cause__", None)
            or getattr(current, "__context__", None)
        )

    return None


# ==========================================
# RETRY-AFTER HEADER
# ==========================================

def get_retry_after(error: Exception):

    response = getattr(error, "response", None)

    headers = getattr(response, "headers", None)

    if not headers:
        return None

    retry_after = headers.get("retry-after")

    if retry_after:

        try:
            return max(0, float(retry_after))

        except (ValueError, TypeError):
            pass

    return None


# ==========================================
# ERROR CLASSIFICATION
# ==========================================

def classify_error(error: Exception) -> tuple[str, float]:

    status = get_error_status(error)

    message = str(error).lower()

    error_name = type(error).__name__.lower()

    # Invalid JSON or unexpected response structure

    if isinstance(error, InvalidLLMResponse):
        return "INVALID_JSON_RESPONSE", 0

    # Authentication and permission errors

    if status == 401:
        return "INVALID_API_KEY", 3600

    if status == 403:
        return "PERMISSION_DENIED", 3600

    # Insufficient credits or billing restriction

    if status == 402:
        return "PAYMENT_REQUIRED", 3600

    # Rate limit or exhausted quota

    if status == 429 or any(
        keyword in message
        for keyword in (
            "rate limit",
            "resource_exhausted",
            "resource exhausted",
            "quota exceeded",
            "quota exhausted",
            "too many requests",
            "ratelimit"
        )
    ):

        retry_after = get_retry_after(error)

        if retry_after is not None:
            return "RATE_LIMIT", retry_after

        return "RATE_LIMIT", LLM_COOLDOWN

    # Model overloaded or high demand

    if status in (502, 503, 529) or any(
        keyword in message
        for keyword in (
            "overloaded",
            "high demand",
            "model is loading",
            "model loading",
            "service unavailable",
            "temporarily unavailable",
            "capacity exceeded"
        )
    ):
        return "MODEL_OVERLOADED", 60

    # Timeout

    if status in (408, 504) or (
        "timeout" in error_name
        or "timed out" in message
        or "deadline exceeded" in message
    ):
        return "REQUEST_TIMEOUT", 30

    # Model removed or endpoint unavailable

    if status == 404:
        return "MODEL_NOT_FOUND", 3600

    # Context length exceeded

    if status == 413 or any(
        keyword in message
        for keyword in (
            "context length",
            "context_length_exceeded",
            "maximum context",
            "too many tokens",
            "request too large"
        )
    ):
        return "CONTEXT_LIMIT_EXCEEDED", 0

    # Provider server errors

    if status is not None and 500 <= status <= 599:
        return "PROVIDER_SERVER_ERROR", 60

    # Invalid request / unsupported parameter

    if status in (400, 422):
        return "INVALID_REQUEST", 0

    # Network connectivity

    if (
        "connection" in error_name
        or "connection error" in message
        or "network error" in message
    ):
        return "CONNECTION_ERROR", 30

    # Unknown errors are allowed to propagate

    return "UNKNOWN_ERROR", 0


# ==========================================
# RESPONSE TEXT EXTRACTION
# ==========================================

def extract_response_text(response) -> str:

    content = response.content

    if isinstance(content, str):
        return content.strip()

    # Some providers return content blocks.

    if isinstance(content, list):

        text_parts = []

        for block in content:

            if isinstance(block, str):
                text_parts.append(block)

            elif isinstance(block, dict):

                if block.get("type") == "text":
                    text_parts.append(
                        block.get("text", "")
                    )

        return "".join(text_parts).strip()

    raise InvalidLLMResponse(
        "Unsupported response content format"
    )


# ==========================================
# JSON PARSING AND VALIDATION
# ==========================================

def parse_json_response(
    text: str,
    required_fields: tuple[str, ...] = ()
) -> dict:

    if not text:
        raise InvalidLLMResponse(
            "LLM returned an empty response"
        )

    text = text.strip()

    # Remove Markdown JSON fences if present.

    text = re.sub(
        r"^```(?:json)?\s*",
        "",
        text,
        flags=re.IGNORECASE
    )

    text = re.sub(
        r"\s*```$",
        "",
        text
    ).strip()

    try:
        result = json.loads(text)

    except json.JSONDecodeError as error:

        raise InvalidLLMResponse(
            "LLM returned malformed JSON"
        ) from error

    if not isinstance(result, dict):

        raise InvalidLLMResponse(
            "Expected a JSON object"
        )

    missing_fields = [
        field
        for field in required_fields
        if field not in result
        or result[field] is None
    ]

    if missing_fields:

        raise InvalidLLMResponse(
            f"Missing required fields: {missing_fields}"
        )

    return result


# ==========================================
# CENTRALIZED LLM GENERATION
# ==========================================

def generate_json(
    prompt: str,
    temperature: float = 0.2,
    required_fields: tuple[str, ...] = (),
    preferred_provider: str | None = None,
    operation: str = "unknown",
    validator=None
) -> dict:

    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("Prompt cannot be empty")

    provider_order = list(
        dict.fromkeys(PROVIDER_ORDER)
    )

    # Optional manual provider selection.

    if preferred_provider:

        if preferred_provider not in PROVIDERS:
            raise ValueError("Unsupported preferred provider")

        provider_order = [
            preferred_provider,
            *[
                provider
                for provider in provider_order
                if provider != preferred_provider
            ]
        ]

    errors = []

    for provider in provider_order:

        # Skip providers without API credentials.

        if not is_provider_configured(provider):

            errors.append(
                f"{provider}: NOT_CONFIGURED"
            )

            continue

        # Skip providers temporarily unavailable.

        if not is_provider_available(provider):

            errors.append(
                f"{provider}: COOLDOWN_ACTIVE"
            )

            continue

        model_name = PROVIDERS[provider]["model"]

        started_at = time.monotonic()

        logger.info(
            "LLM request | operation=%s | provider=%s | model=%s",
            operation,
            provider,
            model_name
        )

        try:

            model = get_model(
                provider,
                temperature
            )

            response = model.invoke(prompt)

            response_text = extract_response_text(
                response
            )

            result = parse_json_response(
                response_text,
                required_fields
            )

            # Optional node-specific validation.

            if validator is not None:

                try:
                    validator(result)

                except (ValueError, TypeError, KeyError) as error:

                    raise InvalidLLMResponse(
                        "Response validation failed"
                    ) from error

            elapsed = round(
                time.monotonic() - started_at,
                2
            )

            logger.info(
                "LLM success | operation=%s | provider=%s | latency=%ss",
                operation,
                provider,
                elapsed
            )

            return result

        except Exception as error:

            reason, cooldown = classify_error(error)

            # Do not hide unexpected programming errors.

            if reason == "UNKNOWN_ERROR":
                raise

            status = get_error_status(error)

            logger.warning(
                "LLM failed | operation=%s | provider=%s | status=%s | reason=%s",
                operation,
                provider,
                status,
                reason
            )

            errors.append(
                f"{provider}: {reason}"
            )

            if cooldown > 0:

                set_provider_cooldown(
                    provider,
                    cooldown
                )

            # Continue with the next provider.

            continue

    # All providers failed or were skipped.

    raise LLMServiceError(
        f"All LLM providers unavailable for {operation}. "
        f"Attempts: {'; '.join(errors)}"
    )
