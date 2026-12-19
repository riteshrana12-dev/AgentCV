"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpenText,
  Check,
  CheckCircle2,
  Clock3,
  ExternalLink,
  LoaderCircle,
  Map,
  RefreshCw,
  Trash2,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/config/api";
import { authenticatedFetch } from "@/services/authenticatedFetch";
import {
  deleteLearningRoadmap,
  getLearningRoadmap,
  updateRoadmapProgress,
} from "@/services/learningRoadmap.service";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  LearningRoadmap,
  RoadmapGoal,
  RoadmapProgressStatus,
  RoadmapStep,
} from "@/types/roadmap";
import type { WorkerWorkflowProgress } from "@/types/workerWorkflow";
import { WorkerWorkflowProgress as WorkerWorkflowProgressView } from "@/components/workflow/WorkerWorkflowProgress";

type ApiError = { response?: { data?: { message?: string } } };

function statusText(status: string) {
  return status
    .replaceAll("_", " ")
    .replace(/^\w/, (value) => value.toUpperCase());
}

function priorityClass(priority: RoadmapGoal["priority"]) {
  if (priority === "high")
    return "border-foreground bg-[#ffa678] text-[#111] dark:bg-[#ffa678] dark:text-[#111]";
  if (priority === "medium")
    return "border-foreground bg-[#d4f849] text-[#111] dark:bg-[#d4f849] dark:text-[#111]";
  return "border-foreground bg-[#b8b3f8] text-[#111] dark:bg-[#b8b3f8] dark:text-[#111]";
}

function formatMinutes(value: number | null) {
  if (!value) return null;
  return value >= 60
    ? `${Math.floor(value / 60)} hr${value >= 120 ? "s" : ""}${value % 60 ? ` ${value % 60} min` : ""}`
    : `${value} min`;
}

function roadmapCounts(roadmap: LearningRoadmap) {
  const steps = roadmap.goals.flatMap((goal) => goal.steps);
  return {
    goals: roadmap.goals.length,
    steps: steps.length,
    completed: steps.filter((step) => step.status === "completed").length,
  };
}

export function RoadmapDetail() {
  const params = useParams<{ roadmapId: string }>();
  const router = useRouter();
  const roadmapId = params.roadmapId;
  const [roadmap, setRoadmap] = useState<LearningRoadmap | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [streamError, setStreamError] = useState("");
  const [workerProgress, setWorkerProgress] = useState<WorkerWorkflowProgress | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());

  const refreshRoadmap = useCallback(async () => {
    setRefreshing(true);
    setLoadError("");
    try {
      setRoadmap(await getLearningRoadmap(roadmapId));
    } catch (error) {
      const message = (error as ApiError).response?.data?.message;
      setLoadError(message ?? "This learning roadmap could not be loaded.");
    } finally {
      setRefreshing(false);
    }
  }, [roadmapId]);

  useEffect(() => {
    let active = true;
    getLearningRoadmap(roadmapId)
      .then((value) => {
        if (active) {
          setRoadmap(value);
          setLoadError("");
        }
      })
      .catch((error: ApiError) => {
        if (active)
          setLoadError(
            error.response?.data?.message ??
              "This learning roadmap could not be loaded.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [roadmapId]);

  const generationStatus = roadmap?.generationStatus;
  useEffect(() => {
    if (
      !roadmapId ||
      (generationStatus !== "queued" && generationStatus !== "processing")
    )
      return;

    const controller = new AbortController();
    let cancelled = false;

    async function readRoadmapStream() {
      try {
        const baseUrl = (
          api.defaults.baseURL || "http://localhost:3001/api/v1"
        ).replace(/\/+$/, "");
        const response = await authenticatedFetch(
          `${baseUrl}/learning-roadmaps/${encodeURIComponent(roadmapId)}/events`,
          {
            headers: { Accept: "text/event-stream" },
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!response.ok)
          throw new Error(
            `Could not connect to roadmap updates (HTTP ${response.status}).`,
          );
        if (!response.body)
          throw new Error("The browser could not read roadmap updates.");

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let boundary = buffer.indexOf("\n\n");
          while (boundary !== -1) {
            const message = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            const eventName = message.match(/^event:\s*(.+)$/m)?.[1]?.trim();
            const data = message
              .split(/\r?\n/)
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trim())
              .join("\n");
            if (data) {
              if (eventName === "roadmap") {
                const event = JSON.parse(data) as {
                  roadmap?: Partial<LearningRoadmap>;
                  progress?: WorkerWorkflowProgress | null;
                } & Partial<LearningRoadmap>;
                const nextRoadmap = event.roadmap ?? event;
                setWorkerProgress(event.progress ?? null);
                setRoadmap((current) =>
                  current
                    ? { ...current, ...nextRoadmap }
                    : (nextRoadmap as LearningRoadmap),
                );
                setStreamError("");
              } else if (eventName === "connection") {
                const update = JSON.parse(data) as { message?: string };
                setStreamError(
                  update.message ??
                    "Roadmap updates are temporarily unavailable.",
                );
              }
            }
            boundary = buffer.indexOf("\n\n");
          }
        }
      } catch (error) {
        if (!cancelled && !controller.signal.aborted) {
          setStreamError(
            error instanceof Error
              ? error.message
              : "Live roadmap updates stopped.",
          );
        }
      }
    }

    void readRoadmapStream();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [generationStatus, roadmapId]);

  const counts = useMemo(
    () => (roadmap ? roadmapCounts(roadmap) : null),
    [roadmap],
  );
  const progressPercent = counts?.steps
    ? Math.round((counts.completed / counts.steps) * 100)
    : 0;

  async function setProgress(
    kind: "goal" | "step",
    item: RoadmapGoal | RoadmapStep,
    nextStatus: RoadmapProgressStatus,
  ) {
    if (!roadmap || updatingIds.has(item.id)) return;
    setUpdatingIds((current) => new Set(current).add(item.id));
    try {
      setRoadmap(
        await updateRoadmapProgress(roadmap.id, kind, item.id, nextStatus),
      );
    } catch (error) {
      toast.error(
        (error as ApiError).response?.data?.message ??
          "Could not save this progress update.",
      );
    } finally {
      setUpdatingIds((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
    }
  }

  async function removeRoadmap() {
    if (!roadmap) return;
    setDeleting(true);
    try {
      await deleteLearningRoadmap(roadmap.id);
      toast.success("Learning roadmap deleted.");
      setDeleteDialogOpen(false);
      router.replace("/roadmaps");
    } catch {
      toast.error("Could not delete this learning roadmap.");
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div
        className="mx-auto w-full max-w-5xl space-y-5"
        aria-label="Loading learning roadmap"
      >
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (loadError || !roadmap) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <Button variant="ghost" render={<Link href="/roadmaps" />}>
          <ArrowLeft /> All roadmaps
        </Button>
        <Alert variant="destructive">
          <AlertTitle>Roadmap unavailable</AlertTitle>
          <AlertDescription>
            {loadError || "This roadmap could not be found."}
          </AlertDescription>
        </Alert>
        <Button
          variant="outline"
          onClick={() => void refreshRoadmap()}
          disabled={refreshing}
        >
          <RefreshCw className={refreshing ? "animate-spin" : ""} /> Try again
        </Button>
      </div>
    );
  }

  if (roadmap.generationStatus !== "completed") {
    const failed = roadmap.generationStatus === "failed";
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <Button variant="ghost" render={<Link href="/roadmaps" />}>
          <ArrowLeft /> All roadmaps
        </Button>
        <Card className="overflow-hidden border-foreground shadow-[var(--shadow-offset)]">
          <CardHeader className="gap-4 border-b bg-muted/30 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-2">
              <Badge variant={failed ? "destructive" : "secondary"}>
                {statusText(roadmap.generationStatus)}
              </Badge>
              <CardTitle className="break-words text-2xl">
                {roadmap.title}
              </CardTitle>
              <CardDescription className="leading-6">
                {failed
                  ? "The roadmap could not be completed."
                  : "Your interview evidence is being turned into a practical career plan."}
              </CardDescription>
            </div>
            {!failed && (
              <LoaderCircle
                className="size-6 shrink-0 animate-spin text-primary"
                aria-label="Roadmap is generating"
              />
            )}
          </CardHeader>
          <CardContent className="space-y-4 p-5 sm:p-7">
            {failed ? (
              <Alert variant="destructive">
                <AlertTitle>Generation failed</AlertTitle>
                <AlertDescription>
                  {roadmap.generationError ||
                    "Please try generating the roadmap again from the interview report."}
                </AlertDescription>
              </Alert>
            ) : (
              <WorkerWorkflowProgressView
                progress={workerProgress}
                status={roadmap.generationStatus === "queued" ? "queued" : "processing"}
                title="Your roadmap is taking shape."
                queuedMessage="The worker will build your plan from the interview evidence, then search for learning videos."
                fallbackStages={[
                  { id: "generate_plan", label: "Build a personalized learning plan" },
                  { id: "find_resources", label: "Find relevant learning videos" },
                  { id: "prepare_result", label: "Save the roadmap and resources" },
                ]}
              />
            )}
            {streamError && (
              <Alert>
                <AlertTitle>Live updates paused</AlertTitle>
                <AlertDescription>
                  {streamError} Refresh the status to check again.
                </AlertDescription>
              </Alert>
            )}
            <Button
              variant="outline"
              onClick={() => void refreshRoadmap()}
              disabled={refreshing}
            >
              <RefreshCw className={refreshing ? "animate-spin" : ""} /> Refresh
              status
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" render={<Link href="/roadmaps" />}>
          <ArrowLeft /> All roadmaps
        </Button>
        <Button
          variant="ghost"
          className="text-muted-foreground hover:text-destructive"
          onClick={() => setDeleteDialogOpen(true)}
          disabled={deleting}
        >
          {deleting ? <LoaderCircle className="animate-spin" /> : <Trash2 />}{" "}
          Delete roadmap
        </Button>
      </div>

      <Card className="min-w-0 overflow-hidden border-foreground shadow-[var(--shadow-offset)]">
        <CardHeader className="gap-5 bg-primary/[0.08] p-5 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="border-foreground bg-[#d4f849] text-[#111] hover:bg-[#d4f849] dark:bg-[#d4f849] dark:text-[#111]">
              <Map className="mr-1 size-3" /> Personalized roadmap
            </Badge>
            <Badge
              variant={roadmap.status === "completed" ? "success" : "outline"}
            >
              {statusText(roadmap.status)}
            </Badge>
          </div>
          <div className="min-w-0">
            <CardTitle className="break-words text-3xl leading-tight sm:text-4xl">
              {roadmap.title}
            </CardTitle>
            {roadmap.summary && (
              <CardDescription className="mt-3 max-w-3xl break-words text-base leading-7">
                {roadmap.summary}
              </CardDescription>
            )}
          </div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-3">
            <div className="min-w-0 rounded-xl border bg-background/80 p-3">
              <p className="text-xs text-muted-foreground">Plan length</p>
              <p className="mt-1 break-words font-semibold">
                {roadmap.targetDurationWeeks
                  ? `${roadmap.targetDurationWeeks} weeks`
                  : "Flexible"}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border bg-background/80 p-3">
              <p className="text-xs text-muted-foreground">Weekly commitment</p>
              <p className="mt-1 break-words font-semibold">
                {roadmap.weeklyCommitmentMins
                  ? formatMinutes(roadmap.weeklyCommitmentMins)
                  : "Set your pace"}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border bg-background/80 p-3">
              <p className="text-xs text-muted-foreground">Your progress</p>
              <p className="mt-1 break-words font-semibold tabular-nums">
                {counts?.completed ?? 0} of {counts?.steps ?? 0} steps ·{" "}
                {progressPercent}%
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </CardHeader>
      </Card>

      {roadmap.goals.map((goal, index) => (
        <GoalCard
          key={goal.id}
          goal={goal}
          index={index}
          updatingIds={updatingIds}
          onProgress={(item, status) => void setProgress("step", item, status)}
        />
      ))}

      {roadmap.goals.length === 0 && (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            This roadmap has no learning goals yet.
          </CardContent>
        </Card>
      )}
      <p className="text-center text-xs leading-5 text-muted-foreground">
        Progress is saved to your account. You can return to this plan from
        Roadmaps.
      </p>

      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          if (!deleting) setDeleteDialogOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this learning roadmap?</AlertDialogTitle>
            <AlertDialogDescription>
              This roadmap and its saved progress will be permanently removed.
              Your interview and evaluation report will remain in history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Keep roadmap</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void removeRoadmap();
              }}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting && <LoaderCircle className="animate-spin" />}
              Delete roadmap
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function GoalCard({
  goal,
  index,
  updatingIds,
  onProgress,
}: {
  goal: RoadmapGoal;
  index: number;
  updatingIds: Set<string>;
  onProgress: (step: RoadmapStep, status: RoadmapProgressStatus) => void;
}) {
  const accent =
    index % 3 === 0
      ? "border-l-[#d4f849]"
      : index % 3 === 1
        ? "border-l-[#b8b3f8]"
        : "border-l-[#ffa678]";
  const completeSteps = goal.steps.filter(
    (step) => step.status === "completed",
  ).length;

  return (
    <Card className={`min-w-0 border-l-4 ${accent}`}>
      <CardHeader className="min-w-0 gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              Goal {String(index + 1).padStart(2, "0")}
            </Badge>
            <Badge className={priorityClass(goal.priority)}>
              {goal.priority} priority
            </Badge>
          </div>
          <CardTitle className="break-words text-xl">{goal.title}</CardTitle>
          <CardDescription className="break-words leading-6">
            {goal.rationale}
          </CardDescription>
        </div>
        <Badge
          variant={goal.status === "completed" ? "success" : "secondary"}
          className="shrink-0"
        >
          {completeSteps}/{goal.steps.length} steps
        </Badge>
      </CardHeader>
      <CardContent className="min-w-0 space-y-5">
        <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{goal.skill}</Badge>
            </div>
            {goal.evidence && (
              <div className="min-w-0 rounded-xl border bg-muted/30 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Why this is in your plan
                </p>
                <p className="mt-2 break-words text-sm leading-6">
                  {goal.evidence}
                </p>
              </div>
            )}
          </div>
          <div className="min-w-0 space-y-3">
            <h3 className="font-semibold">Your steps</h3>
            {goal.steps.map((step) => (
              <StepCard
                key={step.id}
                step={step}
                updating={updatingIds.has(step.id)}
                onToggle={() =>
                  onProgress(
                    step,
                    step.status === "completed" ? "not_started" : "completed",
                  )
                }
              />
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function StepCard({
  step,
  updating,
  onToggle,
}: {
  step: RoadmapStep;
  updating: boolean;
  onToggle: () => void;
}) {
  const done = step.status === "completed";
  return (
    <article
      className={`min-w-0 rounded-xl border p-4 transition-colors ${done ? "bg-primary/[0.07]" : "bg-card"}`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={`${done ? "Mark incomplete" : "Mark complete"}: ${step.title}`}
          disabled={updating}
          onClick={onToggle}
          className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md border-2 transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-50 ${done ? "border-foreground bg-primary text-primary-foreground" : "border-muted-foreground/50 bg-background hover:border-foreground"}`}
        >
          {updating ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : done ? (
            <Check className="size-4" />
          ) : null}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="capitalize">
                  {step.type}
                </Badge>
                {formatMinutes(step.estimatedMinutes) && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock3 className="size-3.5" />
                    {formatMinutes(step.estimatedMinutes)}
                  </span>
                )}
              </div>
              <h4
                className={`mt-2 break-words font-semibold ${done ? "text-muted-foreground line-through" : ""}`}
              >
                {step.title}
              </h4>
            </div>
            {done && (
              <CheckCircle2
                className="mt-1 size-4 shrink-0 text-primary"
                aria-label="Completed"
              />
            )}
          </div>
          <p className="mt-2 break-words text-sm leading-6 text-muted-foreground">
            {step.description}
          </p>

          {!!step.documentationTopics?.length && (
            <div className="mt-4 min-w-0 rounded-lg border bg-[#b8b3f8]/20 p-3 dark:bg-[#b8b3f8]/15">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <BookOpenText className="size-4 shrink-0" /> Documentation
                topics to read
              </p>
              <ul className="mt-2 space-y-1.5 pl-5 text-sm leading-6 marker:text-foreground">
                {step.documentationTopics.map((topic) => (
                  <li
                    key={topic}
                    className="break-words [overflow-wrap:anywhere]"
                  >
                    {topic}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!!step.resources?.length && (
            <div className="mt-4 min-w-0 space-y-2">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Video className="size-4 shrink-0" /> Learning videos
              </p>
              {step.resources.map((resource) => (
                <a
                  key={resource.id ?? resource.url}
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group/resource flex min-w-0 items-start justify-between gap-3 rounded-lg border bg-muted/30 p-3 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-medium group-hover/resource:underline [overflow-wrap:anywhere]">
                      {resource.title}
                    </span>
                    {resource.description && (
                      <span className="mt-1 block break-words text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
                        {resource.description}
                      </span>
                    )}
                  </span>
                  <ExternalLink className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
