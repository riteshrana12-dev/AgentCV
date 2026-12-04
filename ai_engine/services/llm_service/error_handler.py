from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from math import ceil

from pydantic import ValidationError

from langchain_core.exceptions import OutputParserException

from .config import LLM_COOLDOWN

from .exceptions import InvalidLLMResponse


def iter_errors(error: Exception):

    current = error

    visited = set()

    while current is not None:

        if id(current) in visited:

            break

        visited.add(id(current))

        yield current

        current = (
            current.__cause__
            or current.__context__
        )


def get_error_status(
    error: Exception
) -> int | None:

    for current in iter_errors(error):

        response = getattr(
            current,
            "response",
            None
        )

        candidates = (
            getattr(current, "status_code", None),
            getattr(current, "code", None),
            getattr(response, "status_code", None)
        )

        for status in candidates:

            try:

                if status is not None:

                    value = int(status)

                    if 100 <= value <= 599:

                        return value

            except (TypeError, ValueError):

                continue

    return None


def get_retry_after(
    error: Exception
) -> int | None:

    for current in iter_errors(error):

        response = getattr(
            current,
            "response",
            None
        )

        headers = getattr(
            response,
            "headers",
            {}
        ) or {}

        retry_after = headers.get("retry-after")

        if retry_after is None:

            continue


        try:

            return max(
                1,
                ceil(float(retry_after))
            )

        except (
            TypeError,
            ValueError,
            OverflowError
        ):

            pass


        try:

            retry_time = parsedate_to_datetime(
                retry_after
            )

            if retry_time.tzinfo is None:

                retry_time = retry_time.replace(
                    tzinfo=timezone.utc
                )

            seconds = (
                retry_time
                - datetime.now(timezone.utc)
            ).total_seconds()

            return max(
                1,
                ceil(seconds)
            )

        except (
            TypeError,
            ValueError,
            OverflowError
        ):

            continue

    return None


def get_rate_limit_source(
    error: Exception
) -> str | None:

    for current in iter_errors(error):

        body = getattr(current, "body", None)

        if not isinstance(body, dict):

            continue

        error_body = body.get("error", body)

        if not isinstance(error_body, dict):

            continue

        metadata = error_body.get("metadata")

        if not isinstance(metadata, dict):

            continue

        source = metadata.get("limit_source")

        if isinstance(source, str):

            return source[:100]

    return None


def classify_error(
    error: Exception
) -> tuple[str, int]:


    # INVALID STRUCTURED OUTPUT

    if isinstance(
        error,
        (
            InvalidLLMResponse,
            ValidationError,
            OutputParserException
        )
    ):

        return "INVALID_JSON_RESPONSE", 0


    status = get_error_status(error)

    message = " ".join(
        str(item).lower()
        for item in iter_errors(error)
    )

    error_type = type(error).__name__.lower()


    # AUTHENTICATION ERROR

    if status == 401:

        return "INVALID_API_KEY", 3600


    # PERMISSION ERROR

    if status == 403:

        return "PERMISSION_DENIED", 3600


    # PAYMENT REQUIRED

    if status == 402:

        return "PAYMENT_REQUIRED", 3600


    # RATE LIMIT

    if status == 429 or any(
        keyword in message
        for keyword in (
            "rate limit",
            "rate_limit",
            "resource exhausted",
            "resource_exhausted",
            "quota exceeded"
        )
    ):

        return (
            "RATE_LIMIT",
            get_retry_after(error) or LLM_COOLDOWN
        )


    # MODEL OVERLOADED

    if status in (502, 503, 529) or any(
        keyword in message
        for keyword in (
            "overloaded",
            "high demand",
            "model loading",
            "capacity exceeded",
            "service unavailable"
        )
    ):

        return (
            "MODEL_OVERLOADED",
            get_retry_after(error) or 60
        )


    # TIMEOUT

    if status in (408, 504) or (
        "timeout" in error_type
        or "timed out" in message
        or "deadline exceeded" in message
    ):

        return "REQUEST_TIMEOUT", 30


    # MODEL NOT FOUND

    if status == 404:

        return "MODEL_NOT_FOUND", 3600


    # CONTEXT LIMIT

    if status == 413 or any(
        keyword in message
        for keyword in (
            "context length",
            "context_length_exceeded",
            "too many tokens",
            "request too large"
        )
    ):

        return "CONTEXT_LIMIT_EXCEEDED", 0


    # SERVER ERROR

    if status is not None and 500 <= status <= 599:

        return "PROVIDER_SERVER_ERROR", 60


    # INVALID REQUEST

    if status in (400, 422):

        return "INVALID_REQUEST", 0


    # CONNECTION ERROR

    if (
        "connection" in error_type
        or "connection refused" in message
        or "network error" in message
    ):

        return "CONNECTION_ERROR", 30


    return "UNKNOWN_ERROR", 0