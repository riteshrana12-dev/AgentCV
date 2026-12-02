# ⚡ ATS Optimization Engine (`ai-engine`)

> **Work In Progress** 🚧  
> _This microservice is currently under active development and testing. Core workflows, schemas, and node logic are continuously being optimized for production deployment._

---

## 📌 Project Overview

The **ATS Optimization Engine** is an asynchronous, high-performance AI microservice designed to evaluate, optimize, and generate job application packages. Built on **FastAPI**, **LangGraph**, and **Gemini 2.5 Flash**, the system accepts candidate resumes alongside target job descriptions to produce tailored resume bullets, skill gap analyses, outreach collateral, and interactive interview preparation workflows.

To ensure production scalability and security, all incoming document files (`.pdf`, `.docx`, `.doc`) are processed entirely **in-memory** from cloud storage, avoiding local disk writes and transient file artifacts.

---

## 🔑 Key Capabilities

- **In-Memory Byte Processing**: Directly reads and parses document buffers retrieved from Supabase Storage without writing files to local disk storage.
- **Hybrid ATS Evaluation**: Combines deterministic natural language processing (`spaCy`, `rapidfuzz`) for exact keyword and formatting extraction with **Gemini 2.5 Flash** for deep semantic resume-to-JD matching.
- **3-Node Agentic Pipeline**:
  - **Node 1 (Evaluator)**: Performs requirement extraction, missing skill identification, and calculates a multi-factor composite ATS score.
  - **Node 2 (Rewriter)**: Tailors bullet points without hallucinating candidate details, incorporating live candidate GitHub repository analysis for technical skill alignment.
  - **Node 3 (Generator)**: Produces job-specific cover letters, cold emails, and LinkedIn outreach messages while streaming newly formatted DOCX and PDF resume files back to cloud storage.
- **Targeted Interview Agent**: Dynamically generates tailored technical, behavioral, and gap-focused interview questions derived directly from the evaluation node's output.
- **Asynchronous Task Architecture**: Offloads heavy LLM and graph execution to a dedicated **Redis RQ** worker queue, returning results asynchronously via webhooks.
- **Stateless Authentication**: Validates Google OAuth ID tokens directly via `google-auth` for secure, stateless service-to-service communication.

---

## 🎯 Interview Agent Integration

Beyond static document generation, the system features an **Interview Agent** designed to prepare candidates for real-world screening calls:

- **Gap-Targeted Questions**: Analyzes the candidate's `truly_missing` and `partially_supported` skills to formulate technical probing questions standard interviewers will likely ask.
- **Behavioral & STAR Preparation**: Generates scenario-based questions built around the candidate's verified `experience_evidence` to help frame responses using the STAR method.
- **JD-Specific Technical Deep-Dives**: Extracts core architectural and tool-specific requirements from the Job Description to simulate role-specific technical rounds.
- **Constructive Feedback & Scoring**: Evaluates candidate mock responses, pinpointing weak explanations, technical inaccuracies, or areas needing stronger evidence.

---

## 🛠 Tech Stack

- **Framework**: FastAPI (Python 3.11+)
- **Agentic Orchestration**: LangGraph, LangChain Core
- **Language Model**: Google GenAI SDK (`gemini-2.5-flash`)
- **NLP & Text Normalization**: spaCy, RapidFuzz
- **Background Processing**: Redis, Redis RQ
- **Cloud Storage & Auth**: Supabase Storage (`supabase-py`), Google OAuth (`google-auth`)
- **Document Exporting**: `python-docx`, ReportLab

---

## 📋 Active Development Roadmap

- [x] In-memory PDF/DOCX byte extraction and line normalization pipeline
- [x] Deterministic spaCy keyword engine + LLM evaluation node
- [x] 3-Node sequential LangGraph workflow execution engine
- [x] Background job processing queue with Redis RQ & webhooks
- [x] Direct binary document export (PDF/DOCX) to Supabase Storage
- [ ] Interview Agent workflow integration and interactive session state
- [ ] Comprehensive unit and integration test suite for agent state transitions
- [ ] API rate-limiting middleware and enhanced request validation
- [ ] Memory optimization for spaCy NLP pipelines under high concurrent load

---

## 📄 License

Internal Proprietary — All rights reserved.

source venv/bin/activate
uvicorn ai_engine.main:app --reload --host 0.0.0.0 --port 8000

rq worker resume_tailoring

File "/usr/lib/python3.12/asyncio/base*events.py", line 687, in run_until_complete
return future.result()
^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/langgraph/pregel/main.py", line 4090, in ainvoke
async for chunk in self.astream(
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/langgraph/pregel/main.py", line 3440, in astream
async for * in runner.atick(
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/langgraph/pregel/\_runner.py", line 396, in atick
await arun_with_retry(
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/langgraph/pregel/\_retry.py", line 744, in arun_with_retry
return await task.proc.ainvoke(task.input, config)
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/langgraph/\_internal/\_runnable.py", line 756, in ainvoke
input = await asyncio.create_task(
^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/langgraph/\_internal/\_runnable.py", line 522, in ainvoke
ret = await self.afunc(*args, \*\*kwargs)
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/langchain_core/runnables/config.py", line 707, in run_in_executor
return await asyncio.get_running_loop().run_in_executor(
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/usr/lib/python3.12/concurrent/futures/thread.py", line 58, in run
result = self.fn(*self.args, **self.kwargs)
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/langchain_core/runnables/config.py", line 698, in wrapper
return func(\*args, **kwargs)
^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/agents/nodes/tailor_resume.py", line 50, in tailor_resume_node
response = client.models.generate_content(
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/google/genai/models.py", line 6270, in generate_content
response = self.\_generate_content(
^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/google/genai/models.py", line 4707, in \_generate_content
response = self.\_api_client.request(
^^^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/google/genai/\_api_client.py", line 1747, in request
response = self.\_request(http_request, http_options, stream=False)
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/google/genai/\_api_client.py", line 1534, in \_request
return self.\_retry(self.\_request_once, http_request, stream) # type: ignore[no-any-return]
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/tenacity/**init**.py", line 470, in **call**
do = self.iter(retry_state=retry_state)
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/tenacity/**init**.py", line 371, in iter
result = action(retry_state)
^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/tenacity/**init**.py", line 413, in exc_check
raise retry_exc.reraise()
^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/tenacity/**init**.py", line 184, in reraise
raise self.last_attempt.result()
^^^^^^^^^^^^^^^^^^^^^^^^^^
File "/usr/lib/python3.12/concurrent/futures/\_base.py", line 449, in result
return self.**get_result()
^^^^^^^^^^^^^^^^^^^
File "/usr/lib/python3.12/concurrent/futures/\_base.py", line 401, in **get_result
raise self.\_exception
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/tenacity/**init**.py", line 473, in **call**
result = fn(\*args, \*\*kwargs)
^^^^^^^^^^^^^^^^^^^
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/google/genai/\_api_client.py", line 1511, in \_request_once
errors.APIError.raise_for_response(response)
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/google/genai/errors.py", line 173, in raise_for_response
cls.raise_error(response.status_code, response_json, response)
File "/mnt/c/Users/Ritesh Rana/Desktop/AgentCV/ai_engine/venv/lib/python3.12/site-packages/google/genai/errors.py", line 204, in raise_error
raise ServerError(status_code, response_json, response)
google.genai.errors.ServerError: 503 UNAVAILABLE. {'error': {'code': 503, 'message': 'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.', 'status': 'UNAVAILABLE'}}
During task with name 'tailor_resume' and id '93edb7eb-b1ec-9f99-7245-f83e9e573c3a'

21:45:18 Worker d11afa47ae4d4da0920997987a2037be: cleaning registries for queue: resume_tailoring
