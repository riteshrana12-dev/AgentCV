"""Normalize, parse, and validate structured LLM responses."""

import json
import re
from collections.abc import Callable
from typing import Any

from .errors import InvalidLLMResponse


def extract_response_text(response: Any) -> str:
    """Extract text from LangChain string or content-block responses."""
    content = response.content
    if isinstance(content, str):
        return content.strip()

    if isinstance(content, list):
        text_parts: list[str] = []
        for block in content:
            if isinstance(block, str):
                text_parts.append(block)
            elif isinstance(block, dict) and block.get("type") == "text":
                text_parts.append(block.get("text", ""))
        return "".join(text_parts).strip()

    raise InvalidLLMResponse("Unsupported response content format")


def parse_json_response(
    text: str,
    required_fields: tuple[str, ...] = (),
    validator: Callable[[dict[str, Any]], Any] | None = None,
) -> dict[str, Any]:
    """Parse a JSON object, check required fields, then run a node validator."""
    if not text:
        raise InvalidLLMResponse("LLM returned an empty response")

    normalized_text = text.strip()
    normalized_text = re.sub(
        r"^```(?:json)?\s*",
        "",
        normalized_text,
        flags=re.IGNORECASE,
    )
    normalized_text = re.sub(r"\s*```$", "", normalized_text).strip()

    try:
        result = json.loads(normalized_text)
    except json.JSONDecodeError as error:
        raise InvalidLLMResponse("LLM returned malformed JSON") from error

    if not isinstance(result, dict):
        raise InvalidLLMResponse("Expected a JSON object")

    missing_fields = [
        field
        for field in required_fields
        if field not in result or result[field] is None
    ]
    if missing_fields:
        raise InvalidLLMResponse(f"Missing required fields: {missing_fields}")

    if validator is not None:
        try:
            validator(result)
        except (ValueError, TypeError, KeyError) as error:
            raise InvalidLLMResponse("Response validation failed") from error

    return result
