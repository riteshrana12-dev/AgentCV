import json
import logging

from pydantic import BaseModel, ValidationError

from langchain_core.exceptions import OutputParserException

from .exceptions import InvalidLLMResponse

from .response_parser import (
    extract_response_text,
    parse_json_response
)


logger = logging.getLogger(__name__)


GROQ_STRICT_MODELS = {
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b"
}


def supports_strict_output(
    provider: str,
    model_name: str
) -> bool:

    return (
        provider == "groq"
        and model_name in GROQ_STRICT_MODELS
    )


def configure_json_model(
    model,
    provider: str
):

    if provider == "gemini":

        return model.bind(
            response_mime_type="application/json"
        )

    elif provider == "groq":

        return model.bind(
            response_format={
                "type": "json_object"
            }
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


# NATIVE STRUCTURED OUTPUT

def invoke_structured_model(
    model,
    prompt: str,
    schema: type[BaseModel],
    provider: str,
    operation: str
) -> dict:

    structured_model = model.with_structured_output(
        schema,
        method="json_schema",
        strict=True,
        include_raw=True
    )

    try:

        output = structured_model.invoke(prompt)

    except (
        ValidationError,
        OutputParserException
    ) as error:

        raise InvalidLLMResponse(
            "Native structured output parsing failed"
        ) from error


    raw_response = output.get("raw")

    if raw_response is not None:

        log_response_metadata(
            raw_response,
            provider,
            operation
        )


    parsing_error = output.get("parsing_error")

    if parsing_error is not None:

        raise InvalidLLMResponse(
            "Structured output parsing failed: "
            f"{type(parsing_error).__name__}"
        ) from parsing_error


    parsed = output.get("parsed")

    if parsed is None:

        raise InvalidLLMResponse(
            "Structured output returned no parsed result"
        )


    if isinstance(parsed, BaseModel):

        return parsed.model_dump(mode="json")


    if isinstance(parsed, dict):

        return validate_schema(
            parsed,
            schema
        )


    raise InvalidLLMResponse(
        "Unexpected structured output type: "
        f"{type(parsed).__name__}"
    )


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

    if supports_strict_output(
            provider,
            model_name
        ):

        logger.info(
            "Using native structured output | "
            "provider=%s | operation=%s",
            provider,
            operation
        )

        return invoke_structured_model(
            model=model,
            prompt=prompt,
            schema=schema,
            provider=provider,
            operation=operation
        )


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
