"use client";

import { motion, useReducedMotion } from "motion/react";
import { Check, CircleAlert, LoaderCircle, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { WorkflowStageList } from "@/components/workflow/WorkflowStageList";
import type { WorkerWorkflowProgress as Progress } from "@/types/workerWorkflow";

export function WorkerWorkflowProgress({
  progress,
  status,
  queuedMessage,
  title = "Your AI workflow is at work.",
  fallbackStages = [],
  showIndeterminateProgress = false,
  progressStorageKey,
  useStageCompletionPercentage = false,
  compactStageFill = false,
  showStartingStageWhileWaiting = false,
}: {
  progress: Progress | null;
  status: "queued" | "processing" | "completed" | "failed";
  queuedMessage: string;
  title?: string;
  fallbackStages?: { id: string; label: string }[];
  showIndeterminateProgress?: boolean;
  progressStorageKey?: string;
  useStageCompletionPercentage?: boolean;
  compactStageFill?: boolean;
  showStartingStageWhileWaiting?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [percentage, setPercentage] = useState(() => {
    if (status === "completed") return 100;
    if (!progressStorageKey || typeof window === "undefined") return 0;
    try {
      const savedPercentage = Number(window.sessionStorage.getItem(progressStorageKey));
      return Number.isFinite(savedPercentage) ? Math.max(0, Math.min(95, savedPercentage)) : 0;
    } catch {
      return 0;
    }
  });
  const progressStartedAt = useRef<number | null>(null);
  const hasLiveStages = Boolean(progress?.stages?.length);
  const hasReportedWork = Boolean(
    progress?.stages.some((stage) => stage.status !== "pending"),
  );
  const showStartingStage =
    showStartingStageWhileWaiting &&
    !hasReportedWork &&
    (status === "queued" || status === "processing");
  const stageSource = progress?.stages.length
    ? progress.stages
    : fallbackStages.map((stage) => ({ ...stage, status: "pending" as const }));
  const stages = stageSource.map((stage, index) =>
    showStartingStage && index === 0 && stage.status === "pending"
      ? {
          ...stage,
          status: "running" as const,
          statusLabel: "Starting",
        }
      : stage,
  );
  const showProgressBar = showIndeterminateProgress && status !== "failed";
  const completedStages = stages.filter((stage) => stage.status === "completed").length;
  const stagePercentage = stages.length
    ? Math.round((completedStages / stages.length) * 100)
    : 0;
  const displayedPercentage = status === "completed"
    ? 100
    : useStageCompletionPercentage
      ? stagePercentage
      : percentage;

  useEffect(() => {
    if (!progressStorageKey) return;
    try {
      window.sessionStorage.setItem(
        progressStorageKey,
        String(displayedPercentage),
      );
    } catch {
      // Ignore storage restrictions; the in-page animation remains active.
    }
  }, [displayedPercentage, progressStorageKey]);

  useEffect(() => {
    if (!showProgressBar || useStageCompletionPercentage) {
      progressStartedAt.current = null;
      return;
    }
    if (status === "completed") return;

    progressStartedAt.current ??= Date.now();
    const update = () => {
      const elapsedMs = Date.now() - (progressStartedAt.current ?? Date.now());
      const estimate = Math.min(
        95,
        Math.round(95 * (1 - Math.exp(-elapsedMs / 65_000))),
      );
      setPercentage((current) => Math.max(current, estimate));
    };
    update();
    const interval = window.setInterval(update, 300);
    return () => window.clearInterval(interval);
  }, [showProgressBar, status, useStageCompletionPercentage]);

  const visibleStages =
    status === "completed"
      ? stages.map((stage) => ({
          ...stage,
          status: "completed" as const,
          statusLabel: undefined,
        }))
      : stages;
  const heading =
    status === "failed"
      ? "This run needs attention"
      : status === "queued"
        ? "Waiting for a worker"
        : title;

  return (
    <section
      className={`overflow-hidden rounded-2xl border-2 border-foreground bg-card shadow-[var(--shadow-offset)] ${compactStageFill ? "p-4 sm:p-5" : "p-5 sm:p-6"}`}
      aria-live="polite"
      aria-label="Background workflow progress"
    >
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-foreground bg-[#d4f849] text-[#111] shadow-[3px_3px_0_#111]">
          <Sparkles className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">
            AgentCV workflow
          </p>
          <h3 className="mt-1 text-lg font-semibold sm:text-xl">{heading}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {progress?.message ?? queuedMessage}
          </p>
        </div>
      </div>

      {showProgressBar && (
        <div className="mt-6 space-y-2" aria-live="polite">
          <div className="flex items-center gap-3">
            <div
              role="progressbar"
              aria-label="Roadmap generation progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={displayedPercentage}
              aria-valuetext={useStageCompletionPercentage
                ? `${displayedPercentage}% of evaluation stages completed`
                : `${displayedPercentage}% estimated progress${status === "completed" ? "; workflow ready" : "; waiting for the result"}`}
              className="h-2 min-w-0 flex-1 overflow-hidden rounded-full border border-foreground/30 bg-muted"
            >
              <motion.div
                className="h-full rounded-full bg-primary"
                initial={false}
                animate={{ width: `${displayedPercentage}%` }}
                transition={{
                  duration: reduceMotion ? 0 : 0.35,
                  ease: "linear",
                }}
              />
            </div>
            <span
              className="w-11 shrink-0 text-right font-mono text-sm font-bold tabular-nums"
              aria-hidden="true"
            >
              {displayedPercentage}%
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            {status === "completed"
              ? "Your roadmap and learning resources are ready."
              : "The worker is building the plan and looking for learning videos. This page updates automatically when the result is ready."}
          </p>
        </div>
      )}

      {(!showProgressBar || hasLiveStages) && visibleStages.length > 0 && (
        compactStageFill ? (
          <div className="mt-4">
            <WorkflowStageList stages={visibleStages} />
          </div>
        ) : <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleStages.map((stage, index) => (
            <motion.div
              key={stage.id}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: reduceMotion ? 0 : 0.22,
                delay: reduceMotion ? 0 : index * 0.05,
              }}
              data-state={stage.status}
              className={compactStageFill
                ? "flex min-h-[58px] min-w-0 items-center gap-2.5 overflow-hidden rounded-lg border px-3 py-2 data-[state=running]:border-[#a5c62d] data-[state=running]:bg-[#d4fa52]/25 data-[state=completed]:border-emerald-700/40 data-[state=completed]:bg-emerald-500/10 dark:data-[state=running]:bg-[#d4fa52]/15 dark:data-[state=completed]:bg-emerald-500/15"
                : "flex min-w-0 items-start gap-3 rounded-xl border bg-background p-3 data-[state=running]:border-primary data-[state=running]:bg-primary/5 data-[state=completed]:border-emerald-700/40"}
            >
              <span
                className={`grid size-6 shrink-0 place-items-center rounded-full border bg-muted text-muted-foreground data-[state=running]:border-primary data-[state=running]:text-primary data-[state=completed]:border-emerald-700/50 data-[state=completed]:bg-emerald-500/10 data-[state=completed]:text-emerald-700 data-[state=failed]:text-destructive ${compactStageFill ? "" : "mt-0.5"}`}
                data-state={stage.status}
              >
                {stage.status === "completed" ? (
                  <Check className="size-3.5" />
                ) : stage.status === "running" ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : stage.status === "failed" ? (
                  <CircleAlert className="size-3.5" />
                ) : (
                  <span className="size-1.5 rounded-full bg-current" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block break-words text-sm font-medium">
                  {stage.label}
                </span>
                <span className="mt-0.5 block text-xs capitalize text-muted-foreground">
                  {stage.status === "pending"
                    ? "Waiting"
                    : stage.status === "running"
                      ? "Working now"
                      : stage.status === "completed"
                        ? "Complete"
                        : "Needs attention"}
                </span>
              </span>
            </motion.div>
          ))}
        </div>
      )}
    </section>
  );
}
