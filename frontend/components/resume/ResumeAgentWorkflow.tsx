import { Sparkles } from "lucide-react";
import type { ResumeProgressStage } from "@/types/resume";
import { WorkflowStageList } from "@/components/workflow/WorkflowStageList";

export function ResumeAgentWorkflow({
  stages,
  status,
  message,
}: {
  stages: ResumeProgressStage[];
  status: "queued" | "processing" | "failed";
  message: string;
}) {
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
      <WorkflowStageList stages={stages} />
    </section>
  );
}
