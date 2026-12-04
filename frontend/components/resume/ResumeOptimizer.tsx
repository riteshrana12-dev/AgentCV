"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  FileText,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  normalizeResumeResult,
  type ResumeResult,
} from "@/features/resume/types";
import { ResumeReport } from "@/components/resume/ResumeReport";
import { useResumeStore } from "@/stores/resumeStore";

const MIN_JD_LENGTH = 200;
const MAX_JD_LENGTH = 3000;

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ResumeOptimizer() {
  // const [resume, setResume] = useState<File | null>(null);
  // const [jobDescription, setJobDescription] = useState("");
  // const [githubUsername, setGithubUsername] = useState("");
  const store = useResumeStore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeAnalysisStep, setActiveAnalysisStep] = useState(0);
  const [streamReconnecting, setStreamReconnecting] = useState(false);
  const [result, setResult] = useState<ResumeResult | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const eventSourceRef = useRef<EventSource | null>(null);

  const analysisSteps = [
    {
      node: "evaluate_ats",
      title: "Compare your resume with the job description",
      description: "Score the role match and identify supported skills, gaps, and resume evidence.",
    },
    {
      node: "tailor_resume",
      title: "Tailor your resume to the role",
      description: "Reorganize and rewrite resume sections using the evaluation findings.",
    },
    {
      node: "rewriter_bullets",
      title: "Strengthen bullets and project recommendations",
      description: store.githubUsername.trim()
        ? `Refine resume bullets and review public projects for ${store.githubUsername.trim()}.`
        : "Refine resume bullets and suggest projects that address role requirements.",
    },
    {
      node: "generator_docs",
      title: "Create your application materials",
      description: "Generate a cover letter, cold email, LinkedIn message, and tailored resume files.",
    },
    {
      node: "re_evaluate_ats",
      title: "Recheck the tailored resume",
      description: "Reassess ATS alignment and check for claims that are not supported by your original resume.",
    },
  ];
  const analysisInProgress = isSubmitting || isProcessing;
  const analysisStepCount = analysisSteps.length;

  useEffect(() => {
    if (!analysisInProgress) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setActiveAnalysisStep((current) => (current + 1) % analysisStepCount);
    }, 6000);

    return () => window.clearInterval(timer);
  }, [analysisInProgress, analysisStepCount]);

  useEffect(() => () => eventSourceRef.current?.close(), []);

  function reset() {
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
    setResult(null);
    store.setResume(null);
    store.setJd("");
    store.setGithubUsername("");
    setIsProcessing(false);
    setStreamReconnecting(false);
    setErrorMessage("");
  }

  function connectToResults(resumeId: string) {
    const baseUrl = (api.defaults.baseURL ?? "/api/v1").replace(/\/$/, "");
    const source = new EventSource(
      `${baseUrl}/resume/stream-status/${encodeURIComponent(resumeId)}`,
      { withCredentials: true },
    );
    eventSourceRef.current = source;

    source.onmessage = (message) => {
      try {
        const payload = JSON.parse(message.data) as Record<string, unknown>;
        if (payload.status === "connected") {
          setStreamReconnecting(false);
          return;
        }
        if (payload.status === "finished") {
          source.close();
          eventSourceRef.current = null;
          setResult(normalizeResumeResult(payload));
          setIsProcessing(false);
          setStreamReconnecting(false);
          toast.success("Your resume analysis is ready");
        }
      } catch {
        setErrorMessage(
          "The resume status service returned an unreadable response.",
        );
        source.close();
        setIsProcessing(false);
      }
    };

    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        setErrorMessage(
          "The results connection closed before the analysis finished. Please try again.",
        );
        setIsProcessing(false);
        eventSourceRef.current = null;
      } else {
        setStreamReconnecting(true);
      }
    };
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");

    if (!store.resume) {
      setErrorMessage("Choose your current resume to continue.");
      return;
    }
    if (store.jd.trim().length < MIN_JD_LENGTH) {
      setErrorMessage(
        `Add at least ${MIN_JD_LENGTH} characters of job description so the analysis has enough role context.`,
      );
      return;
    }
    if (store.jd.length > MAX_JD_LENGTH) {
      setErrorMessage(
        `The job description must be ${MAX_JD_LENGTH} characters or fewer.`,
      );
      return;
    }

    const body = new FormData();
    body.append("resume", store.resume);
    body.append("jd", store.jd.trim());
    if (store.githubUsername.trim())
      body.append("github_username", store.githubUsername.trim());

    setActiveAnalysisStep(0);
    setIsSubmitting(true);
    try {
      const response = await api.post("/upload/resume", body, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const resumeId = response.data?.data?.resumeId;
      if (!resumeId || typeof resumeId !== "string") {
        throw new Error(
          "The server accepted the upload but did not return a resume ID.",
        );
      }
      setIsProcessing(true);
      toast.info("Resume received. Analysis is running.");
      connectToResults(resumeId);
    } catch (error) {
      const message =
        (
          error as {
            response?: { data?: { message?: string; error?: string } };
          }
        ).response?.data?.message ??
        (
          error as {
            response?: { data?: { message?: string; error?: string } };
          }
        ).response?.data?.error ??
        (error instanceof Error ? error.message : "Resume upload failed.");
      setErrorMessage(message);
      toast.error("Could not start resume analysis");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (result) {
    return <ResumeReport result={result} onStartOver={reset} />;
  }

  const jdProgress = Math.min(100, (store.jd.length / MAX_JD_LENGTH) * 100);
  const jdMeetsMinimum = store.jd.trim().length >= MIN_JD_LENGTH;

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <div className="mx-auto max-w-3xl space-y-4 text-center">
        <Badge variant="secondary" className="rounded-full px-3 py-1">
          <Sparkles className="mr-1 size-3.5" /> Resume optimizer
        </Badge>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Make your experience easier to find.
        </h1>
        <p className="mx-auto max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
          Compare your current resume against a role, improve ATS alignment, and
          get an application-ready PDF plus tailored outreach drafts.
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
        <Card className="overflow-hidden border-border/70 shadow-sm">
          <CardHeader className="border-b bg-muted/20 px-6 py-5 sm:px-8">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
                <BriefcaseBusiness className="size-5" />
              </div>
              <div>
                <CardTitle>Build your tailored resume</CardTitle>
                <CardDescription className="mt-1">
                  Upload a resume and paste the job description you’re
                  targeting.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-6 sm:p-8">
            <form onSubmit={submit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="resume-file">Current resume</Label>
                <div className="rounded-xl border border-dashed bg-muted/20 p-4 transition-colors hover:border-primary/50 hover:bg-muted/40">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground shadow-sm">
                      {store.resume ? (
                        <FileText className="size-5 text-primary" />
                      ) : (
                        <Upload className="size-5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      {store.resume ? (
                        <>
                          <p className="truncate text-sm font-medium">
                            {store.resume.name}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {formatBytes(store.resume.size)} ·{" "}
                            {store.resume.type || "Resume document"}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-sm font-medium">
                            Choose a file from your device
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            PDF or Word document
                          </p>
                        </>
                      )}
                    </div>
                    <Input
                      id="resume-file"
                      type="file"
                      accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="h-auto max-w-full border-0 bg-transparent p-0 shadow-none file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90 sm:max-w-[250px]"
                      onChange={(event) =>
                        store.setResume(event.target.files?.[0] ?? null)
                      }
                      disabled={isSubmitting || isProcessing}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="job-description">Job description</Label>
                  <span
                    className={`text-xs ${jdMeetsMinimum ? "text-emerald-700" : "text-muted-foreground"}`}
                  >
                    {store.jd.trim().length}/{MAX_JD_LENGTH}
                  </span>
                </div>
                <Textarea
                  id="job-description"
                  value={store.jd}
                  onChange={(event) => store.setJd(event.target.value)}
                  placeholder="Paste the responsibilities, qualifications, and skills from the job posting…"
                  className="min-h-44 resize-y leading-6"
                  maxLength={MAX_JD_LENGTH}
                  disabled={isSubmitting || isProcessing}
                  required
                />
                <div className="flex items-center gap-3">
                  <Progress
                    value={jdProgress}
                    className="flex-1"
                    aria-label="Job description character count"
                  />
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {jdMeetsMinimum
                      ? "Ready to analyze"
                      : `${Math.max(0, MIN_JD_LENGTH - store.jd.trim().length)} more characters needed`}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Label htmlFor="github-username">GitHub username</Label>
                  <Tooltip>
                    <TooltipTrigger aria-label="About GitHub username">
                      ⓘ
                    </TooltipTrigger>
                    <TooltipContent>
                      Optional. Public repositories can add project evidence to
                      your recommendations.
                    </TooltipContent>
                  </Tooltip>
                  <span className="text-xs text-muted-foreground">
                    Optional
                  </span>
                </div>
                <Input
                  id="github-username"
                  value={store.githubUsername}
                  onChange={(event) =>
                    store.setGithubUsername(event.target.value)
                  }
                  placeholder="e.g. octocat"
                  autoComplete="off"
                  disabled={isSubmitting || isProcessing}
                />
              </div>

              {errorMessage && (
                <Alert variant="destructive">
                  <AlertTitle>We couldn’t complete the request</AlertTitle>
                  <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
              )}

              {analysisInProgress && (
                <Card className="border-primary/20 bg-primary/[0.03] shadow-none">
                  <CardContent className="flex items-start gap-4 p-4">
                    <LoaderCircle className="mt-0.5 size-5 animate-spin text-primary" />
                    <div className="min-w-0 flex-1 space-y-3">
                      <div>
                        <p className="font-medium">
                          {isSubmitting ? "Starting your resume analysis" : "Analyzing your resume"}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {streamReconnecting
                            ? "Reconnecting to the results service. Your analysis is still running."
                            : "Your resume and job description are being reviewed."}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <p aria-live="polite" className="text-xs font-medium text-primary">
                          Current stage: {activeAnalysisStep + 1} of {analysisStepCount} — {analysisSteps[activeAnalysisStep]?.node}
                        </p>
                        <ol className="space-y-2">
                          {analysisSteps.map((step, index) => {
                            const isCurrent = index === activeAnalysisStep;

                            return (
                              <li
                                key={step.node}
                                className={`flex items-start gap-3 rounded-lg border p-3 transition-colors duration-300 ${
                                  isCurrent
                                    ? "border-primary/30 bg-primary/[0.06]"
                                    : "border-transparent bg-background/60"
                                }`}
                              >
                                <span
                                  className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                                    isCurrent
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-muted text-muted-foreground"
                                  }`}
                                >
                                  {index + 1}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <p className={`text-xs font-medium ${isCurrent ? "text-foreground" : "text-muted-foreground"}`}>
                                      {step.title}
                                    </p>
                                    <code className="text-[10px] text-muted-foreground">
                                      {step.node}
                                    </code>
                                  </div>
                                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                                    {step.description}
                                  </p>
                                </div>
                                {isCurrent && (
                                  <LoaderCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                      <Progress
                        value={null}
                        aria-label="Resume analysis in progress"
                      />
                    </div>
                  </CardContent>
                </Card>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={isSubmitting || isProcessing}
              >
                {isSubmitting ? (
                  <>
                    <LoaderCircle className="animate-spin" /> Uploading resume…
                  </>
                ) : isProcessing ? (
                  <>
                    <LoaderCircle className="animate-spin" /> Analysis in
                    progress
                  </>
                ) : (
                  <>
                    Optimize my resume <ArrowRight />
                  </>
                )}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Your resume is evaluated against this job description. Review
                all generated content before applying.
              </p>
            </form>
          </CardContent>
        </Card>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <Card className="overflow-hidden border-primary/15 bg-gradient-to-br from-primary/[0.08] via-card to-card shadow-sm">
            <CardHeader>
              <Badge
                variant="outline"
                className="w-fit rounded-full border-primary/20 bg-background/70 text-primary"
              >
                What you’ll get
              </Badge>
              <CardTitle className="pt-2 text-xl">
                A complete application toolkit
              </CardTitle>
              <CardDescription>
                One role-specific report, ready to review and refine.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {[
                [
                  "Resume comparison",
                  "Preview the original and tailored resume side by side.",
                ],
                [
                  "ATS evaluation",
                  "Compare overall scores, skill matches, gaps, and requirement evidence.",
                ],
                [
                  "Application drafts",
                  "Get a cover letter, cold email, and LinkedIn message.",
                ],
              ].map(([title, description]) => (
                <div key={title} className="flex gap-3">
                  <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <CheckCircle2 className="size-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">{title}</p>
                    <p className="mt-1 text-sm leading-5 text-muted-foreground">
                      {description}
                    </p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
          <Alert>
            <ShieldCheck />
            <AlertTitle>Your experience stays yours</AlertTitle>
            <AlertDescription>
              The tailoring report is based on your resume and role details.
              Check that every generated statement is accurate before you use
              it.
            </AlertDescription>
          </Alert>
          {!isProcessing && !store.resume && !store.jd && (
            <Empty className="hidden border-dashed bg-muted/10 lg:flex">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FileText />
                </EmptyMedia>
                <EmptyTitle>Start with two things</EmptyTitle>
                <EmptyDescription>
                  Upload your resume and add the job description to see the
                  comparison.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </aside>
      </div>
    </div>
  );
}
