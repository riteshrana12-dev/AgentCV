import { motion, useReducedMotion } from "motion/react";
import { Check, CircleAlert, LoaderCircle, Sparkles } from "lucide-react";
import type { ResumeProgressStage } from "@/types/resume";

export function ResumeAgentWorkflow({
  stages,
  status,
  message,
}: {
  stages: ResumeProgressStage[];
  status: "queued" | "processing" | "failed";
  message: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <section className="resume-studio-workflow" aria-live="polite">
      <div className="resume-studio-workflow-heading">
        <span className="resume-studio-workflow-mark"><Sparkles aria-hidden="true" /></span>
        <div>
          <p className="resume-studio-eyebrow">AGENTCV WORKFLOW</p>
          <h2>{status === "queued" ? "In the processing queue" : status === "failed" ? "This run needs attention" : "Your AI team is at work."}</h2>
          <p>{message}</p>
        </div>
      </div>
      <div className="resume-studio-agent-list">
        {stages.map((stage, index) => (
          <motion.div
            key={stage.id}
            className="resume-studio-agent-node"
            data-state={stage.status}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.24, delay: reduceMotion ? 0 : index * 0.04 }}
          >
            <span className="resume-studio-agent-state" aria-hidden="true">
              {stage.status === "completed" ? <Check /> : stage.status === "running" ? <LoaderCircle className="resume-studio-spin" /> : stage.status === "failed" ? <CircleAlert /> : <span />}
            </span>
            <span className="resume-studio-agent-copy"><b>{stage.label}</b><small>{stage.status === "running" ? "Working now" : stage.status === "completed" ? "Complete" : stage.status === "failed" ? "Needs attention" : "Waiting"}</small></span>
            {index < stages.length - 1 && <i className="resume-studio-agent-connector" data-complete={stage.status === "completed"} aria-hidden="true" />}
          </motion.div>
        ))}
      </div>
      <p className="resume-studio-workflow-footnote">Stages update from the resume-processing worker. There is no estimated percentage.</p>
    </section>
  );
}
