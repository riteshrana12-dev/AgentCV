"use client";

import { motion, useReducedMotion } from "motion/react";
import { Check, CircleAlert, LoaderCircle, Sparkles } from "lucide-react";
import type { WorkerWorkflowProgress as Progress } from "@/types/workerWorkflow";

export function WorkerWorkflowProgress({
  progress,
  status,
  queuedMessage,
  title = "Your AI workflow is at work.",
  fallbackStages = [],
  showIndeterminateProgress = false,
}: {
  progress: Progress | null;
  status: "queued" | "processing" | "failed";
  queuedMessage: string;
  title?: string;
  fallbackStages?: { id: string; label: string }[];
  showIndeterminateProgress?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const stages = progress?.stages ?? fallbackStages.map((stage) => ({ ...stage, status: "pending" as const }));
  const showProgressBar = showIndeterminateProgress && status === "processing" && !progress?.stages?.length;
  const heading = status === "failed"
    ? "This run needs attention"
    : status === "queued"
      ? "Waiting for a worker"
      : title;

  return (
    <section
      className="overflow-hidden rounded-2xl border-2 border-foreground bg-card p-5 shadow-[var(--shadow-offset)] sm:p-6"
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
          <div
            role="progressbar"
            aria-label="Roadmap generation in progress"
            aria-valuetext="The worker is preparing the roadmap."
            className="h-2 overflow-hidden rounded-full border border-foreground/30 bg-muted"
          >
            <motion.div
              className="h-full w-1/3 rounded-full bg-primary"
              initial={false}
              animate={reduceMotion ? { x: "0%" } : { x: ["-100%", "300%"] }}
              transition={reduceMotion ? { duration: 0 } : { duration: 1.5, ease: "linear", repeat: Infinity }}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            The worker is building the plan and looking for learning videos. This page updates automatically when each stage reports progress.
          </p>
        </div>
      )}

      {!showProgressBar && stages.length > 0 && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {stages.map((stage, index) => (
            <motion.div
              key={stage.id}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.22, delay: reduceMotion ? 0 : index * 0.05 }}
              data-state={stage.status}
              className="flex min-w-0 items-start gap-3 rounded-xl border bg-background p-3 data-[state=running]:border-primary data-[state=running]:bg-primary/5 data-[state=completed]:border-emerald-700/40"
            >
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border bg-muted text-muted-foreground data-[state=running]:border-primary data-[state=running]:text-primary data-[state=completed]:border-emerald-700/50 data-[state=completed]:bg-emerald-500/10 data-[state=completed]:text-emerald-700 data-[state=failed]:text-destructive" data-state={stage.status}>
                {stage.status === "completed" ? <Check className="size-3.5" />
                  : stage.status === "running" ? <LoaderCircle className="size-3.5 animate-spin" />
                    : stage.status === "failed" ? <CircleAlert className="size-3.5" />
                      : <span className="size-1.5 rounded-full bg-current" />}
              </span>
              <span className="min-w-0">
                <span className="block break-words text-sm font-medium">{stage.label}</span>
                <span className="mt-0.5 block text-xs capitalize text-muted-foreground">
                  {stage.status === "pending" ? "Waiting" : stage.status === "running" ? "Working now" : stage.status === "completed" ? "Complete" : "Needs attention"}
                </span>
              </span>
            </motion.div>
          ))}
        </div>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        These updates come from the background worker. No completion percentage is estimated.
      </p>
    </section>
  );
}
