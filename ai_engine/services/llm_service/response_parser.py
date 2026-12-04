import json
import re

from .exceptions import InvalidLLMResponse


def extract_response_text(response) -> str:

    content = getattr(response, "content", None)


    # STRING RESPONSE

    if isinstance(content, str):

        if content.strip():

            return content.strip()


    # CONTENT BLOCK RESPONSE

    elif isinstance(content, list):

        text_parts = []

        for block in content:

            if isinstance(block, str):

                text_parts.append(block)

            elif isinstance(block, dict):

                if block.get("type") in (
                    "text",
                    "output_text"
                ):

                    text = block.get("text")

                    if isinstance(text, str):

                        text_parts.append(text)


        combined_text = "".join(text_parts).strip()

        if combined_text:

            return combined_text


    # EMPTY RESPONSE DIAGNOSTICS

    metadata = getattr(
        response,
        "response_metadata",
        {}
    ) or {}

    additional_kwargs = getattr(
        response,
        "additional_kwargs",
        {}
    ) or {}

    usage = getattr(
        response,
        "usage_metadata",
        {}
    ) or {}

    finish_reason = metadata.get(
        "finish_reason",
        metadata.get("stop_reason")
    )


    raise InvalidLLMResponse(
        "LLM returned empty or unsupported content | "
        f"content_type={type(content).__name__} | "
        f"finish_reason={finish_reason} | "
        f"additional_keys={list(additional_kwargs.keys())} | "
        f"usage={usage}"
    )


def clean_json_text(text: str) -> str:

    text = text.strip()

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
    )

    return text.strip()


def parse_json_response(
    text: str
) -> dict:

    cleaned_text = clean_json_text(text)

    try:

        result = json.loads(cleaned_text)

    except json.JSONDecodeError as error:

        raise InvalidLLMResponse(
            f"JSON parsing failed: {error.msg} | "
            f"line={error.lineno} | "
            f"column={error.colno}"
        ) from error


    if not isinstance(result, dict):

        raise InvalidLLMResponse(
            "Expected JSON object, received "
            f"{type(result).__name__}"
        )


    return result
