"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  Building2,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  Download,
  LoaderCircle,
  Mic2,
  RotateCw,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/config/api";
import { createRoadmapFromInterview } from "@/services/learningRoadmap.service";
import { downloadInterviewEvaluationPdf } from "@/services/reportPdf.service";
import { authenticatedFetch } from "@/services/authenticatedFetch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  InterviewEvaluationReport,
  type InterviewEvaluation,
} from "@/components/history/interview/InterviewEvaluationReport";
import { InterviewComparison } from "@/components/history/interview/InterviewComparison";
import { WorkerWorkflowProgress } from "@/components/workflow/WorkerWorkflowProgress";
import type { WorkerWorkflowProgress as WorkerProgress } from "@/types/workerWorkflow";

type Turn = {
  idx: number;
  role: "agent" | "user";
  text: string;
  wasInterrupted: boolean;
  createdAt: string;
};
type InterviewDetails = {
  id: string;
  interviewMode: "standard" | "adaptive" | "project";
  projectContext?: {
    owner: string;
    name: string;
    description: string;
    url: string;
    language: string | null;
    topics: string[];
  } | null;
  companyName: string | null;
  position: string;
  difficulty: string;
  jd: string | null;
  interviewType: string;
  focusAreas: string | null;
  status: string;
  duration: number;
  startedAt: string;
  endedAt: string;
  expiresAt: string;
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

function formatExpiry(value?: string) {
  if (!value) return "Retention date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Retention date unavailable"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function actualDurationLabel(startedAt: string, endedAt: string) {
  const elapsed = Math.max(
    0,
    Math.round(
      (new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000,
    ),
  );
  if (!Number.isFinite(elapsed) || elapsed === 0) return "Unavailable";
  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;
  return minutes ? `${minutes} min ${seconds} sec` : `${seconds} sec`;
}

function statusLabel(status: string) {
  return status
    .replaceAll("_", " ")
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

export function InterviewHistoryDetail() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.sessionId as string;
  const [interview, setInterview] = useState<InterviewDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requestingEvaluation, setRequestingEvaluation] = useState(false);
  const [creatingRoadmap, setCreatingRoadmap] = useState(false);
  const [cancellingEvaluation, setCancellingEvaluation] = useState(false);
  const [deletingEvaluation, setDeletingEvaluation] = useState(false);
  const [downloadingEvaluation, setDownloadingEvaluation] = useState(false);
  const [deleteEvaluationDialogOpen, setDeleteEvaluationDialogOpen] =
    useState(false);
  const [evaluationStreamError, setEvaluationStreamError] = useState("");
  const [evaluationWorkerProgress, setEvaluationWorkerProgress] =
    useState<WorkerProgress | null>(null);
  const [streamRetry, setStreamRetry] = useState(0);

  async function loadInterview() {
    const response = await api.get(
      `/interview/history/${encodeURIComponent(sessionId)}`,
    );
    setInterview(response.data?.data ?? null);
  }

  async function openLearningRoadmap() {
    setCreatingRoadmap(true);
    try {
      const roadmap = await createRoadmapFromInterview(sessionId);
      router.push(`/roadmaps/${encodeURIComponent(roadmap.id)}`);
    } catch (cause) {
      const message = (cause as ApiError).response?.data?.message;
      toast.error(
        message ?? "Could not start a learning roadmap for this interview.",
      );
    } finally {
      setCreatingRoadmap(false);
    }
  }

  async function downloadEvaluation() {
    if (downloadingEvaluation) return;
    setDownloadingEvaluation(true);
    try {
      await downloadInterviewEvaluationPdf(sessionId);
    } catch (cause) {
      const message = (cause as ApiError).response?.data?.message;
      toast.error(message ?? "Could not download this interview report.");
    } finally {
      setDownloadingEvaluation(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .get(`/interview/history/${encodeURIComponent(sessionId)}`)
      .then((response) => {
        if (active) setInterview(response.data?.data ?? null);
      })
      .catch(
        (
          cause: ApiError & {
            response?: { status?: number; data?: { message?: string } };
          },
        ) => {
          if (active) {
            setError(
              cause.response?.status === 404
                ? "This interview is no longer available. It may have expired under the 30-day retention policy or been deleted."
                : (cause.response?.data?.message ??
                    "This interview could not be loaded."),
            );
          }
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  const evaluationStatus = interview?.evaluation?.status;
  useEffect(() => {
    if (evaluationStatus !== "queued" && evaluationStatus !== "processing")
      return;

    const controller = new AbortController();
    let finished = false;

    async function readEvaluationStream() {
      try {
        const baseUrl = (
          api.defaults.baseURL || "http://localhost:3001/api/v1"
        ).replace(/\/+$/, "");
        const response = await authenticatedFetch(
          `${baseUrl}/interview/history/${encodeURIComponent(sessionId)}/evaluation-stream`,
          {
            headers: {
              Accept: "text/event-stream",
            },
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          },
        );

        if (response.status === 401) {
          throw new Error(
            "Your sign-in session expired. Please sign in again.",
          );
        }
        if (!response.ok) {
          throw new Error(
            `Could not connect to evaluation updates (HTTP ${response.status}).`,
          );
        }
        if (!response.body) {
          throw new Error(
            "The browser could not read the evaluation update stream.",
          );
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
                workerProgress?: WorkerProgress | null;
              };
              if (event.status === "connected") {
                setEvaluationStreamError("");
                boundary = buffer.indexOf("\n\n");
                continue;
              }
              if (event.workerProgress) {
                setEvaluationWorkerProgress(event.workerProgress);
              }
              if (event.status === "stream_error") {
                throw new Error(
                  event.message || "Evaluation updates disconnected.",
                );
              }
              if (event.evaluation) {
                setInterview((current) =>
                  current
                    ? { ...current, evaluation: event.evaluation! }
                    : current,
                );
              }
              if (event.status === "failed" && !event.evaluation) {
                throw new Error(
                  event.message || "Evaluation updates disconnected.",
                );
              }
              if (
                ["completed", "failed", "cancelled"].includes(
                  event.status ?? "",
                )
              ) {
                finished = true;
                controller.abort();
                break;
              }
            }
            boundary = buffer.indexOf("\n\n");
          }
        }

        if (!finished && !controller.signal.aborted) {
          throw new Error(
            "The evaluation update stream closed before a final report arrived.",
          );
        }
      } catch (cause) {
        if (controller.signal.aborted) return;
        setEvaluationStreamError(
          cause instanceof Error
            ? cause.message
            : "Could not connect to evaluation updates.",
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

  async function cancelEvaluation() {
    if (!interview) return;
    setCancellingEvaluation(true);
    try {
      const response = await api.post(
        `/interview/history/${encodeURIComponent(interview.id)}/evaluation-cancel`,
      );
      if (response.data?.data) {
        setInterview((current) =>
          current ? { ...current, evaluation: response.data.data } : current,
        );
      } else {
        await loadInterview();
      }
      toast.success("Interview evaluation cancelled.");
    } catch (cause) {
      const message = (cause as ApiError).response?.data?.message;
      toast.error(message ?? "Could not cancel this evaluation.");
      await loadInterview().catch(() => undefined);
    } finally {
      setCancellingEvaluation(false);
    }
  }

  async function deleteEvaluation() {
    if (!interview || deletingEvaluation) return;
    setDeletingEvaluation(true);
    try {
      await api.delete(
        `/interview/history/${encodeURIComponent(interview.id)}/evaluation`,
      );
      setInterview((current) =>
        current ? { ...current, evaluation: null } : current,
      );
      setEvaluationWorkerProgress(null);
      setDeleteEvaluationDialogOpen(false);
      toast.success(
        "Interview evaluation deleted. Your interview remains in history.",
      );
    } catch (cause) {
      const message = (cause as ApiError).response?.data?.message;
      toast.error(message ?? "Could not delete this interview evaluation.");
    } finally {
      setDeletingEvaluation(false);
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
  const canRequestEvaluation = ["completed", "abandoned"].includes(
    interview.status,
  );
  const hasRoadmapEvidence = interview.turns.some(
    (turn) => turn.role === "user" && turn.text.trim().length > 0,
  );
  const evaluationPending =
    evaluation?.status === "queued" || evaluation?.status === "processing";
  const canDeleteEvaluation = Boolean(evaluation && !evaluationPending);
  const canRetryEvaluation =
    evaluation?.status === "failed" || evaluation?.status === "cancelled";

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
                  <CalendarDays className="size-3.5" />{" "}
                  {formatDate(interview.startedAt)}
                </span>
                <span className="text-xs text-muted-foreground">
                  Interview saved until {formatExpiry(interview.expiresAt)}
                </span>
              </CardDescription>
            </div>
            <Badge
              variant={interview.status === "completed" ? "default" : "outline"}
            >
              {statusLabel(interview.status)}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border bg-muted/20 p-4">
            <p className="text-xs text-muted-foreground">Interview style</p>
            <p className="mt-1 font-medium capitalize">
              {interview.interviewType}
            </p>
          </div>
          <div className="rounded-xl border bg-muted/20 p-4">
            <p className="text-xs text-muted-foreground">Level</p>
            <p className="mt-1 font-medium capitalize">
              {interview.difficulty}
            </p>
          </div>
          <div className="rounded-xl border bg-muted/20 p-4">
            <p className="text-xs text-muted-foreground">
              Actual interview duration
            </p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-medium">
              <Clock3 className="size-4 text-muted-foreground" />{" "}
              {actualDurationLabel(interview.startedAt, interview.endedAt)}
            </p>
          </div>
          <div className="rounded-xl border bg-muted/20 p-4">
            <p className="text-xs text-muted-foreground">Planned duration</p>
            <p className="mt-1 font-medium">{interview.duration} minutes</p>
          </div>
          {interview.focusAreas && (
            <div className="sm:col-span-2 lg:col-span-4">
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
              Request an evidence-based report when you are ready. It runs in
              the background.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {evaluation?.status === "completed" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void downloadEvaluation()}
                disabled={downloadingEvaluation}
              >
                {downloadingEvaluation ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Download />
                )}
                Download PDF
              </Button>
            )}
            {canRequestEvaluation &&
              evaluation?.status !== "completed" &&
              !evaluationPending && (
                <Button
                  onClick={requestEvaluation}
                  disabled={requestingEvaluation}
                >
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
            {canDeleteEvaluation && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Delete interview evaluation"
                title="Delete interview evaluation"
                onClick={() => setDeleteEvaluationDialogOpen(true)}
                disabled={deletingEvaluation}
                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                {deletingEvaluation ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <Trash2 className="size-4" />
                )}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {evaluation?.expiresAt && (
            <p className="mb-4 text-xs text-muted-foreground">
              Evaluation saved until {formatExpiry(evaluation.expiresAt)}.
            </p>
          )}
          {!evaluation && !canRequestEvaluation && (
            <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
              Evaluation becomes available after the interview ends.
            </p>
          )}
          {!evaluation && canRequestEvaluation && (
            <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
              No evaluation has been requested. You can review the transcript
              first, then start the report when you choose.
            </p>
          )}
          {evaluationPending && (
            <div className="space-y-4">
              <WorkerWorkflowProgress
                progress={evaluationWorkerProgress}
                status={
                  evaluation.status === "queued" ? "queued" : "processing"
                }
                title="Your interview report is being prepared."
                queuedMessage="Your saved answers are in the evaluation queue. The worker will assess them against the role and prepare your report."
                compactStageFill
                showStartingStageWhileWaiting
                fallbackStages={[
                  {
                    id: "prepare_context",
                    label: "Preparing interview context",
                  },
                  {
                    id: "evaluate_questions",
                    label: "Evaluating your answers",
                  },
                  {
                    id: "analyze_performance",
                    label: "Analyzing current performance",
                  },
                  {
                    id: "compare_adaptive_progress",
                    label: "Preparing report insights",
                  },
                  {
                    id: "generate_recommendations",
                    label: "Building improvement recommendations",
                  },
                  {
                    id: "finalize_evaluation",
                    label: "Finalizing evaluation report",
                  },
                ]}
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={cancelEvaluation}
                  disabled={cancellingEvaluation}
                >
                  {cancellingEvaluation ? (
                    <LoaderCircle className="animate-spin" />
                  ) : (
                    <Ban />
                  )}
                  {cancellingEvaluation ? "Cancelling..." : "Cancel evaluation"}
                </Button>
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
                {evaluation.errorMessage ||
                  "Try requesting the evaluation again."}
              </AlertDescription>
            </Alert>
          )}
          {evaluation?.status === "cancelled" && (
            <Alert>
              <AlertTitle>Evaluation cancelled</AlertTitle>
              <AlertDescription>
                You cancelled this evaluation. You can start it again whenever
                you are ready.
              </AlertDescription>
            </Alert>
          )}
          {evaluation?.status === "completed" && (
            <div className="space-y-5">
              <InterviewEvaluationReport
                evaluation={evaluation}
                turns={interview.turns}
                interviewMode={interview.interviewMode}
                projectContext={interview.projectContext}
                onBuildRoadmap={openLearningRoadmap}
                isBuildingRoadmap={creatingRoadmap}
                canBuildRoadmap={hasRoadmapEvidence}
              />
              <InterviewComparison
                sessionId={interview.id}
                interviewMode={interview.interviewMode}
                evaluation={evaluation}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={deleteEvaluationDialogOpen}
        onOpenChange={(open) => {
          if (!deletingEvaluation) setDeleteEvaluationDialogOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete this interview evaluation?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The evaluation report will be permanently deleted. Your interview,
              transcript, and session history will remain available, and you can
              request a new evaluation later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingEvaluation}>
              Keep evaluation
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void deleteEvaluation();
              }}
              disabled={deletingEvaluation}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deletingEvaluation && <LoaderCircle className="animate-spin" />}
              Delete evaluation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Card>
        <CardHeader>
          <CardTitle>Conversation transcript</CardTitle>
          <CardDescription>
            {interview.turns.length} saved turns from this session.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {interview.turns.length ? (
            <ScrollArea className="h-[min(65vh,700px)] rounded-xl border bg-muted/10 p-4 sm:p-5">
              <div className="space-y-5">
                {interview.turns.map((turn) => {
                  const isCandidate = turn.role === "user";
                  return (
                    <div
                      id={`transcript-turn-${turn.idx}`}
                      key={turn.idx}
                      className="flex scroll-mt-24 items-start gap-3"
                    >
                      <Avatar className="mt-0.5">
                        <AvatarFallback>
                          {isCandidate ? (
                            <UserRound className="size-4" />
                          ) : (
                            <Mic2 className="size-4" />
                          )}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium">
                            {isCandidate ? "You" : "AI interviewer"}
                          </p>
                          {turn.wasInterrupted && (
                            <Badge variant="outline">Interrupted</Badge>
                          )}
                        </div>
                        <div className="rounded-2xl rounded-tl-sm border bg-background p-4 text-sm leading-6 shadow-sm">
                          {turn.text}
                        </div>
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
