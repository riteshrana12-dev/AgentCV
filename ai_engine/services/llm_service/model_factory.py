from functools import lru_cache

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI

from .config import PROVIDERS, LLM_TIMEOUT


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
        "max_retries": 0
    }


    # GEMINI

    if provider == "gemini":

        if config["model"] == "gemini-3.5-flash-lite":

            common_config.pop("temperature", None)

        return ChatGoogleGenerativeAI(
            **common_config
        )


    # GROQ

    elif provider == "groq":

        return ChatGroq(
            **common_config
        )


    # OPENROUTER

    elif provider == "openrouter":

        return ChatOpenAI(
            **common_config,
            base_url=config["base_url"]
        )


    # CLOUDFLARE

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
        f"Unsupported provider: {provider}"
    )