<div align="center">

# AgentCV

### One workspace for better applications and stronger interview practice

Analyze a resume against a job description, create tailored application materials, practice in a live voice interview, and review the saved work later.

[![Open AgentCV](https://img.shields.io/badge/OPEN%20LIVE%20APP-AgentCV-78E4C3?style=for-the-badge&logo=vercel&logoColor=101820)](https://agent-cv-henna.vercel.app)
[![Frontend](https://img.shields.io/badge/Frontend-Vercel-111111?style=flat-square&logo=vercel)](https://agent-cv-henna.vercel.app)
[![Node API](https://img.shields.io/badge/API-Render-46E3B7?style=flat-square&logo=render)](https://agentcv-cq4i.onrender.com)
[![AI service](https://img.shields.io/badge/AI%20service-Railway-8B5CF6?style=flat-square&logo=railway)](https://creative-embrace-production-8956222d.up.railway.app/docs)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python)](https://python.org/)
[![WebRTC](https://img.shields.io/badge/Voice-WebRTC-6C5CE7)](https://webrtc.org/)

[GitHub repository](https://github.com/riteshrana12-dev/AgentCV) · [LinkedIn](https://www.linkedin.com/in/ritesh-rana12)

<br />

<img src="https://readme-typing-svg.demolab.com?font=Inter&weight=600&size=22&duration=3000&pause=1000&color=78E4C3&center=true&vCenter=true&width=820&height=44&lines=Make+your+resume+specific+to+the+role;Practice+with+a+real-time+voice+interviewer;Review+your+progress+from+one+workspace" alt="AgentCV feature tagline" />

</div>

---

## At a glance

| Resume optimization | Voice interview | Interview evaluation |
| --- | --- | --- |
| Resume and JD analysis, ATS comparison, tailored resume files, and application drafts. | WebRTC audio, adaptive questions, live transcript and session events. | Request a report from interview history; the RQ worker evaluates saved answers and returns evidence-based feedback. |

**Deployment:** the frontend is hosted on Vercel, the Node API on Render, and the FastAPI service, RQ worker, and Redis on Railway. The linked API services are for the application and are not standalone user interfaces.

## Live deployment

| Service | Deployment | Purpose |
| --- | --- | --- |
| AgentCV web app | [Open AgentCV](https://agent-cv-henna.vercel.app) | Sign in, optimize resumes, practice interviews, and review history. |
| Node API | [Open API endpoint](https://agentcv-cq4i.onrender.com) | Authenticated application API, persistence, WebRTC bridge, callbacks, and SSE. |
| FastAPI AI API | [Open API docs](https://creative-embrace-production-8956222d.up.railway.app/docs) | Resume processing endpoints, interview evaluation enqueue/status, and interview agent WebSocket endpoint. |
| Redis + RQ worker | Railway private services | Redis queues and background job processing; no public worker domain is needed. |

## Product workflows

### 1. Resume optimization

1. Upload a resume and provide the target job description.
2. Node authenticates the request, saves session data, and asks FastAPI to prepare the task.
3. FastAPI extracts resume text and queues `resume_tailoring` in Redis/RQ.
4. The worker runs the LangGraph resume pipeline: ATS evaluation, tailoring, bullet and project advice, document generation, and a second ATS evaluation.
5. Generated PDF/DOCX files go to Supabase Storage. Node validates and saves the report in PostgreSQL.
6. The browser receives progress and completion updates through server-sent events (SSE), then displays the report and old/new resume previews.

The report includes ATS scores and breakdowns, matched and missing skills, requirement analysis, formatting alerts, tailored bullets, project advice, a cover letter, a cold email, and a LinkedIn message.

### 2. Live voice interview

1. Choose the role, level, interview type, duration, resume, and job description.
2. Node creates the interview session and the AI service prepares the context.
3. The browser streams microphone audio to Node over a WebRTC media track. WebRTC data-channel messages carry transcript, state, timer, and control events.
4. Node's Werift peer forwards interview frames and context to the Python agent over an internal WebSocket.
5. PyAV decodes/resamples Opus audio, Silero VAD detects candidate speech turns, and Groq Whisper transcribes speech. The agent adapts its next question to the saved conversation.
6. Generated speech and transcript events return through Node to the browser. Node persists interview turns in PostgreSQL.

For browser refresh recovery, Node keeps a short-lived interview snapshot in Redis while PostgreSQL remains the durable source of truth. Each finalized turn is written to PostgreSQL first and then cached. A replacement AI WebSocket receives the saved turns and remaining time in its init payload; on a Redis miss, Node rebuilds the snapshot from PostgreSQL. The cache expires at the interview deadline plus a 30-minute reconnect grace period, and completed interviews remove the cache entry. The Pipecat WebSocket handler must consume the `resume_state` init field before the agent can continue from those saved turns.

**Transport distinction:** WebRTC connects the browser and Node for live media and UI events. The internal WebSocket connects Node and the Python interview agent. The browser does not send its audio to the AI provider directly.

### 3. Interview evaluation

Evaluation is a separate, user-requested step after the interview ends. The user opens the session in History and selects **Evaluate interview**. Node reads the saved session and transcript from PostgreSQL, creates a queued evaluation record, and asks FastAPI to enqueue `interview_evaluation` in Redis/RQ. The worker validates the transcript, evaluates candidate evidence, and posts a structured report to Node. Node saves the report, and SSE updates the open history page.

The report contains an overall and competency breakdown, question-level evidence and feedback, job alignment, strengths, improvement areas, and a practice roadmap. Short or incomplete interviews can produce limited coverage or insufficient evidence; they are not automatically scored as poor performance.

## Architecture

The high-level map below shows the application and live-interview paths. The diagrams that follow each zoom in on a distinct workflow or service concern. Click an image to open it at full size.

<p align="center">
  <a href="./docs/architecture-system.png"><img src="./docs/architecture-system.png" alt="AgentCV system flow showing application services, live interview transport, and shared services" width="1400" /></a>
</p>

### Resume optimization components

<p align="center">
  <a href="./docs/resume-tailoring-architecture.png"><img src="./docs/resume-tailoring-architecture.png" alt="Resume tailoring architecture showing the request queue, five LangGraph stages, Gemini fallback and validation, and result delivery" width="1400" /></a>
</p>

### Live interview components

<p align="center">
  <a href="./docs/architecture-interview-flow.png"><img src="./docs/architecture-interview-flow.png" alt="Live interview audio and event flow through WebRTC, Node Werift, internal WebSocket, and the Python agent" width="1400" /></a>
</p>

### Interview evaluation components

<p align="center">
  <a href="./docs/architecture-evaluation-flow.png"><img src="./docs/architecture-evaluation-flow.png" alt="User-triggered interview evaluation through Node, FastAPI, Redis/RQ, callback persistence, and SSE updates" width="1400" /></a>
</p>

### Model and speech fallback paths

The resume workflow diagram above shows Gemini fallback for structured resume output. This diagram focuses on the separate live-interview language, speech recognition, and speech synthesis paths.

<p align="center">
  <a href="./docs/architecture-fallback-paths.png"><img src="./docs/architecture-fallback-paths.png" alt="Separate model fallback paths for resume output, live interview text, speech recognition, and speech generation" width="1400" /></a>
</p>

### Microservices and component responsibilities

<p align="center">
  <a href="./docs/architecture-service-responsibilities.png"><img src="./docs/architecture-service-responsibilities.png" alt="Deployment boundaries and responsibilities for the frontend, Node API, FastAPI, RQ worker, and shared components" width="1400" /></a>
</p>

| Component | Responsibility | Main tools |
| --- | --- | --- |
| **Frontend** | Auth screens, resume optimizer and report, history pages, interview setup and live room. | Next.js, React, TypeScript, Zustand, Tailwind CSS, shadcn/ui |
| **Node API** | Authenticated REST endpoints, session and resume persistence, WebRTC signaling/peer bridge, Python WebSocket client, worker callbacks, and SSE endpoints. | Express, TypeScript, Werift, `ws`, Prisma |
| **FastAPI AI service** | Resume parsing and enqueue APIs, interview evaluation enqueue/status API, and real-time interview agent WebSocket endpoint. | FastAPI, Pydantic, PyAV, Silero VAD, ONNX Runtime |
| **RQ worker process** | Consumes resume and interview evaluation jobs outside request handlers; runs the resume graph or evaluator and calls Node callbacks. | Python, Redis, RQ, LangGraph |
| **Data services** | Relational application records, queued jobs, OAuth identities, and file storage. | PostgreSQL, Redis, Supabase Auth and Storage |
| **AI/speech providers** | Structured generation, live interviewer text, transcription, and synthesized speech with task-specific fallback behavior. | Gemini, Groq Whisper, Groq LLM/TTS, Edge TTS |

## Model fallback and recovery

AgentCV keeps these paths separate:

- **Resume generation and interview evaluation:** the shared `generate_json` service uses the Gemini provider and tries the configured model list in order. The default primary is `gemini-3.8-flash`; defaults for the fallback list are set in `ai_engine/.env.example`. Responses are validated against Pydantic schemas. The service classifies failures, applies model cooldowns where appropriate, and moves to the next configured model.
- **Interview evaluation transient retry:** if the full Gemini sequence fails due to overload, timeout, rate limit, provider server error, or connection failure, the RQ task retries the full sequence once after 65 seconds. If that also fails, the worker reports failure and the UI can offer a retry.
- **Live interviewer text:** the real-time agent tries the configured Groq interview model first when `GROQ_API_KEY` is set, then Gemini `gemini-3.5-flash-lite` and `gemini-2.5-flash`.
- **Speech recognition:** Groq Whisper (`whisper-large-v3-turbo`) transcribes the recognized speech. There is no alternate STT provider configured in this path.
- **Speech synthesis:** Groq TTS is attempted first; Edge TTS is the configured speech-output fallback.

The model chain reduces failures caused by an individual model being unavailable. It cannot guarantee completion if the entire configured provider is overloaded, unavailable, or out of quota.

## Background queues

AgentCV uses one Redis service with two named RQ queues:

| Queue | Work |
| --- | --- |
| `resume_tailoring` | LangGraph resume analysis, tailoring, document creation, and re-evaluation. |
| `interview_evaluation` | Post-interview transcript evaluation and report callback. |

One worker can listen to both queues and process one job at a time. Separate worker processes can be used to isolate workloads or process jobs concurrently. The worker has no public HTTP domain; it needs the same Python code and environment as the AI service, plus Redis access.

## Technology choices

| Technology | Why it is used |
| --- | --- |
| **WebRTC** | Real-time browser-to-Node media and data channel for the interview room. |
| **WebSocket** | Internal Node-to-Python transport for interview audio frames, initialization, and agent events. |
| **Redis + RQ** | Moves resume and interview evaluation work into background queues. |
| **LangGraph** | Explicit, stateful resume workflow across evaluator, tailorer, rewriter, document generator, and re-evaluator nodes. The live interview loop is not a LangGraph workflow. |
| **Pydantic** | Validates interview context and structured LLM evaluation reports before they reach persistence. |
| **Prisma + PostgreSQL** | Stores user, resume, history, interview session, transcript, and evaluation data. |
| **Supabase** | Auth provider integration and resume document storage. |
| **PyAV + Silero VAD** | Decodes/resamples WebRTC Opus and detects candidate speech turns. |
| **Gemini + Groq + Edge TTS** | Separate model and speech paths with the fallback behavior described above. |
| **Tailwind + shadcn/ui** | Reusable visual system for the application UI. |

## Repository map

```text
frontend/   Next.js application, pages, UI, history, WebRTC client
backend/    Express API, Prisma schema/migrations, auth, persistence, WebRTC bridge
ai_engine/  FastAPI API, LangGraph resume nodes, interview agent, schemas, RQ tasks
docs/       Architecture diagrams for the platform and feature workflows
```

Useful code entry points:

| Area | Files |
| --- | --- |
| Resume tailoring workflow | `ai_engine/agents/resume_tailoring/` |
| Resume tailoring graph | `ai_engine/agents/resume_tailoring/graph.py` |
| Shared structured LLM service | `ai_engine/services/llm_service/` |
| Live interview agent | `ai_engine/agents/interview_agent/` |
| Interview evaluation prompts/schema | `ai_engine/agents/interview_evaluation/prompts/`, `ai_engine/schemas/interview_evaluation_schema.py` |
| RQ queue tasks | `ai_engine/queues/worker.py` |
| Node interview history/evaluation API | `backend/src/controllers/interviewHistory.controller.ts`, `backend/src/routes/interview.route.ts` |
| Frontend evaluation report | `frontend/components/history/InterviewHistoryDetail.tsx` |

## Run locally

### Requirements

- Node.js **22 or newer**
- Python **3.12**
- PostgreSQL and Redis
- Supabase project credentials
- Gemini credentials; Groq credentials for the configured interview speech and live LLM paths

### Environment files

Copy each example file to its local counterpart and set values for your environment. Never put actual secrets in Git.

| Service | Example | Local file |
| --- | --- | --- |
| Frontend | `frontend/.env.example` | `frontend/.env.local` |
| Node API | `backend/.env.example` | `backend/.env` |
| FastAPI and RQ worker | `ai_engine/.env.example` | `ai_engine/.env` |

The services need matching configuration for the URLs and secrets they share:

- `NEXT_PUBLIC_API_URL` points the browser to the Node API.
- `FASTAPI_HOST` points Node to FastAPI.
- `NODEJS_HOST` is the Node API origin used by AI worker callbacks; in production it must be the deployed Node URL, not `localhost`.
- `WORKER_SECRET` must match between Node, FastAPI, and the RQ worker. Node sends it on internal FastAPI HTTP and WebSocket requests; keep the AI service's public routes protected by this secret even if CORS is configured.
- `REDIS_URL` must be available to the Node API, FastAPI, and the RQ worker. Node connects once at startup and needs a Redis URL reachable from its host; if Node is on Render and Redis is on Railway, use Railway's externally reachable connection URL. FastAPI and the worker on the same Railway project can use Railway's private Redis reference. Use `redis://` or `rediss://` schemes, not `http://`.
- `GEMINI_API_KEY`, `GEMINI_MODEL`, and `GEMINI_FALLBACK_MODELS` configure resume and interview model generation. `OPENROUTER_API_KEY` and `OPENROUTER_INTERVIEW_FALLBACK_MODEL` configure the live interview's optional OpenRouter fallback. `GROQ_API_KEY` enables speech transcription and TTS.

### Production scaling and health checks

- The Node WebRTC peer and signaling maps are process-local. Run one Node API instance while using this HTTP-polled signaling design. Horizontal scaling or routing a session's requests to different instances requires session affinity or moving the peer/signaling ownership to a shared routing architecture; Redis alone cannot move an active Werift peer connection.
- Configure the Node platform health check to use `/health/ready`; `/health/live` only reports that the process is running. The FastAPI service exposes the same paths, with readiness checking Redis. These checks do not prove that an RQ worker is alive, so monitor the worker process separately.
- The FastAPI service endpoints are protected by `WORKER_SECRET`; Node and AI Engine must use the same value. Prefer private service networking as an additional boundary.
- Configure the Supabase `resumes` bucket as private. Resume downloads should use the short-lived signed URLs returned by the owner-checked Node history APIs.

### Start the stack (WSL / Linux)

Run each service from the repository root in its own terminal after configuring the environment files and database/Redis:

```bash
# Terminal 1: activate the Python environment and start FastAPI
source ai_engine/venv/bin/activate
python -m uvicorn ai_engine.main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2: activate the same Python environment and consume both RQ queues
source ai_engine/venv/bin/activate
python -m rq worker resume_tailoring interview_evaluation

# Terminal 3: Node API
cd backend
npm install
npm run dev

# Terminal 4: Next.js app
cd frontend
npm install
npm run dev
```

Apply Prisma migrations to the configured database before using database-backed features:

```bash
cd backend
npx prisma migrate deploy
```

The frontend dev server normally uses `http://localhost:3000`, Node uses port `3001`, and FastAPI uses port `8000`. Use the service-specific `.env.example` files as the source of environment variable names.

## Security and data

- Keep API keys, OAuth client secrets, database URLs, Redis credentials, and worker secrets in local environment files or the hosting provider's secret manager.
- `NEXT_PUBLIC_*` values are exposed to the browser. Only put public client configuration there; keep provider secrets server-side.
- Interview transcripts and resumes may contain personal information. Configure database/storage access and retention appropriately for your deployment.
- OAuth provider client secrets belong in Supabase provider settings, not in the frontend.

## Connect

[![LinkedIn](https://img.shields.io/badge/LinkedIn-Ritesh%20Rana-0A66C2?style=for-the-badge&logo=linkedin)](https://www.linkedin.com/in/ritesh-rana12)
[![GitHub](https://img.shields.io/badge/GitHub-riteshrana12--dev-181717?style=for-the-badge&logo=github)](https://github.com/riteshrana12-dev)

## License

Internal proprietary project. All rights reserved. See [`LICENSE`](LICENSE).
