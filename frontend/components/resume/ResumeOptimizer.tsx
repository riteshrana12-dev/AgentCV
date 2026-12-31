"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight, Check, GitBranch, Info, LoaderCircle, RotateCcw,
  ShieldCheck, Sparkles, Upload, X,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/config/api";
import { authenticatedFetch } from "@/services/authenticatedFetch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { normalizeResumeResult, type ResumeProgressEvent, type ResumeProgressStage, type ResumeResult } from "@/types/resume";
import { useResumeStore } from "@/stores/resumeStore";
import { ResumeReport } from "@/components/resume/ResumeReport";
import { ResumeAgentWorkflow } from "./ResumeAgentWorkflow";
import { ResumeWorkspaceStepper } from "./ResumeWorkspaceStepper";
import { useGitHubConnection } from "@/hooks/useGitHubConnection";

const MIN_JD_LENGTH = 200;
const MAX_JD_LENGTH = 3000;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const API_STAGES: ResumeProgressStage[] = [
  { id: "evaluate_ats", label: "Evaluate role fit and ATS alignment", status: "pending" },
  { id: "rewriter_bullets", label: "Generate evidence-based bullet candidates", status: "pending" },
  { id: "tailor_resume", label: "Build the tailored resume from verified content", status: "pending" },
  { id: "re_evaluate_ats", label: "Recheck scores and factual support", status: "pending" },
  { id: "generator_docs", label: "Generate application documents", status: "pending" },
];

function validFile(file: File) {
  const lowerName = file.name.toLowerCase();
  return (lowerName.endsWith(".pdf") || lowerName.endsWith(".docx")) && file.size <= MAX_FILE_BYTES;
}

function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const finish = () => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = window.setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

export default function ResumeOptimizer() {
  const store = useResumeStore();
  const github = useGitHubConnection();
  const reduceMotion = useReducedMotion();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [streamReconnecting, setStreamReconnecting] = useState(false);
  const [result, setResult] = useState<ResumeResult | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [fileError, setFileError] = useState("");
  const [jdExpanded, setJdExpanded] = useState(false);
  const [includeGitHubContext, setIncludeGitHubContext] = useState(false);
  const [progress, setProgress] = useState<ResumeProgressEvent | null>(null);
  const streamControllerRef = useRef<AbortController | null>(null);
  const submitLockRef = useRef(false);
  const lastSequenceRef = useRef(0);
  const reconnectToastRef = useRef(false);
  const baseUrl = (api.defaults.baseURL ?? "/api/v1").replace(/\/$/, "");

  const stopStream = useCallback(() => {
    streamControllerRef.current?.abort();
    streamControllerRef.current = null;
  }, []);

  const connectToResults = useCallback((analysisId: string) => {
    stopStream();
    const controller = new AbortController();
    streamControllerRef.current = controller;
    setErrorMessage("");
    setProgress((current) => current?.analysisId === analysisId ? current : {
      analysisId, sequence: 0, status: "queued", stage: null,
      message: "Connecting to the processing worker…", stages: API_STAGES,
    });

    const applyEvent = (event: ResumeProgressEvent) => {
      if (event.sequence && event.sequence <= lastSequenceRef.current && event.status !== "completed" && event.status !== "failed") return false;
      if (event.sequence) lastSequenceRef.current = event.sequence;
      if (event.status === "connection_error") {
        setStreamReconnecting(true);
        return false;
      }
      setProgress(event);
      setStreamReconnecting(false);
      reconnectToastRef.current = false;
      if (event.status === "completed" && event.result) {
        setResult(normalizeResumeResult(event.result));
        setIsProcessing(false);
        setErrorMessage("");
        window.dispatchEvent(new Event("agentcv:resume-analysis-updated"));
        toast.success("Your resume analysis is ready");
        return true;
      }
      if (event.status === "failed") {
        setErrorMessage(event.message || "Resume analysis could not be completed. Please try again.");
        setIsProcessing(false);
        return true;
      }
      setIsProcessing(true);
      return false;
    };

    async function readEvents() {
      let retryDelay = 1_000;
      while (!controller.signal.aborted) {
        try {
          const headers: Record<string, string> = { Accept: "text/event-stream" };
          if (lastSequenceRef.current) headers["Last-Event-ID"] = String(lastSequenceRef.current);
          const response = await authenticatedFetch(
            `${baseUrl}/resume/stream-status/${encodeURIComponent(analysisId)}`,
            { headers, cache: "no-store", signal: controller.signal },
          );
          if (response.status === 401) throw Object.assign(new Error("Your sign-in session expired. Sign in again to continue tracking this analysis."), { terminal: true });
          if (response.status === 404) throw Object.assign(new Error("This resume analysis could not be found in your account."), { terminal: true });
          if (!response.ok) throw new Error(`Progress service returned HTTP ${response.status}.`);
          if (!response.body) throw new Error("This browser could not read the analysis event stream.");

          setStreamReconnecting(false);
          retryDelay = 1_000;
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let terminal = false;
          while (!terminal && !controller.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let boundary = buffer.indexOf("\n\n");
            while (boundary !== -1) {
              const block = buffer.slice(0, boundary).replace(/\r/g, "");
              buffer = buffer.slice(boundary + 2);
              const raw = block.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
              if (raw) {
                try { terminal = applyEvent(JSON.parse(raw) as ResumeProgressEvent); }
                catch { throw new Error("The progress service returned an unreadable event."); }
              }
              if (terminal) break;
              boundary = buffer.indexOf("\n\n");
            }
          }
          if (terminal) {
            controller.abort();
            break;
          }
          if (!controller.signal.aborted) throw new Error("The progress connection ended before the analysis finished.");
        } catch (cause) {
          if (controller.signal.aborted) break;
          if ((cause as { terminal?: boolean }).terminal) {
            setErrorMessage(cause instanceof Error ? cause.message : "Could not track this analysis.");
            setIsProcessing(false);
            setProgress((current) => current ? { ...current, status: "failed" } : current);
            break;
          }
          setStreamReconnecting(true);
          if (!reconnectToastRef.current) {
            toast.info("Progress updates paused. Reconnecting while the analysis continues.");
            reconnectToastRef.current = true;
          }
          await wait(retryDelay, controller.signal);
          retryDelay = Math.min(15_000, retryDelay * 2);
        }
      }
      if (streamControllerRef.current === controller) streamControllerRef.current = null;
    }

    void readEvents();
  }, [baseUrl, stopStream]);

  useEffect(() => {
    const analysisId = new URLSearchParams(window.location.search).get("analysisId");
    const timer = analysisId ? window.setTimeout(() => connectToResults(analysisId), 0) : undefined;
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      stopStream();
    };
  }, [connectToResults, stopStream]);

  function setAnalysisUrl(analysisId?: string) {
    const url = new URL(window.location.href);
    if (analysisId) url.searchParams.set("analysisId", analysisId);
    else url.searchParams.delete("analysisId");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function chooseFile(file?: File | null) {
    if (!file) return;
    if (!validFile(file)) {
      setFileError(file.size > MAX_FILE_BYTES ? "Choose a file smaller than 2 MB." : "Choose a PDF or DOCX file. Those are the formats accepted by this workspace.");
      return;
    }
    setFileError("");
    store.setResume(file);
  }

  function reset() {
    stopStream();
    setAnalysisUrl();
    lastSequenceRef.current = 0;
    setResult(null);
    setProgress(null);
    store.setResume(null);
    store.setJd("");
    setIncludeGitHubContext(false);
    setIsProcessing(false);
    setStreamReconnecting(false);
    setUploadProgress(null);
    setErrorMessage("");
    setFileError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLockRef.current || isSubmitting || isProcessing) return;
    setErrorMessage("");
    setFileError("");
    if (!store.resume) return setFileError("Choose a PDF or DOCX resume to continue.");
    if (!validFile(store.resume)) return chooseFile(store.resume);
    if (store.jd.trim().length < MIN_JD_LENGTH) return setErrorMessage(`Add at least ${MIN_JD_LENGTH} characters of job description for a useful role comparison.`);
    if (store.jd.length > MAX_JD_LENGTH) return setErrorMessage(`The job description is over the ${MAX_JD_LENGTH}-character limit. Shorten it before continuing; no text has been removed.`);
    const githubUsername = includeGitHubContext && github.connected ? github.username : null;

    submitLockRef.current = true;
    const body = new FormData();
    body.append("resume", store.resume);
    body.append("jd", store.jd.trim());
    if (githubUsername) body.append("github_username", githubUsername);
    lastSequenceRef.current = 0;
    setProgress(null);
    setUploadProgress(0);
    setIsSubmitting(true);
    try {
      const response = await api.post("/upload/resume", body, {
        onUploadProgress: (event) => {
          if (event.total) setUploadProgress(Math.round((event.loaded / event.total) * 100));
        },
      });
      const analysisId = response.data?.data?.resumeId;
      if (typeof analysisId !== "string" || !analysisId) throw new Error("The upload was accepted, but the server did not return an analysis ID.");
      setAnalysisUrl(analysisId);
      setIsProcessing(true);
      setProgress({ analysisId, sequence: 0, status: "queued", stage: null, message: "Your resume is in the processing queue.", stages: API_STAGES });
      toast.info("Resume received. Your analysis is queued.");
      connectToResults(analysisId);
    } catch (cause) {
      const error = cause as { response?: { data?: { message?: string } }; message?: string };
      const message = error.response?.data?.message || error.message || "Resume upload failed. Please try again.";
      setErrorMessage(message);
      toast.error("Could not start resume analysis");
    } finally {
      setUploadProgress(null);
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  }

  if (result) return <ResumeReport result={result} onStartOver={reset} />;

  const working = isSubmitting || isProcessing || progress?.status === "queued" || progress?.status === "processing";
  const jdLength = store.jd.trim().length;
  const currentWorkspaceStep = working ? "process" : "configure";
  const activeStage = progress?.stages?.find((stage) => stage.status === "running");
  const progressMessage = streamReconnecting
    ? "The progress connection is reconnecting. Your queued analysis continues in the background."
    : progress?.message || activeStage?.label || "Waiting for the worker to report its current stage.";

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    chooseFile(event.dataTransfer.files?.[0]);
  }

  return (
    <motion.div
      className="resume-studio"
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.35 }}
    >
      <div className="resume-studio-hero">
        <div>
          <Badge className="resume-studio-kicker"><Sparkles /> CAREER MATERIALS / 01</Badge>
          <h1>Make every word <em>count.</em></h1>
          <p>Turn the experience you already have into a clear, role-specific application. Review every recommendation before you use it.</p>
        </div>
        <div className="resume-studio-hero-art" aria-hidden="true"><div /><div /><span>ATS<br />FIT</span><i>+</i></div>
      </div>

      <ResumeWorkspaceStepper current={currentWorkspaceStep} />

      <div className="resume-studio-layout">
        <Card className="resume-studio-form-card">
          <CardContent className="resume-studio-form-content">
            <div className="resume-studio-section-head">
              <div><p className="resume-studio-eyebrow">ROLE SETUP / 01</p><h2>Start with the opportunity.</h2></div>
              <span className="resume-studio-index">01—03</span>
            </div>

            <form onSubmit={submit} className="resume-studio-form">
              <div className="resume-studio-field">
                <div className="resume-studio-field-heading"><Label htmlFor="resume-file">Your current resume</Label><span>PDF or DOCX · up to 2 MB</span></div>
                <div
                  className="resume-studio-dropzone"
                  data-dragging={isDragging}
                  data-has-file={Boolean(store.resume)}
                  onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
                  onDragOver={(event) => event.preventDefault()}
                  onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragging(false); }}
                  onDrop={handleDrop}
                >
                  <Input id="resume-file" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" onChange={(event) => { chooseFile(event.target.files?.[0]); event.currentTarget.value = ""; }} disabled={working} />
                  <label htmlFor="resume-file" className="resume-studio-dropzone-hitarea">
                    <span className="resume-studio-upload-art"><Upload /></span>
                    <span className="resume-studio-file-copy">
                      {store.resume ? <><b>{store.resume.name}</b><small>{formatBytes(store.resume.size)} · {store.resume.name.toLowerCase().endsWith(".pdf") ? "PDF document" : "DOCX document"}</small></> : <><b>Drop your resume here</b><small>or browse files from your device</small></>}
                    </span>
                    {store.resume ? <span className="resume-studio-file-check"><Check /></span> : <span className="resume-studio-browse">Choose file</span>}
                  </label>
                  {store.resume && !working && <Button type="button" variant="ghost" size="icon" className="resume-studio-remove-file" aria-label="Remove resume" onClick={() => { store.setResume(null); setFileError(""); }}><X /></Button>}
                </div>
                {fileError && <p className="resume-studio-error">{fileError}</p>}
                {uploadProgress !== null && <div className="resume-studio-upload-progress" aria-live="polite"><span style={{ width: `${uploadProgress}%` }} /><small>Uploading {uploadProgress}%</small></div>}
              </div>

              <div className="resume-studio-field">
                <div className="resume-studio-field-heading"><Label htmlFor="job-description">The job description</Label><span data-invalid={jdLength > MAX_JD_LENGTH}>{jdLength.toLocaleString()} / {MAX_JD_LENGTH.toLocaleString()}</span></div>
                <Textarea id="job-description" value={store.jd} onChange={(event) => store.setJd(event.target.value)} placeholder="Paste the responsibilities, qualifications, and skills from the role…" className={`resume-studio-jd ${jdExpanded ? "is-expanded" : ""}`} disabled={working} aria-describedby="resume-jd-hint" />
                <div className="resume-studio-jd-meta"><p id="resume-jd-hint" data-invalid={jdLength > MAX_JD_LENGTH || (jdLength > 0 && jdLength < MIN_JD_LENGTH)}>{jdLength < MIN_JD_LENGTH ? `${MIN_JD_LENGTH - jdLength} more characters needed` : jdLength > MAX_JD_LENGTH ? "This is over the limit; shorten it before continuing." : "Job description is ready for comparison."}</p><div><Button type="button" variant="ghost" size="sm" onClick={() => setJdExpanded((value) => !value)}>{jdExpanded ? "Compact editor" : "Expand editor"}</Button>{store.jd && !working && <Button type="button" variant="ghost" size="sm" onClick={() => store.setJd("")}>Clear</Button>}</div></div>
              </div>

              <div className="resume-studio-field">
                <div className="resume-studio-field-heading"><Label htmlFor="resume-include-github"><GitBranch /> GitHub project context</Label><Badge variant="outline">OPTIONAL</Badge></div>
                {github.connected ? (
                  <label className="resume-studio-github-option" htmlFor="resume-include-github">
                    <input id="resume-include-github" type="checkbox" checked={includeGitHubContext} onChange={(event) => setIncludeGitHubContext(event.target.checked)} disabled={working || github.isChecking} />
                    <span><strong>Include projects from @{github.username}</strong><small>Relevant repository details can help tailor project experience to this role.</small></span>
                  </label>
                ) : (
                  <div className="resume-studio-field-note">
                    <Info />
                    <span>Connect GitHub to optionally include project context. Resume analysis is available without it.</span>
                    <Button type="button" variant="outline" size="sm" onClick={github.connect} disabled={github.isChecking}>
                      {github.isChecking ? "Checking…" : "Connect GitHub"}
                    </Button>
                  </div>
                )}
              </div>

              {errorMessage && <Alert variant="destructive" className="resume-studio-alert"><AlertTitle>{isProcessing ? "Analysis could not continue" : "We couldn’t start this analysis"}</AlertTitle><AlertDescription>{errorMessage}</AlertDescription></Alert>}

              {progress && (progress.status === "queued" || progress.status === "processing") && <ResumeAgentWorkflow stages={progress.stages?.length ? progress.stages : API_STAGES} status={progress.status} message={progressMessage} />}

              <Button type="submit" size="lg" className="resume-studio-submit" disabled={working || !store.resume || jdLength < MIN_JD_LENGTH || jdLength > MAX_JD_LENGTH}>
                {isSubmitting ? <><LoaderCircle className="resume-studio-spin" /> {uploadProgress !== null && uploadProgress >= 100 ? "Preparing analysis…" : "Uploading resume…"}</> : isProcessing ? <><LoaderCircle className="resume-studio-spin" /> Analysis in progress</> : <>Optimize my resume <ArrowRight /></>}
              </Button>
              {errorMessage && !working && <Button type="button" variant="outline" className="w-full" onClick={() => { setErrorMessage(""); setAnalysisUrl(); }}><RotateCcw /> Try with the same details</Button>}
              <p className="resume-studio-privacy"><ShieldCheck /> Your analysis is tied to your account. Review every generated statement for accuracy before you use it.</p>
            </form>
          </CardContent>
        </Card>

        <aside className="resume-studio-aside">
          <Card className="resume-studio-process-card">
            <CardContent>
              <p className="resume-studio-eyebrow">WHAT HAPPENS NEXT</p><h2>One role. Five focused passes.</h2>
              <ol>{API_STAGES.map((stage, index) => <li key={stage.id}><span>{String(index + 1).padStart(2, "0")}</span><div><b>{stage.label}</b><small>{[
                "Compare job requirements with your original resume evidence.",
                "Rewrite and organize existing experience for this opportunity.",
                "Strengthen bullets and consider public project context when provided.",
                "Prepare the tailored PDF, DOCX, and role-specific outreach drafts.",
                "Recheck role fit and flag unsupported claims before you review.",
              ][index]}</small></div></li>)}</ol>
              <div className="resume-studio-output-note"><Sparkles /><span><b>Your review, your decision.</b><small>See both score estimates, evidence, gaps, project guidance, and document previews.</small></span></div>
            </CardContent>
          </Card>
          <div className="resume-studio-note"><span>AGENTCV / RESUME STUDIO</span><p>ATS compatibility is an estimate from the supplied job description. It does not guarantee an employer’s screening result.</p></div>
        </aside>
      </div>
    </motion.div>
  );
}
