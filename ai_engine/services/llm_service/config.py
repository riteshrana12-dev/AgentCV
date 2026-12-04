import os

from pathlib import Path
from dotenv import load_dotenv

load_dotenv(dotenv_path=Path(__file__).resolve().parents[2] /".env")

LLM_TIMEOUT = int(os.getenv("LLM_TIMEOUT", "45"))

LLM_COOLDOWN = int(os.getenv("LLM_COOLDOWN", "60"))

PROVIDER_ORDER = [
    provider.strip().lower()
    for provider in os.getenv("LLM_PROVIDER_ORDER","gemini,groq,openrouter,cloudflare").split(",")
    if provider.strip()
]

PROVIDERS = {

    "gemini": {
        "api_key": os.getenv("GEMINI_API_KEY"),
        "model": os.getenv("GEMINI_MODEL")
    },

    "groq": {
        "api_key": os.getenv("GROQ_API_KEY"),
        "model": os.getenv("GROQ_MODEL")
    },

    "openrouter": {
        "api_key": os.getenv("OPENROUTER_API_KEY"),
        "model": os.getenv("OPENROUTER_MODEL"),
        "base_url": os.getenv(
            "OPENROUTER_BASE_URL",
            "https://openrouter.ai/api/v1"
        )
    },

    "cloudflare": {
        "api_key": os.getenv("CLOUDFLARE_API_KEY"),
        "model": os.getenv("CLOUDFLARE_MODEL"),
        "account_id": os.getenv("CLOUDFLARE_ACCOUNT_ID")
    }
}

def is_provider_configured(provider: str) -> bool:

    config = PROVIDERS.get(provider)

    if not config:
        return False

    if not config.get("api_key"):
        return False

    if not config.get("model"):
        return False

    if provider == "cloudflare":
        return bool(config.get("account_id"))

    return True