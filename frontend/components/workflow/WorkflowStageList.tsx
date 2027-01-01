"use client";

import { motion, useReducedMotion } from "motion/react";
import { Check, CircleAlert, LoaderCircle } from "lucide-react";
import type { CSSProperties } from "react";

export type WorkflowStage = {
  id: string;
  label: string;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  statusLabel?: string;
};

export function WorkflowStageList({
  stages,
}: {
  stages: WorkflowStage[];
}) {
  const reduceMotion = useReducedMotion();

  return (
    <div
      className="resume-studio-agent-list"
      style={
        {
          "--workflow-stage-columns": Math.min(stages.length, 6),
        } as CSSProperties & { "--workflow-stage-columns": number }
      }
    >
      {stages.map((stage, index) => (
        <motion.div
          key={stage.id}
          className="resume-studio-agent-node"
          data-state={stage.status}
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduceMotion ? 0 : 0.24,
            delay: reduceMotion ? 0 : index * 0.04,
          }}
        >
          <span className="resume-studio-agent-state" aria-hidden="true">
            {stage.status === "completed" ? (
              <Check />
            ) : stage.status === "running" ? (
              <LoaderCircle className="resume-studio-spin" />
            ) : stage.status === "failed" ? (
              <CircleAlert />
            ) : (
              <span />
            )}
          </span>
          <span className="resume-studio-agent-copy">
            <b>{stage.label}</b>
            <small>
              {stage.statusLabel ?? (stage.status === "running"
                ? "Working now"
                : stage.status === "completed"
                  ? "Complete"
                  : stage.status === "failed"
                    ? "Needs attention"
                    : "Waiting")}
            </small>
          </span>
          {index < stages.length - 1 && (
            <i
              className="resume-studio-agent-connector"
              data-complete={stage.status === "completed"}
              aria-hidden="true"
            />
          )}
        </motion.div>
      ))}
    </div>
  );
}
