import logging
import os

from dotenv import load_dotenv

logging.basicConfig(level=logging.INFO)

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from ai_engine.agents.resume_tailoring.routers import resume_route
from ai_engine.agents.interview_evaluation.routers.interview_route import (
    router as interview_evaluation_router,
)
from ai_engine.agents.roadmap_agent.routers.roadmap_route import (
    router as learning_roadmap_router,
)
from ai_engine.agents.interview_agent.routers.session_route import (
    router as interview_route_router,
)
from ai_engine.agents.interview_agent.routers.project_context_route import (
    router as project_context_router,
)
from ai_engine.agents.interview_agent.router import router as interview_agent_router
from ai_engine.queues.worker import redis_conn
app = FastAPI()


@app.get("/health/live", include_in_schema=False)
async def health_live():
    return {"status": "ok"}


@app.get("/health/ready", include_in_schema=False)
def health_ready():
    try:
        redis_conn.ping()
    except Exception as error:
        raise HTTPException(status_code=503, detail="Redis is not ready.") from error
    return {"status": "ready"}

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
app.include_router(project_context_router)
app.include_router(interview_evaluation_router)
app.include_router(learning_roadmap_router)
app.include_router(interview_agent_router)
