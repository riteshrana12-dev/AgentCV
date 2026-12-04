import time
import logging

from threading import Lock


logger = logging.getLogger(__name__)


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
    seconds: int
):

    if seconds <= 0:
        return

    with _cooldown_lock:

        existing_cooldown = _provider_cooldowns.get(
            provider,
            0
        )

        new_cooldown = time.monotonic() + seconds

        _provider_cooldowns[provider] = max(
            existing_cooldown,
            new_cooldown
        )

    logger.warning(
        "LLM provider %s placed on cooldown for %s seconds",
        provider,
        seconds
    )


def clear_provider_cooldown(provider: str):

    with _cooldown_lock:

        _provider_cooldowns.pop(provider, None)