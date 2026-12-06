import time
import logging

from threading import Lock


logger = logging.getLogger(__name__)


_model_cooldowns: dict[str, float] = {}

_cooldown_lock = Lock()


def is_model_available(model_key: str) -> bool:

    with _cooldown_lock:

        cooldown_until = _model_cooldowns.get(
            model_key,
            0
        )

        return time.monotonic() >= cooldown_until


def set_model_cooldown(
    model_key: str,
    seconds: int
):

    if seconds <= 0:
        return

    with _cooldown_lock:

        existing_cooldown = _model_cooldowns.get(
            model_key,
            0
        )

        new_cooldown = time.monotonic() + seconds

        _model_cooldowns[model_key] = max(
            existing_cooldown,
            new_cooldown
        )

    logger.warning(
        "LLM model %s placed on cooldown for %s seconds",
        model_key,
        seconds
    )


def clear_model_cooldown(model_key: str):

    with _cooldown_lock:

        _model_cooldowns.pop(model_key, None)
