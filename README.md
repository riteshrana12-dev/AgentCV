<div align="center">

# AgentCV

### Prepare for the role. Practice the conversation. Track what improves.

AgentCV is a career-preparation workspace for resume tailoring, live voice interviews, evidence-based interview reports, and personalized learning roadmaps.

[![Open AgentCV](https://img.shields.io/badge/OPEN%20LIVE%20APP-AgentCV-d4f849?style=for-the-badge&logo=vercel&logoColor=111111)](https://agent-cv-henna.vercel.app)
[![Frontend](https://img.shields.io/badge/Frontend-Vercel-111111?style=flat-square&logo=vercel)](https://agent-cv-henna.vercel.app)
[![Node API](https://img.shields.io/badge/API-Render-46E3B7?style=flat-square&logo=render)](https://agentcv-cq4i.onrender.com)
[![AI service](https://img.shields.io/badge/AI%20service-Railway-8B5CF6?style=flat-square&logo=railway)](https://creative-embrace-production-8956222d.up.railway.app/docs)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python)](https://python.org/)
[![WebRTC](https://img.shields.io/badge/Voice-WebRTC-6C5CE7)](https://webrtc.org/)

[GitHub repository](https://github.com/riteshrana12-dev/AgentCV) · [LinkedIn](https://www.linkedin.com/in/ritesh-rana12)

</div>

---

## What AgentCV does

| Resume workspace | Interview practice | Learning and history |
| --- | --- | --- |
| Compare a resume with a job description, review role-fit evidence, and generate a tailored resume and application materials. | Practice standard role-based interviews, unlock history-driven adaptive practice after three eligible standard evaluations, or discuss a public GitHub project you select. | Review reports, track learning-plan progress, download private PDF reports, and manage saved history. |

The current product is focused on individual career preparation. Company hiring workflows and video interviews are not part of the implemented product.

## Product workflows

### Resume tailoring

1. The candidate uploads a resume and enters a job description.
2. The Node API authenticates the request and creates the resume record.
3. FastAPI prepares the work and enqueues it in Redis/RQ.
4. The worker runs a LangGraph workflow: evaluate the original resume, generate evidence-based bullet candidates and project advice, build the tailored resume using suitable verified bullets, re-evaluate that resume, and then generate the final files and application materials.
5. Resume PDFs and DOCX files are stored in Supabase Storage; the structured report is saved in PostgreSQL through Prisma.
6. The frontend receives progress through server-sent events (SSE) and displays the finished report and resume comparison.

The report includes ATS and role-fit information, requirement coverage, skills, evidence-backed experience dimensions, formatting findings, tailored bullets, project advice, and application drafts.

When a GitHub username is provided, AgentCV checks metadata for up to 20 recent public repositories, ranks them against the resume and job description, and fetches README content only for a shortlist of up to five. Resume-named projects are marked separately; GitHub-only projects can inform project advice but are not turned into personal achievement bullets.

Resume uploads accept PDF and DOCX files up to 2 MB.

### Standard voice interview

The setup accepts the role, level, interview type, duration, resume text, job description, focus areas, and optional GitHub context. The interviewer follows the selected interview type and level, asks one question at a time, and adapts follow-ups to the candidate's answers.

The browser sends microphone audio to Node over WebRTC. Node's Werift bridge connects to the Python Pipecat agent over an internal WebSocket. Candidate audio is decoded and passed through Silero VAD and Groq Whisper; Gemini generates interviewer responses, with an optional OpenRouter fallback if configured. Groq TTS speaks the response. Node persists turns in PostgreSQL and relays transcript, state, and timer events to the browser.

Before WebRTC starts, Node prepares the complete standard interview context. For a supplied GitHub username, the AI service ranks metadata from up to 20 recent public repositories and fetches README content for up to three relevant projects. The frontend waits for this preparation to finish before opening the live transport, so GitHub requests are not part of AI WebSocket startup.

The prepared context is temporarily cached in Redis with a one-hour fallback expiry. When the AI connection initializes, Node copies it into the interview recovery snapshot and removes the temporary cache entry. The recovery cache keeps the context and saved turns through the interview's duration and 30-minute reconnect grace period; completion and session deletion clean up the relevant cache entries.

### Project-focused voice interview

Project practice uses the same live WebRTC, Node, and Pipecat interview transport, with a distinct context type and prompt. The candidate enters a GitHub username and an exact public repository name. FastAPI fetches that repository's metadata, README, topics, and up to 20 recent commit summaries; this mode does not rank the account's other repositories. Node saves the prepared context in a short-lived, owner-scoped Redis entry with a 10-minute TTL, and the setup screen waits for it before offering interview start. Starting the session copies the selected project context into its new interview record and recovery cache, so a reconnect can reuse the same project context with saved turns. An optional `GITHUB_TOKEN` raises the GitHub API rate limit for context preparation.

The interviewer uses the repository description as discussion material for questions about purpose, architecture, implementation choices, trade-offs, and project evolution. README text and commit summaries are treated as unverified context: commit authorship is not taken as proof of the candidate's personal work. The candidate's answers drive follow-ups. Project interviews do not require a resume or job description.

### Adaptive learning interview

Adaptive mode does not ask the user for a new resume or job description. Node prepares its context from up to four recent, eligible **standard** interview evaluations, their question and answer turns, and completed roadmaps tied to those evaluations. The user chooses a duration and can choose a learning track. Adaptive interviews do not feed the history used to unlock or prepare later adaptive interviews.

Eligibility requires at least three completed standard interviews with completed evaluations, at least three answered questions, and at least 50% assessment coverage. Historical evidence proposes learning targets; the adaptive prompt tests those concepts with new questions and adjusts its follow-ups to the current answers.

### Interview evaluation and learning roadmap

Interview evaluation is a user-requested background task after a session ends. A six-node LangGraph workflow prepares context, evaluates questions, analyzes performance, compares adaptive progress when applicable, creates recommendations, and validates the final report. Standard, adaptive, and project evaluations select mode-specific prompts and schemas; project reports assess the candidate's answers against the selected repository context rather than a job description.

After an evaluation, the candidate can request a separate learning roadmap. Its worker builds a plan from the saved interview evidence and can search for relevant software and technology videos through the YouTube Data API. Video links open externally; AgentCV does not play them. Roadmap generation and progress updates are separate from interview evaluation.

### History, retention, and PDF reports

- Resume tailoring records, parsed resume data, and stored original or tailored resume files are retained for **15 days**. The completion time starts the period when available; creation time is the fallback.
- Standard, adaptive, and project interview sessions, turns, evaluations, and related roadmaps are retained for **30 days**. Interview completion starts the period when available; creation time is the fallback. A roadmap cannot outlive its source interview/evaluation retention window.
- A Node scheduler checks for expired records in bounded batches, removes related storage objects and database records, and attempts to cancel associated queued work. Manual deletion remains available.
- Interview evaluation and roadmap PDFs are generated on demand by authenticated, owner-checked Node endpoints. PDFs are not stored as another long-lived copy; roadmap resource URLs remain clickable.

## Architecture

The diagrams below are maintained with the implementation. Open an image for its full-size version.

### Service and deployment map

<p align="center">
  <a href="./docs/architecture-system.svg"><img src="./docs/architecture-system.svg" alt="AgentCV service map: Vercel frontend, Render Node API, Railway FastAPI and worker, Redis, PostgreSQL, and Supabase Storage" width="1200" /></a>
</p>

### Standard and adaptive interview paths

The diagram below shows the standard and adaptive flows. Project practice uses the same live interview transport with a project-specific context and evaluation path, described above.

<p align="center">
  <a href="./docs/architecture-interview-modes.svg"><img src="./docs/architecture-interview-modes.svg" alt="Standard and adaptive interview context entering the shared WebRTC, Node, Pipecat runtime and mode-aware evaluation workflow" width="1200" /></a>
</p>

### Background workflows and data lifecycle

<p align="center">
  <a href="./docs/architecture-workflows-lifecycle.svg"><img src="./docs/architecture-workflows-lifecycle.svg" alt="Resume, interview evaluation, and roadmap queues with retention windows and on-demand PDF generation" width="1200" /></a>
</p>

### Resume tailoring workflow

<p align="center">
  <a href="./docs/architecture-resume-tailoring.svg"><img src="./docs/architecture-resume-tailoring.svg" alt="Resume tailoring LangGraph workflow with verified evidence, deterministic experience scoring, asynchronous report delivery, and generated files" width="1200" /></a>
</p>

## Main components

| Component | Responsibility | Technologies |
| --- | --- | --- |
| Frontend | Authenticated workspace, resume reports, interview setup and live room, history, roadmaps, and PDF downloads. | Next.js, React, TypeScript, Zustand, Tailwind CSS, shadcn/ui |
| Node API | Authenticated REST API, persistence, WebRTC signaling and Werift peer bridge, AI WebSocket client, worker callbacks, SSE, PDF generation, and retention scheduler. | Express, TypeScript, Prisma, Werift, `ws`, PDFKit |
| AI API | Resume preparation, interview WebSocket, and enqueue/status endpoints for background work. | FastAPI, Pydantic, Pipecat |
| RQ worker | Runs resume tailoring, standard/adaptive/project interview evaluations, and roadmap generation. | Python, Redis, RQ, LangGraph |
| Data services | User identity, relational data, private resume files, recovery cache, and queues. | Supabase Auth, PostgreSQL, Supabase Storage, Redis |
| Model and speech services | Structured resume/evaluation/roadmap generation and live speech interview. | Gemini, optional OpenRouter fallback, Groq Whisper, Groq TTS, YouTube Data API |

### Queue names

| Queue | Work |
| --- | --- |
| `resume_tailoring` | Resume analysis, tailoring, application materials, and re-evaluation. |
| `interview_evaluation` | Standard, adaptive, or project interview report generation. |
| `roadmap_generation` | Personalized roadmap generation and optional video-resource lookup. |

The RQ worker must run the same AI Engine code and have access to the same Redis instance as FastAPI. It does not need a public HTTP domain.

## Model and speech behavior

- Resume and evaluation structured output uses the configured Gemini model list. Responses are validated against Pydantic schemas; provider failures or invalid output advance through configured Gemini fallbacks. Interview evaluation also retries the queued job once for selected transient provider failures.
- The live interviewer uses Gemini first. If it fails before producing response text and `OPENROUTER_API_KEY` is configured, the agent attempts `OPENROUTER_INTERVIEW_FALLBACK_MODEL`. Without that key, there is no OpenRouter fallback.
- Live speech recognition uses Groq Whisper. Live speech synthesis uses Groq TTS; Edge TTS is not currently part of the live interview path.
- Roadmap video search is optional and requires `YOUTUBE_DATA_API_KEY`. Failure to find videos does not prevent the learning plan from being saved.

Fallbacks reduce dependence on a single model request; they cannot guarantee success when every configured provider is unavailable or over quota.

## Repository layout

```text
frontend/   Next.js app and browser WebRTC client
backend/    Express API, Prisma schema/migrations, persistence, WebRTC bridge
ai_engine/  FastAPI, interview agent/evaluation, resume and roadmap agents, RQ tasks
docs/       Architecture diagrams and workflow visuals
```

Useful entry points:

| Area | Location |
| --- | --- |
| Resume LangGraph | `ai_engine/agents/resume_tailoring/` |
| Live interview prompts and Pipecat runtime | `ai_engine/agents/interview_agent/` |
| Interview evaluation LangGraph | `ai_engine/agents/interview_evaluation/` |
| Roadmap agent and YouTube search | `ai_engine/agents/roadmap_agent/` |
| RQ jobs and queue definitions | `ai_engine/queues/worker.py` |
| Retention and PDF services | `backend/src/services/dataRetention.service.ts`, `backend/src/services/reportPdf.service.ts` |
| Express routes and controllers | `backend/src/routes/`, `backend/src/controllers/` |
| Prisma data model | `backend/prisma/schema.prisma` |

## Run locally

### Requirements

- Node.js 22 or newer
- Python 3.12
- PostgreSQL and Redis
- Supabase project credentials
- Gemini credentials; Groq credentials for live interview STT/TTS
- Optional: OpenRouter credentials for live interviewer fallback and YouTube Data API credentials for roadmap videos

### Environment files

Copy the examples and set values locally. Do not commit secrets.

| Service | Example | Local file |
| --- | --- | --- |
| Frontend | `frontend/.env.example` | `frontend/.env.local` |
| Node API | `backend/.env.example` | `backend/.env` |
| FastAPI and RQ worker | `ai_engine/.env.example` | `ai_engine/.env` |

Important shared settings:

- `NEXT_PUBLIC_API_URL` points the browser to Node.
- `FASTAPI_HOST` points Node to FastAPI; `NODEJS_HOST` is the callback origin used by AI jobs.
- `WORKER_SECRET` must match between Node and the AI service/worker.
- `REDIS_URL` must be reachable from Node, FastAPI, and the worker. Use `redis://` or `rediss://`; for services on different hosts, use the Redis provider's external connection URL where needed.
- `GEMINI_API_KEY` and the Gemini model settings configure structured generation. `GROQ_API_KEY` is required for live interview STT/TTS. `OPENROUTER_API_KEY` enables the optional live interviewer fallback. `YOUTUBE_DATA_API_KEY` enables roadmap video search.

### Start the stack

Run each process in its own terminal. The commands below use PowerShell from the repository root.

```powershell
# Terminal 1: FastAPI
Set-Location ai_engine
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Set-Location ..
python -m uvicorn ai_engine.main:app --reload --host 0.0.0.0 --port 8000
```

```powershell
# Terminal 2: RQ worker (activate the same AI Engine environment first)
Set-Location ai_engine
.\.venv\Scripts\Activate.ps1
Set-Location ..
python -m rq worker resume_tailoring interview_evaluation roadmap_generation
```

```powershell
# Terminal 3: Node API
Set-Location backend
npm install
npm run dev
```

```powershell
# Terminal 4: Next.js frontend
Set-Location frontend
npm install
npm run dev
```

Apply pending Prisma migrations before using database-backed features:

```powershell
Set-Location backend
npx prisma migrate deploy
```

For Linux/WSL, activate the virtual environment with `source ai_engine/.venv/bin/activate` and use the same Python module commands.

### Deployment notes

- The current deployment links above point to Vercel (frontend), Render (Node API), and Railway (AI API, worker, and Redis).
- Node's active Werift peer/signaling state is process-local. Keep a session's live requests on the same Node process; Redis recovery data does not transfer an active peer between Node instances.
- `/health/live` reports process liveness. `/health/ready` checks the required Redis dependency. Monitor the RQ worker separately.
- Protect AI service routes with `WORKER_SECRET` and keep Supabase resume storage private. Node history endpoints enforce ownership and return short-lived file links when needed.
- The reconnect path can create a replacement browser/Node peer and restore saved transcript/timer data. The AI WebSocket currently validates the new interview context but does not restore the saved conversation turns into Pipecat's LLM context, so a refresh should not be documented as full question-by-question agent-memory recovery.

## Security and data handling

- Keep provider keys, OAuth secrets, database credentials, Redis URLs, and worker secrets in environment variables or the host's secret manager.
- `NEXT_PUBLIC_*` variables are exposed to the browser; do not put provider secrets there.
- Resume text, interview context, and transcripts can contain personal information. The retention windows above apply to stored records and associated resume files; PDFs are created on request and not retained as separate report files.

## Connect

[![LinkedIn](https://img.shields.io/badge/LinkedIn-Ritesh%20Rana-0A66C2?style=for-the-badge&logo=linkedin)](https://www.linkedin.com/in/ritesh-rana12)
[![GitHub](https://img.shields.io/badge/GitHub-riteshrana12--dev-181717?style=for-the-badge&logo=github)](https://github.com/riteshrana12-dev)

## License

Internal proprietary project. All rights reserved. See [`LICENSE`](LICENSE).
