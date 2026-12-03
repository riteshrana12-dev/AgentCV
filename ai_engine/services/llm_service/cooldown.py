"""Thread-safe, in-memory provider cooldown tracking.

Cooldowns are local to this Python process. A separate worker process keeps
its own cooldown state.
"""

import logging
import time
from threading import Lock

logger = logging.getLogger("uvicorn")

_provider_cooldowns: dict[str, float] = {}
_cooldown_lock = Lock()


def is_provider_available(provider: str) -> bool:
    """Return whether the provider's cooldown window has elapsed."""
    with _cooldown_lock:
        cooldown_until = _provider_cooldowns.get(provider, 0)
        return time.monotonic() >= cooldown_until


def set_provider_cooldown(provider: str, seconds: float) -> None:
    """Mark a provider unavailable for at least ``seconds`` from now."""
    if seconds <= 0:
        return

    with _cooldown_lock:
        cooldown_until = time.monotonic() + seconds
        _provider_cooldowns[provider] = max(
            _provider_cooldowns.get(provider, 0),
            cooldown_until,
        )

    logger.warning(
        "LLM provider %s placed on cooldown for %s seconds",
        provider,
        seconds,
    )


def clear_provider_cooldown(provider: str) -> None:
    """Remove a provider's cooldown, primarily for administration or tests."""
    with _cooldown_lock:
        _provider_cooldowns.pop(provider, None)
