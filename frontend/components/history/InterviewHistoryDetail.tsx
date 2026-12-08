"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Building2,
  CalendarDays,
  Check,
  ClipboardCheck,
  Clock3,
  LoaderCircle,
  Mic2,
  RotateCw,
  Sparkles,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";

type Turn = {
  idx: number;
  role: "agent" | "user";
  text: string;
  wasInterrupted: boolean;
  createdAt: string;
};
type EvaluationQuestion = {
  question: string;
  questionType: string;
  answered: boolean;
  score: number | null;
  feedback: string;
  evidence?: string | null;
};
type InterviewEvaluation = {
  status: "queued" | "processing" | "completed" | "failed";
  overallScore: number | null;
  performanceLevel: string | null;
  executiveSummary: string | null;
  assessmentCoverage: number | null;
  dimensionScores?: Record<string, number | null> | null;
  questionEvaluations?: EvaluationQuestion[] | null;
  errorMessage?: string | null;
};
type InterviewDetails = {
  id: string;
  companyName: string | null;
  position: string;
  difficulty: string;
  jd: string;
  interviewType: string;
  focusAreas: string | null;
  status: string;
  duration: number;
  startedAt: string;
  endedAt: string;
  turns: Turn[];
  evaluation: InterviewEvaluation | null;
};

type ApiError = { response?: { data?: { message?: string } } };

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Date unavailable"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "full",
        timeStyle: "short",
      }).format(date);
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

function formatDimension(name: string) {
  return name.replace(/([A-Z])/g, " $1").replace(/^\w/, (letter) => letter.toUpperCase());
}

function evaluationStatusVariant(status?: string) {
  if (status === "completed") return "default" as const;
  if (status === "failed") return "destructive" as const;
  return "secondary" as const;
}

export function InterviewHistoryDetail() {
  const params = useParams();
  const sessionId = params.sessionId as string;
  const [interview, setInterview] = useState<InterviewDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requestingEvaluation, setRequestingEvaluation] = useState(false);
  const [evaluationStreamError, setEvaluationStreamError] = useState("");
  const [streamRetry, setStreamRetry] = useState(0);

  async function loadInterview() {
    const response = await api.get(`/interview/history/${encodeURIComponent(sessionId)}`);
    setInterview(response.data?.data ?? null);
  }

  useEffect(() => {
    let active = true;
    api
      .get(`/interview/history/${encodeURIComponent(sessionId)}`)
      .then((response) => {
        if (active) setInterview(response.data?.data ?? null);
      })
      .catch((cause: ApiError) => {
        if (active) {
          setError(cause.response?.data?.message ?? "This interview could not be loaded.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  const evaluationStatus = interview?.evaluation?.status;
  useEffect(() => {
    if (evaluationStatus !== "queued" && evaluationStatus !== "processing") return;

    const controller = new AbortController();
    let finished = false;
    setEvaluationStreamError("");

    async function readEvaluationStream() {
      try {
        const token = window.sessionStorage.getItem("token");
        const baseUrl = (api.defaults.baseURL || "http://localhost:3001/api/v1").replace(/\/+$/, "");
        const response = await fetch(
          `${baseUrl}/interview/history/${encodeURIComponent(sessionId)}/evaluation-stream`,
          {
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              Accept: "text/event-stream",
            },
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          },
        );

        if (response.status === 401) {
          throw new Error("Your sign-in session expired. Please sign in again.");
        }
        if (!response.ok) {
          throw new Error(`Could not connect to evaluation updates (HTTP ${response.status}).`);
        }
        if (!response.body) {
          throw new Error("The browser could not read the evaluation update stream.");
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!finished) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          let boundary = buffer.indexOf("\n\n");
          while (boundary !== -1) {
            const block = buffer.slice(0, boundary).replace(/\r/g, "");
            buffer = buffer.slice(boundary + 2);
            const data = block
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trimStart())
              .join("\n");

            if (data) {
              const event = JSON.parse(data) as {
                status?: string;
                message?: string;
                evaluation?: InterviewEvaluation;
              };
              if (event.status === "connected") {
                boundary = buffer.indexOf("\n\n");
                continue;
              }
              if (event.status === "stream_error") {
                throw new Error(event.message || "Evaluation updates disconnected.");
              }
              if (event.evaluation) {
                setInterview((current) =>
                  current ? { ...current, evaluation: event.evaluation! } : current,
                );
              }
              if (event.status === "failed" && !event.evaluation) {
                throw new Error(event.message || "Evaluation updates disconnected.");
              }
              if (event.status === "completed" || event.status === "failed") {
                finished = true;
                controller.abort();
                break;
              }
            }
            boundary = buffer.indexOf("\n\n");
          }
        }

        if (!finished && !controller.signal.aborted) {
          throw new Error("The evaluation update stream closed before a final report arrived.");
        }
      } catch (cause) {
        if (controller.signal.aborted) return;
        setEvaluationStreamError(
          cause instanceof Error ? cause.message : "Could not connect to evaluation updates.",
        );
      }
    }

    void readEvaluationStream();

    return () => {
      finished = true;
      controller.abort();
    };
  }, [evaluationStatus, sessionId, streamRetry]);

  async function requestEvaluation() {
    if (!interview) return;
    setRequestingEvaluation(true);
    try {
      const response = await api.post(
        `/interview/history/${encodeURIComponent(interview.id)}/evaluate`,
      );
      if (response.data?.data) {
        setInterview((current) =>
          current ? { ...current, evaluation: response.data.data } : current,
        );
      } else {
        await loadInterview();
      }
      toast.success(
        response.data?.status === "completed"
          ? "This interview already has an evaluation."
          : "Evaluation queued. This page will update when it is ready.",
      );
    } catch (cause) {
      const message = (cause as ApiError).response?.data?.message;
      toast.error(message ?? "Could not request this interview evaluation.");
    } finally {
      setRequestingEvaluation(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-[28rem] w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !interview) {
    return (
      <div className="mx-auto max-w-5xl space-y-5">
        <Button variant="ghost" render={<Link href="/history" />}>
          <ArrowLeft /> History
        </Button>
        <Alert variant="destructive">
          <AlertTitle>Interview unavailable</AlertTitle>
          <AlertDescription>
            {error || "This interview session could not be found."}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const evaluation = interview.evaluation;
  const canRequestEvaluation = ["completed", "abandoned"].includes(interview.status);
  const evaluationPending = evaluation?.status === "queued" || evaluation?.status === "processing";
  const canRetryEvaluation = evaluation?.status === "failed";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Button variant="ghost" render={<Link href="/history" />}>
        <ArrowLeft /> Back to history
      </Button>

      <Card>
        <CardHeader className="border-b bg-gradient-to-br from-primary/[0.06] to-card">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="space-y-2">
              <Badge variant="secondary" className="rounded-full">
                <Mic2 className="mr-1 size-3.5" /> Interview session
              </Badge>
              <CardTitle className="text-2xl">{interview.position}</CardTitle>
              <CardDescription className="flex flex-wrap gap-x-4 gap-y-1">
                {interview.companyName && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="size-3.5" /> {interview.companyName}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-3.5" /> {formatDate(interview.startedAt)}
                </span>
              </CardDescription>
            </div>
            <Badge variant={interview.status === "completed" ? "default" : "outline"}>
              {statusLabel(interview.status)}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-3">
          <div className="rounded-xl border bg-muted/20 p-4">
            <p className="text-xs text-muted-foreground">Interview style</p>
            <p className="mt-1 font-medium capitalize">{interview.interviewType}</p>
          </div>
          <div className="rounded-xl border bg-muted/20 p-4">
            <p className="text-xs text-muted-foreground">Level</p>
            <p className="mt-1 font-medium capitalize">{interview.difficulty}</p>
          </div>
          <div className="rounded-xl border bg-muted/20 p-4">
            <p className="text-xs text-muted-foreground">Selected duration</p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-medium">
              <Clock3 className="size-4 text-muted-foreground" /> {interview.duration} minutes
            </p>
          </div>
          {interview.focusAreas && (
            <div className="sm:col-span-3">
              <p className="text-xs text-muted-foreground">Focus areas</p>
              <p className="mt-1 text-sm leading-6">{interview.focusAreas}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card id="evaluation">
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-5 text-primary" /> Interview evaluation
            </CardTitle>
            <CardDescription className="mt-1">
              Request an evidence-based report when you are ready. It runs in the background.
            </CardDescription>
          </div>
          {canRequestEvaluation && evaluation?.status !== "completed" && !evaluationPending && (
            <Button onClick={requestEvaluation} disabled={requestingEvaluation}>
              {requestingEvaluation ? (
                <LoaderCircle className="animate-spin" />
              ) : canRetryEvaluation ? (
                <RotateCw />
              ) : (
                <ClipboardCheck />
              )}
              {requestingEvaluation
                ? "Requesting…"
                : canRetryEvaluation
                  ? "Retry evaluation"
                  : "Evaluate interview"}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {!evaluation && !canRequestEvaluation && (
            <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
              Evaluation becomes available after the interview ends.
            </p>
          )}
          {!evaluation && canRequestEvaluation && (
            <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
              No evaluation has been requested. You can review the transcript first, then start the report when you choose.
            </p>
          )}
          {evaluationPending && (
            <div className="flex items-start gap-3 rounded-xl border bg-muted/20 p-5">
              <LoaderCircle className="mt-0.5 size-5 animate-spin text-primary" />
              <div>
                <p className="font-medium">Evaluation {evaluation.status === "queued" ? "queued" : "in progress"}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  The worker is reviewing your saved answers. This section refreshes automatically.
                </p>
              </div>
            </div>
          )}
          {evaluationPending && evaluationStreamError && (
            <Alert variant="destructive" className="mt-4">
              <AlertTitle>Live evaluation updates disconnected</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                <span>{evaluationStreamError}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setStreamRetry((attempt) => attempt + 1)}
                >
                  <RotateCw /> Reconnect
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {evaluation?.status === "failed" && (
            <Alert variant="destructive">
              <AlertTitle>Evaluation could not be completed</AlertTitle>
              <AlertDescription>
                {evaluation.errorMessage || "Try requesting the evaluation again."}
              </AlertDescription>
            </Alert>
          )}
          {evaluation?.status === "completed" && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border bg-primary/[0.04] p-4">
                  <p className="text-xs text-muted-foreground">Overall score</p>
                  <p className="mt-1 text-3xl font-semibold">
                    {evaluation.overallScore == null ? "—" : `${Math.round(evaluation.overallScore)}`}
                    {evaluation.overallScore != null && <span className="text-base text-muted-foreground"> / 100</span>}
                  </p>
                </div>
                <div className="rounded-xl border p-4">
                  <p className="text-xs text-muted-foreground">Performance level</p>
                  <p className="mt-2 inline-flex items-center gap-2 font-semibold capitalize">
                    <Award className="size-4 text-primary" />
                    {evaluation.performanceLevel?.replaceAll("_", " ") ?? "Insufficient data"}
                  </p>
                </div>
                <div className="rounded-xl border p-4">
                  <p className="text-xs text-muted-foreground">Assessment coverage</p>
                  <p className="mt-2 text-xl font-semibold">
                    {evaluation.assessmentCoverage == null ? "—" : `${Math.round(evaluation.assessmentCoverage)}%`}
                  </p>
                </div>
              </div>

              {evaluation.executiveSummary && (
                <div className="rounded-xl border bg-muted/20 p-5">
                  <h3 className="font-medium">Summary</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{evaluation.executiveSummary}</p>
                </div>
              )}

              {evaluation.dimensionScores && (
                <div>
                  <h3 className="mb-3 font-medium">Skill breakdown</h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {Object.entries(evaluation.dimensionScores).map(([name, score]) => (
                      <div key={name} className="flex items-center justify-between rounded-lg border p-3">
                        <span className="text-sm">{formatDimension(name)}</span>
                        <span className="font-semibold">{score == null ? "—" : `${Math.round(score)}/100`}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!!evaluation.questionEvaluations?.length && (
                <div className="space-y-3">
                  <h3 className="font-medium">Question feedback</h3>
                  {evaluation.questionEvaluations.map((item, index) => (
                    <div key={`${item.question}-${index}`} className="rounded-xl border p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <Badge variant="outline" className="mb-2 capitalize">{item.questionType.replaceAll("_", " ")}</Badge>
                          <p className="font-medium">{item.question}</p>
                        </div>
                        <Badge variant={item.answered ? "secondary" : "outline"}>
                          {item.score == null ? (item.answered ? "Not scored" : "Unanswered") : `${Math.round(item.score)}/100`}
                        </Badge>
                      </div>
                      <p className="mt-3 text-sm leading-6 text-muted-foreground">{item.feedback}</p>
                      {item.evidence && <p className="mt-2 border-l-2 pl-3 text-sm italic text-muted-foreground">“{item.evidence}”</p>}
                    </div>
                  ))}
                </div>
              )}

              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Check className="size-3.5 text-primary" /> Generated from the saved interview transcript.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Conversation transcript</CardTitle>
          <CardDescription>{interview.turns.length} saved turns from this session.</CardDescription>
        </CardHeader>
        <CardContent>
          {interview.turns.length ? (
            <ScrollArea className="h-[min(65vh,700px)] rounded-xl border bg-muted/10 p-4 sm:p-5">
              <div className="space-y-5">
                {interview.turns.map((turn) => {
                  const isCandidate = turn.role === "user";
                  return (
                    <div key={turn.idx} className="flex items-start gap-3">
                      <Avatar className="mt-0.5">
                        <AvatarFallback>
                          {isCandidate ? <UserRound className="size-4" /> : <Mic2 className="size-4" />}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium">{isCandidate ? "You" : "AI interviewer"}</p>
                          {turn.wasInterrupted && <Badge variant="outline">Interrupted</Badge>}
                        </div>
                        <div className="rounded-2xl rounded-tl-sm border bg-background p-4 text-sm leading-6 shadow-sm">{turn.text}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          ) : (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              No transcript turns were saved for this interview.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
