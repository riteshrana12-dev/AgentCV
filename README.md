# AgentCV

<div align="center">

### Your AI workspace for stronger applications and interview practice

Tailor a resume to a role, review the ATS analysis, prepare with a voice-based mock interview, and revisit saved application work in one place.

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-149eca?logo=react)
![Node.js](https://img.shields.io/badge/Node.js-22%2B-43853d?logo=nodedotjs)
![Python](https://img.shields.io/badge/Python-FastAPI-3776ab?logo=python)
![WebRTC](https://img.shields.io/badge/Voice-WebRTC-6c5ce7)
![Status](https://img.shields.io/badge/Status-Deployment%20in%20progress-f0a33a)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Connect-0A66C2?logo=linkedin)](https://www.linkedin.com/in/ritesh-rana12)

<br>

<img src="https://readme-typing-svg.demolab.com?font=Inter&weight=600&size=23&duration=2800&pause=900&color=7DDCFF&center=true&vCenter=true&width=820&height=48&lines=Tailor+your+resume+for+the+role;Practice+with+a+real-time+voice+interviewer;Keep+your+career+prep+in+one+workspace" alt="Animated AgentCV feature tagline" />

</div>

---

> **Project status:** Deployment is in progress. The core resume and voice interview workflows are being prepared while interview evaluation reports and stronger runtime resilience are under development.

## What AgentCV does

AgentCV brings two career workflows together:

| Workspace | What you can do |
| --- | --- |
| **Resume optimizer** | Upload a resume and job description, review ATS and skill analysis, generate a tailored resume, and create role-specific application messages. |
| **Mock interview** | Set the role, interview style, level, and duration, then practice with a voice-based interviewer grounded in your resume and the job description. |
| **History** | Return to saved resume analyses and review the generated documents and recommendations. |

### Resume workflow

The resume pipeline combines deterministic checks with language-model analysis. It extracts text from PDF and Word documents, compares the resume with the target job description, and returns ATS scores, matched and missing skills, evidence, formatting alerts, and recommendations. It can also produce tailored resume content, PDF/DOCX documents, a cover letter, a cold email, and a LinkedIn message.

Resume work runs asynchronously: the Python service queues longer jobs in Redis/RQ, and the worker sends the completed result to the Node API. Generated documents and uploaded files use Supabase Storage; report data is saved in PostgreSQL and can be reviewed later.

### Voice interview workflow

The browser captures microphone audio as a WebRTC media track. WebRTC carries the live media between the browser and the Node peer. Interview state, transcript updates, timers, and other UI events travel over the WebRTC data channel. Node relays the session to the Python interview agent over an internal WebSocket connection.

The AI service decodes incoming Opus audio, resamples it for speech processing, uses Silero VAD to detect speech turns, and sends audio to Groq Whisper for transcription. The interviewer uses the supplied resume and job context to ask adaptive questions. Generated speech uses Groq TTS when configured, with Edge TTS as a speech-output fallback.

<p align="center">
  <img src="./docs/architecture.svg" alt="Detailed AgentCV architecture split into the resume workflow, interview workflow, shared tools, and service responsibilities" width="100%" />
</p>

## Feature-level architecture diagrams

The system overview above shows how the services connect. These diagrams break the product down by feature and show the components and handoffs inside each workflow.

### Resume optimization

Follow the upload from the Next.js form through the Express API, FastAPI, Redis/RQ, and the LangGraph nodes. The completion path shows where reports and generated files are stored and how the UI learns that processing is finished.

<p align="center">
  <a href="./docs/architecture-resume.svg"><img src="./docs/architecture-resume.svg" alt="Resume optimization components: upload UI, Node API, FastAPI, Redis and RQ worker, LangGraph pipeline, callbacks, storage, and report UI" width="100%" /></a>
</p>
<p align="center"><a href="./docs/architecture-resume.svg">Open the resume architecture full size</a></p>

### Live interview

The interview diagram separates session setup from the real-time turn loop and labels the browser-to-Node WebRTC path, the Node-to-Python WebSocket bridge, speech processing, model fallbacks, and the return path to the candidate.

<p align="center">
  <a href="./docs/architecture-interview.svg"><img src="./docs/architecture-interview.svg" alt="Live interview components: setup API, WebRTC browser audio, Node peer bridge, Python agent, VAD, Whisper, LLM, TTS, transcript events, and persistence" width="100%" /></a>
</p>
<p align="center"><a href="./docs/architecture-interview.svg">Open the interview architecture full size</a></p>

### Shared tools and service responsibilities

This diagram shows what each infrastructure tool does and the boundary between the Next.js app, Node API, FastAPI AI API, and background RQ worker.

<p align="center">
  <a href="./docs/architecture-platform.svg"><img src="./docs/architecture-platform.svg" alt="Shared platform tools and responsibilities of the frontend, Node API, Python AI API, and Python RQ worker" width="100%" /></a>
</p>
<p align="center"><a href="./docs/architecture-platform.svg">Open the platform architecture full size</a></p>

## Component-by-component walkthrough

### Resume optimization components

1. **Frontend:** collects the resume and job description, shows processing progress, renders the comparison/report, and opens saved history.
2. **Node API:** authenticates the request, stores the original resume, creates the database record, and asks the Python API to start processing.
3. **Python resume API:** reads file bytes from storage, extracts PDF/DOCX text, parses the job description, and enqueues the tailoring task.
4. **Redis + RQ:** holds the task so multi-step model work can run outside the user's HTTP request.
5. **RQ worker + LangGraph:** processes shared resume state through ATS evaluation, resume tailoring, evidence-aware bullet/project recommendations, document generation, and a final ATS re-evaluation.
6. **Callback + storage:** the worker uploads PDF/DOCX files to Supabase Storage and posts the structured result to Node. Node validates and saves analysis and suggestions in PostgreSQL.
7. **Results UI:** server-sent events (SSE) notify the browser when the report is ready; history routes fetch saved reports later.

### Interview components

1. **Session setup:** the frontend submits the candidate's resume, job description, role, interview type, difficulty, and duration to the authenticated Node API.
2. **Session preparation:** Node creates the session, and FastAPI extracts the resume and job-description text for the interview context.
3. **Browser-to-Node media:** the browser captures microphone audio and connects to Node using a WebRTC media track. REST endpoints exchange WebRTC signaling; the WebRTC data channel carries transcript, state, timer, and control events.
4. **Node-to-agent bridge:** the Node WebRTC peer forwards framed audio and events to the Python interview agent over an internal WebSocket. Node also persists the transcript turns and session status.
5. **Speech and turn handling:** PyAV decodes and resamples Opus audio; Silero VAD detects speech and turn completion; Groq Whisper transcribes candidate speech.
6. **Interviewer response:** the interview agent uses the shared interview prompt and session context to plan questions and follow-ups. It sends transcript text and generated speech back through Node to the browser.

The live interview uses its own asynchronous session/turn orchestrator. **LangGraph is used for the resume pipeline, not for the live interview loop.**

## Tools and why they are used

| Tool | What it does in AgentCV |
| --- | --- |
| **LangGraph** | Connects the resume evaluator, rewriter, generator, and re-evaluator into an explicit stateful workflow. |
| **Redis + RQ** | Queues resume tailoring tasks and runs them in a worker process instead of blocking an API request. |
| **spaCy + RapidFuzz** | Supplies deterministic resume/JD keyword and formatting signals that complement LLM analysis. |
| **PyAV + Silero VAD + ONNX Runtime** | Decodes/resamples interview audio and detects candidate speech turns locally in the AI service. |
| **Groq Whisper** | Converts completed/interim candidate audio segments into transcript text. |
| **Groq + Gemini** | Generates interview questions and responses; the interview LLM path can fall back from Groq to Gemini. |
| **Groq TTS + Edge TTS** | Generates agent speech, with Edge TTS as a fallback when Groq speech generation fails. |
| **WebRTC + Werift** | Carries browser interview audio and data-channel events to/from the Node peer. |
| **WebSocket (`ws`)** | Bridges the Node peer to the Python interview agent for audio frames and agent events. |
| **Prisma + PostgreSQL** | Stores user, resume, report, session, and interview-turn records. |
| **Supabase Auth + Storage** | Provides social identity integration and stores original and generated resume files. |
| **Next.js + React + TypeScript** | Builds the typed browser application and its pages and client workflows. |
| **Tailwind CSS + shadcn/ui + Base UI** | Provides reusable, accessible interface primitives and consistent styling. |
| **Zustand** | Shares authentication, interview setup, and resume workflow state between frontend components. |
| **Recharts + docx-preview + Sonner** | Visualizes report data, previews generated Word documents, and shows UI notifications. |

## Microservices and service boundaries

| Service | Responsibilities |
| --- | --- |
| **Next.js frontend** | Renders authentication, resume optimization/history, interview setup, and the live interview room. Owns browser-side WebRTC, microphone controls, transcript display, and timers. |
| **Node.js / Express API** | Handles authenticated REST APIs, uploads and session creation, WebRTC signaling, the Werift peer bridge, Python WebSocket connection, worker callbacks, and persistence through Prisma. |
| **Python / FastAPI AI API** | Exposes resume and interview endpoints. Parses documents and job descriptions, enqueues resume work, and runs the real-time interview agent endpoint. |
| **Python RQ worker** | A separate background process that consumes Redis resume jobs, runs the LangGraph pipeline, uploads generated documents, and calls the Node callback endpoint. |
| **Managed platform services** | PostgreSQL stores relational records; Redis backs the job queue; Supabase provides auth and file storage; Groq, Gemini, and Edge TTS provide model and speech capabilities. |

## Repository layout

```text
frontend/   Next.js application, UI components, interview client, and resume history
backend/    Express API, Prisma schema, auth, resume endpoints, and WebRTC bridge
ai_engine/  FastAPI service, resume graph, interview agent, speech, and background worker
```

## Run locally

### Requirements

- Node.js **22 or newer**
- Python **3.12**
- PostgreSQL and Redis
- Supabase project credentials
- A model provider key for the workflows you want to run (Gemini and/or Groq)

### Configure environment

Use the example files as a guide and create local environment files. Keep credentials out of Git.

| Service | Template | Local file |
| --- | --- | --- |
| Frontend | `frontend/.env.example` | `frontend/.env.local` |
| Node API | `backend/.env.example` | `backend/.env` |
| AI service and worker | `ai_engine/.env.example` | `ai_engine/.env` |

Set the database, Redis, Supabase, frontend/API origins, and AI provider values required by your environment. For a non-local setup, configure the backend's AI service URL and the frontend API URL to point at the deployed services.

### Start the services

Run each service in its own terminal from the repository root (or adjust paths for your shell):

```powershell
# Terminal 1: Python AI API
.\ai_engine\venv\Scripts\Activate.ps1
python -m uvicorn ai_engine.main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2: resume background worker
.\ai_engine\venv\Scripts\Activate.ps1
rq worker resume_tailoring

# Terminal 3: Node API
cd backend
npm install
npm run dev

# Terminal 4: Next.js frontend
cd frontend
npm install
npm run dev
```

Apply the Prisma migrations for your database before using database-backed features. The frontend development server defaults to `http://localhost:3000`; the Node API defaults to port `3001`, and the AI API defaults to port `8000`.

## Current capabilities and work in progress

### Available in the project

- Email/password and Google/GitHub sign-in flows.
- Resume upload and job-description-based tailoring.
- ATS scores, skill matching, recommendations, generated application content, and PDF/DOCX links.
- Saved resume analysis history and report views.
- Configurable mock interview setup and real-time voice conversation over WebRTC.
- Live interview state, transcript, and timer events through the WebRTC data channel.
- Per-session interview turns persisted for later use.
- LLM and speech-provider fallback paths for selected interview services.

### In progress and planned

- **Deployment is in progress.** Hosting configuration, production environment values, and service connectivity are being finalized.
- **Interview evaluation report:** produce a post-interview summary with competency scores, evidence from the transcript, strengths, improvement areas, and actionable practice recommendations. This report is not yet presented as a completed feature.
- **Resilient agent/provider failover:** expand the existing provider fallback paths into a clearer recovery strategy for model/API outages, including bounded retries, timeouts, and a user-friendly session recovery path.
- **Interview quality controls:** validate report consistency against the transcript and avoid scoring unsupported claims.
- **Operational readiness:** add automated flow coverage, structured monitoring, rate limits, and deployment health checks before production use.
- **Candidate controls:** consider transcript export, session deletion, and clear retention settings for interview data.

## Security and data

- Keep API secrets in local environment files or the hosting provider's secret manager. Never commit actual `.env` files.
- Resume and interview data can contain personal information. Configure storage access, retention, and production database permissions for your deployment.
- OAuth provider secrets belong in Supabase provider settings; only public client configuration belongs in the frontend.

## License

Internal proprietary project. All rights reserved. See [`LICENSE`](LICENSE).

## Connect

[![LinkedIn profile](https://img.shields.io/badge/LinkedIn-Ritesh%20Rana-0A66C2?style=for-the-badge&logo=linkedin)](https://www.linkedin.com/in/ritesh-rana12)
