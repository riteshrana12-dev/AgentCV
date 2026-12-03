"""LLM errors, provider error classification, and cooldown durations."""

from .settings import LLM_COOLDOWN


class LLMServiceError(RuntimeError):
    """Raised when no configured provider can complete an LLM request."""


class InvalidLLMResponse(ValueError):
    """Raised when the model response cannot satisfy the expected JSON shape."""


def get_error_status(error: Exception) -> int | None:
    """Read an HTTP-like status from an exception or its cause chain."""
    current: BaseException | None = error
    visited: set[int] = set()

    while current is not None:
        if id(current) in visited:
            break
        visited.add(id(current))

        status = getattr(current, "status_code", None)
        if status is None:
            status = getattr(current, "code", None)
        if status is None:
            response = getattr(current, "response", None)
            status = getattr(response, "status_code", None)

        if status is not None:
            try:
                return int(status)
            except (ValueError, TypeError):
                pass

        current = current.__cause__ or current.__context__

    return None


def get_retry_after(error: Exception) -> float | None:
    """Read a numeric Retry-After header when a provider supplies one."""
    response = getattr(error, "response", None)
    headers = getattr(response, "headers", None)
    if not headers:
        return None

    retry_after = headers.get("retry-after")
    if retry_after:
        try:
            return max(0.0, float(retry_after))
        except (ValueError, TypeError):
            pass

    return None


def classify_error(error: Exception) -> tuple[str, float]:
    """Return a stable failure category and the recommended cooldown."""
    status = get_error_status(error)
    message = str(error).lower()
    error_name = type(error).__name__.lower()

    if isinstance(error, InvalidLLMResponse):
        return "INVALID_JSON_RESPONSE", 0

    if status == 401:
        return "INVALID_API_KEY", 3600
    if status == 403:
        return "PERMISSION_DENIED", 3600
    if status == 402:
        return "PAYMENT_REQUIRED", 3600

    if status == 429 or any(
        keyword in message
        for keyword in (
            "rate limit",
            "resource_exhausted",
            "resource exhausted",
            "quota exceeded",
            "quota exhausted",
            "too many requests",
            "ratelimit",
        )
    ):
        retry_after = get_retry_after(error)
        return "RATE_LIMIT", LLM_COOLDOWN if retry_after is None else retry_after

    if status in (502, 503, 529) or any(
        keyword in message
        for keyword in (
            "overloaded",
            "high demand",
            "model is loading",
            "model loading",
            "service unavailable",
            "temporarily unavailable",
            "capacity exceeded",
        )
    ):
        return "MODEL_OVERLOADED", 60

    if status in (408, 504) or (
        "timeout" in error_name
        or "timed out" in message
        or "deadline exceeded" in message
    ):
        return "REQUEST_TIMEOUT", 30

    if status == 404:
        return "MODEL_NOT_FOUND", 3600

    if status == 413 or any(
        keyword in message
        for keyword in (
            "context length",
            "context_length_exceeded",
            "maximum context",
            "too many tokens",
            "request too large",
        )
    ):
        return "CONTEXT_LIMIT_EXCEEDED", 0

    if status is not None and 500 <= status <= 599:
        return "PROVIDER_SERVER_ERROR", 60

    if status in (400, 422):
        return "INVALID_REQUEST", 0

    if (
        "connection" in error_name
        or "connection error" in message
        or "network error" in message
    ):
        return "CONNECTION_ERROR", 30

    # Unknown exceptions are raised immediately so coding errors are not hidden
    # by a silent switch to a different provider.
    return "UNKNOWN_ERROR", 0
