"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  Ban,
  BookOpenCheck,
  Check,
  Clock3,
  LoaderCircle,
  Map,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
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
import {
  cancelLearningRoadmapGeneration,
  deleteLearningRoadmap,
  listLearningRoadmaps,
} from "@/services/learningRoadmap.service";
import type { LearningRoadmap } from "@/types/roadmap";

type ApiError = { response?: { data?: { message?: string } } };

function generationLabel(status: LearningRoadmap["generationStatus"]) {
  return status
    .replaceAll("_", " ")
    .replace(/^\w/, (value) => value.toUpperCase());
}

function roadmapProgress(roadmap: LearningRoadmap) {
  const steps = roadmap.goals.flatMap((goal) => goal.steps);
  const completed = steps.filter((step) => step.status === "completed").length;
  return { completed, total: steps.length };
}

function formatExpiry(value?: string) {
  if (!value) return "Retention date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Retention date unavailable"
    : `Saved until ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date)}`;
}

const metricAccents = [
  { fill: "bg-[#D4FA52]", icon: Map },
  { fill: "bg-[#C7B5FF]", icon: Clock3 },
  { fill: "bg-[#FFAD85]", icon: BookOpenCheck },
];

export function RoadmapDashboard() {
  const [roadmaps, setRoadmaps] = useState<LearningRoadmap[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedRoadmap, setSelectedRoadmap] =
    useState<LearningRoadmap | null>(null);
  const [selectedAction, setSelectedAction] = useState<"delete" | "cancel">(
    "delete",
  );
  const [deletingRoadmapId, setDeletingRoadmapId] = useState<string | null>(
    null,
  );
  const [cancellingRoadmapId, setCancellingRoadmapId] = useState<string | null>(
    null,
  );
  const reduceMotion = useReducedMotion();
  const deletedRoadmapIds = useRef(new Set<string>());

  const loadRoadmaps = useCallback(
    async (showLoading = true, silent = false) => {
      if (showLoading) {
        setLoading(true);
        setError("");
      }
      try {
        const items = await listLearningRoadmaps();
        // Ignore stale in-flight refreshes that resolve after a successful delete.
        setRoadmaps(
          items.filter((item) => !deletedRoadmapIds.current.has(item.id)),
        );
      } catch {
        if (!silent) {
          setError("Your learning roadmaps could not be loaded.");
          toast.error("Could not load learning roadmaps.");
        }
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadRoadmaps(false));
  }, [loadRoadmaps]);

  useEffect(() => {
    if (
      !roadmaps.some((roadmap) =>
        ["queued", "processing"].includes(roadmap.generationStatus),
      )
    )
      return;
    const timer = window.setInterval(
      () => void loadRoadmaps(false, true),
      3_000,
    );
    return () => window.clearInterval(timer);
  }, [loadRoadmaps, roadmaps]);

  const activeCount = roadmaps.filter(
    (roadmap) => roadmap.status === "active",
  ).length;
  const completedCount = roadmaps.filter(
    (roadmap) => roadmap.status === "completed",
  ).length;

  async function confirmDelete() {
    if (!selectedRoadmap || deletingRoadmapId) return;
    const roadmapId = selectedRoadmap.id;
    setDeletingRoadmapId(roadmapId);
    try {
      await deleteLearningRoadmap(roadmapId);
      deletedRoadmapIds.current.add(roadmapId);
      setRoadmaps((current) =>
        current.filter((roadmap) => roadmap.id !== roadmapId),
      );
      setSelectedRoadmap(null);
      toast.success("Learning roadmap deleted.");
    } catch (cause) {
      const message = (cause as ApiError).response?.data?.message;
      toast.error(message ?? "Could not delete this learning roadmap.");
    } finally {
      setDeletingRoadmapId(null);
    }
  }

  async function confirmCancel() {
    if (!selectedRoadmap || cancellingRoadmapId) return;
    const roadmapId = selectedRoadmap.id;
    setCancellingRoadmapId(roadmapId);
    try {
      const result = await cancelLearningRoadmapGeneration(roadmapId);
      setSelectedRoadmap(null);
      if (result.status === "cancelled") {
        deletedRoadmapIds.current.add(roadmapId);
        setRoadmaps((current) =>
          current.filter((roadmap) => roadmap.id !== roadmapId),
        );
        toast.success("Roadmap generation cancelled.");
      } else {
        toast.info(
          "The worker is stopping. This roadmap will disappear once it has stopped.",
        );
      }
    } catch (cause) {
      const message = (cause as ApiError).response?.data?.message;
      toast.error(message ?? "Could not cancel roadmap generation.");
      void loadRoadmaps(false);
    } finally {
      setCancellingRoadmapId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 sm:space-y-10">
      <motion.header
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.38 }}
        className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end"
      >
        <div className="min-w-0 space-y-4">
          <Badge className="gap-1.5 border-foreground bg-[#D4FA52] text-[#171717] hover:bg-[#D4FA52]">
            <Sparkles className="size-3.5" /> Career growth
          </Badge>
          <div className="max-w-3xl">
            <h1 className="break-words text-4xl font-bold leading-[1.02] tracking-[-0.055em] sm:text-5xl lg:text-6xl">
              Make the next step <span className="text-primary">count.</span>
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
              Learning roadmaps turn your interview evidence into practical
              goals, focused reading, and work you can practice.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          className="w-fit border-2 shadow-[var(--shadow-offset-sm)] transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          render={<Link href="/history?tab=interview" />}
        >
          <BookOpenCheck /> Review interview history
        </Button>
      </motion.header>

      <section
        aria-label="Roadmap totals"
        className="grid min-w-0 gap-4 sm:grid-cols-3"
      >
        {[
          { label: "Total plans", value: roadmaps.length },
          { label: "In progress", value: activeCount },
          { label: "Completed", value: completedCount },
        ].map((metric, index) => {
          const Icon = metricAccents[index].icon;
          return (
            <motion.div
              key={metric.label}
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: reduceMotion ? 0 : 0.28,
                delay: reduceMotion ? 0 : 0.06 + index * 0.07,
              }}
              whileHover={reduceMotion ? undefined : { y: -3 }}
              className="min-w-0"
            >
              <Card
                className={`h-full min-w-0 border-2 border-foreground ${metricAccents[index].fill} text-[#171717] shadow-[var(--shadow-offset)]`}
              >
                <CardContent className="flex min-h-32 items-center justify-between gap-4 p-5 sm:p-6">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#171717]/75">
                      {metric.label}
                    </p>
                    <p className="mt-2 font-mono text-4xl font-bold tabular-nums tracking-tight">
                      {metric.value}
                    </p>
                  </div>
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl border-2 border-foreground bg-[#F7F6F0] text-[#171717] shadow-[3px_3px_0_#171717]">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </section>

      <section aria-labelledby="roadmap-list-title" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Your library
            </p>
            <h2
              id="roadmap-list-title"
              className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl"
            >
              Your plans
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Each plan is tied to an interview evaluation.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadRoadmaps()}
            disabled={loading}
            className="border-2"
          >
            <RefreshCw className={loading ? "animate-spin" : ""} /> Refresh
          </Button>
        </div>

        {loading ? (
          <div
            className="grid min-w-0 gap-4 lg:grid-cols-2"
            aria-label="Loading roadmaps"
          >
            {[0, 1, 2, 3].map((item) => (
              <Card key={item} className="border-2">
                <CardHeader className="space-y-3">
                  <div className="flex justify-between gap-3">
                    <Skeleton className="h-6 w-24" />
                    <Skeleton className="h-5 w-28" />
                  </div>
                  <Skeleton className="h-8 w-3/4" />
                  <Skeleton className="h-14 w-full" />
                </CardHeader>
                <CardContent className="flex justify-between gap-4 border-t pt-4">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-9 w-24" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : error ? (
          <Card className="border-2 border-foreground shadow-[var(--shadow-offset-sm)]">
            <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
              <p className="text-sm text-muted-foreground">{error}</p>
              <Button variant="outline" onClick={() => void loadRoadmaps()}>
                <RefreshCw /> Try again
              </Button>
            </CardContent>
          </Card>
        ) : roadmaps.length === 0 ? (
          <Card className="overflow-hidden border-2 border-foreground shadow-[var(--shadow-offset)]">
            <CardContent className="relative grid gap-7 p-6 sm:p-9 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
              <div
                aria-hidden="true"
                className="absolute -right-5 -top-8 size-32 rotate-12 rounded-[2rem] border-2 border-foreground bg-[#C7B5FF]/45 sm:size-40"
              />
              <div className="relative min-w-0">
                <Badge variant="outline" className="mb-3">
                  Built from your interview
                </Badge>
                <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Your next steps, grounded in evidence.
                </h2>
                <p className="mt-2 max-w-2xl leading-7 text-muted-foreground">
                  Finish an interview evaluation, then create a roadmap with
                  role-specific goals, documentation topics, and optional video
                  resources.
                </p>
              </div>
              <Button
                className="relative w-full border-2 border-foreground shadow-[var(--shadow-offset-sm)] sm:w-auto"
                render={<Link href="/history?tab=interview" />}
              >
                Find a completed evaluation <ArrowUpRight />
              </Button>
            </CardContent>
          </Card>
        ) : (
          <motion.div layout className="grid min-w-0 gap-5 lg:grid-cols-2">
            <AnimatePresence mode="popLayout">
              {roadmaps.map((roadmap, index) => {
                const progress = roadmapProgress(roadmap);
                const accent = ["bg-[#D4FA52]", "bg-[#C7B5FF]", "bg-[#FFAD85]"][
                  index % 3
                ];
                return (
                  <motion.div
                    key={roadmap.id}
                    layout
                    initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      reduceMotion
                        ? undefined
                        : { opacity: 0, scale: 0.96, y: -6 }
                    }
                    transition={{
                      duration: reduceMotion ? 0 : 0.24,
                      delay: reduceMotion ? 0 : Math.min(index * 0.045, 0.25),
                    }}
                    className="min-w-0"
                  >
                    <Card className="group relative flex h-full min-w-0 flex-col overflow-hidden border-2 border-foreground shadow-[var(--shadow-offset)] transition-shadow duration-200 hover:shadow-[var(--shadow-offset-lg)]">
                      <Link
                        href={`/roadmaps/${encodeURIComponent(roadmap.id)}`}
                        aria-label={`Open learning roadmap: ${roadmap.title}`}
                        className="absolute inset-0 z-10 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
                      />
                      <CardHeader className="relative min-w-0 gap-4 pb-4">
                        <div className="flex min-w-0 items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <Badge
                              variant={
                                roadmap.generationStatus === "failed"
                                  ? "destructive"
                                  : roadmap.generationStatus === "completed"
                                    ? "success"
                                    : "secondary"
                              }
                            >
                              {generationLabel(roadmap.generationStatus)}
                            </Badge>
                            <span className="text-xs font-medium text-muted-foreground">
                              {roadmap.targetDurationWeeks
                                ? `${roadmap.targetDurationWeeks} week plan`
                                : "Personalized plan"}
                            </span>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            aria-label={`${roadmap.generationStatus === "queued" || roadmap.generationStatus === "processing" ? "Cancel generation for" : "Delete"} learning roadmap: ${roadmap.title}`}
                            title={`${roadmap.generationStatus === "queued" || roadmap.generationStatus === "processing" ? "Cancel generation" : "Delete"} ${roadmap.title}`}
                            disabled={
                              deletingRoadmapId === roadmap.id ||
                              cancellingRoadmapId === roadmap.id
                            }
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              setSelectedAction(
                                roadmap.generationStatus === "queued" ||
                                  roadmap.generationStatus === "processing"
                                  ? "cancel"
                                  : "delete",
                              );
                              setSelectedRoadmap(roadmap);
                            }}
                            className={`relative z-20 size-9 shrink-0 border-2 border-foreground bg-background shadow-[2px_2px_0_var(--foreground)] transition-[color,background,transform,box-shadow] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${roadmap.generationStatus === "queued" || roadmap.generationStatus === "processing" ? "text-amber-700 hover:bg-amber-500/10" : "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"}`}
                          >
                            {deletingRoadmapId === roadmap.id ||
                            cancellingRoadmapId === roadmap.id ? (
                              <LoaderCircle className="size-4 animate-spin" />
                            ) : roadmap.generationStatus === "queued" ||
                              roadmap.generationStatus === "processing" ? (
                              <Ban className="size-4" />
                            ) : (
                              <Trash2 className="size-4" />
                            )}
                          </Button>
                        </div>
                        <div className="min-w-0">
                          <CardTitle className="break-words text-xl leading-tight tracking-tight transition-colors group-hover:text-primary sm:text-2xl">
                            {roadmap.title}
                          </CardTitle>
                          {roadmap.summary && (
                            <CardDescription className="mt-2 whitespace-normal break-words leading-6 [overflow-wrap:anywhere]">
                              {roadmap.summary}
                            </CardDescription>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent className="relative mt-auto flex min-w-0 flex-wrap items-center justify-between gap-4 border-t bg-muted/20 pt-4">
                        <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={`size-2.5 rounded-sm border border-foreground ${accent}`}
                            />
                            {roadmap.goals.length}{" "}
                            {roadmap.goals.length === 1 ? "goal" : "goals"}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Check className="size-4" />
                            {progress.completed}/{progress.total} steps complete
                          </span>
                          <span className="basis-full text-xs">
                            {formatExpiry(roadmap.expiresAt)}
                          </span>
                        </div>
                        <Link
                          href={`/roadmaps/${encodeURIComponent(roadmap.id)}`}
                          className="relative z-20 inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border-2 border-foreground bg-foreground px-3 text-sm font-semibold text-background outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-3 focus-visible:ring-ring active:translate-y-0"
                        >
                          Open plan{" "}
                          <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                        </Link>
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </section>

      <AlertDialog
        open={!!selectedRoadmap}
        onOpenChange={(open) => {
          if (!open && !deletingRoadmapId && !cancellingRoadmapId)
            setSelectedRoadmap(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {selectedAction === "cancel"
                ? "Cancel roadmap generation?"
                : "Delete this learning roadmap?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {selectedAction === "cancel"
                ? "The worker will stop building this roadmap. Its queued record will be removed after the worker confirms it has stopped."
                : "This roadmap and its saved progress will be permanently removed. Your interview and evaluation report will remain in history."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={!!deletingRoadmapId || !!cancellingRoadmapId}
            >
              {selectedAction === "cancel" ? "Keep generating" : "Keep roadmap"}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                if (selectedAction === "cancel") void confirmCancel();
                else void confirmDelete();
              }}
              disabled={!!deletingRoadmapId || !!cancellingRoadmapId}
              className={
                selectedAction === "cancel"
                  ? "bg-amber-600 text-white hover:bg-amber-700"
                  : "bg-destructive text-white hover:bg-destructive/90"
              }
            >
              {(deletingRoadmapId || cancellingRoadmapId) && (
                <LoaderCircle className="animate-spin" />
              )}
              {selectedAction === "cancel"
                ? "Cancel generation"
                : "Delete roadmap"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
