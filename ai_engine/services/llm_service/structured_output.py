import json
import logging

from pydantic import BaseModel, ValidationError

from .exceptions import InvalidLLMResponse

from .response_parser import (
    extract_response_text,
    parse_json_response
)


logger = logging.getLogger(__name__)


def configure_json_model(
    model,
    provider: str
):

    if provider == "gemini":

        return model.bind(
            response_mime_type="application/json"
        )

    return model


def log_response_metadata(
    response,
    provider: str,
    operation: str
):

    metadata = getattr(
        response,
        "response_metadata",
        {}
    ) or {}

    usage = getattr(
        response,
        "usage_metadata",
        {}
    ) or {}

    logger.info(
        "LLM response metadata | "
        "operation=%s | provider=%s | "
        "finish_reason=%s | usage=%s",
        operation,
        provider,
        metadata.get(
            "finish_reason",
            metadata.get("stop_reason")
        ),
        usage
    )


def validate_schema(
    result: dict,
    schema: type[BaseModel]
) -> dict:

    try:

        return schema.model_validate(
            result
        ).model_dump(mode="json")

    except ValidationError as error:

        details = [
            {
                "field": item["loc"],
                "type": item["type"]
            }
            for item in error.errors(include_input=False)
        ]

        raise InvalidLLMResponse(
            f"Schema validation failed: {details}"
        ) from None


# STANDARD JSON GENERATION

def invoke_json_model(
    model,
    prompt: str,
    provider: str,
    operation: str,
    schema: type[BaseModel]
) -> dict:

    json_model = configure_json_model(
        model,
        provider
    )


    schema_text = json.dumps(
        schema.model_json_schema(),
        ensure_ascii=False
    )

    prompt = (
        prompt
        + "\n\nOUTPUT CONTRACT:\n"
        + "Return one JSON object conforming "
          "to the following schema:\n"
        + schema_text
        + "\nDo not return Markdown or "
          "additional commentary."
    )


    response = json_model.invoke(prompt)


    log_response_metadata(
        response,
        provider,
        operation
    )


    response_text = extract_response_text(
        response
    )


    result = parse_json_response(response_text)

    return validate_schema(result, schema)


# GENERATION ROUTER

def invoke_model(
    model,
    provider: str,
    model_name: str,
    prompt: str,
    operation: str,
    schema: type[BaseModel]
) -> dict:
    logger.info(
        "Using standard JSON generation | "
        "provider=%s | operation=%s",
        provider,
        operation
    )


    return invoke_json_model(
        model=model,
        prompt=prompt,
        provider=provider,
        operation=operation,
        schema=schema
    )
