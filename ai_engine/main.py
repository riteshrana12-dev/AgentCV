import logging
import os
import asyncio
import time
from contextlib import asynccontextmanager

from dotenv import load_dotenv

logging.basicConfig(level=logging.INFO)

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from ai_engine.routers import resume_route
from ai_engine.routers.interview_route import router as interview_evaluation_router
from ai_engine.routers.session_route import router as interview_route_router
from ai_engine.agents.interview_agent.kokoro_runtime import create_kokoro_tts_service
from ai_engine.agents.interview_agent.router import router as interview_agent_router


@asynccontextmanager
async def lifespan(_app):
    warm_started = time.monotonic()
    try:
        # Download/cache the model files and build the bounded ONNX session
        # before a candidate starts an interview.
        await asyncio.to_thread(create_kokoro_tts_service)
        logging.info(
            "Kokoro TTS warmed and ready in %.1f seconds",
            time.monotonic() - warm_started,
        )
    except Exception:
        # Keep non-interview endpoints available if TTS cannot warm; the
        # interview route will report an ordinary startup error on use.
        logging.exception("Could not warm Kokoro TTS during application startup")
    yield


app = FastAPI(lifespan=lifespan)

cors_origins = [
    *os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001",
    ).split(","),
    os.getenv("FRONTEND_ORIGIN", ""),
    os.getenv("NODEJS_HOST", ""),
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip().rstrip("/") for origin in cors_origins if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(resume_route.router)
app.include_router(interview_route_router)
app.include_router(interview_evaluation_router)
app.include_router(interview_agent_router)
