import { Check, FileText, ScanSearch, Settings2, Sparkles, Download } from "lucide-react";

const steps = [
  { id: "configure", label: "Configure", icon: Settings2 },
  { id: "process", label: "Process", icon: Sparkles },
  { id: "analyze", label: "Analyze", icon: ScanSearch },
  { id: "review", label: "Review", icon: FileText },
  { id: "export", label: "Export", icon: Download },
] as const;

export function ResumeWorkspaceStepper({ current }: { current: string }) {
  const activeIndex = steps.findIndex((step) => step.id === current);
  return (
    <nav className="resume-studio-stepper" aria-label="Resume optimization stages">
      {steps.map(({ id, label, icon: Icon }, index) => {
        const complete = activeIndex >= 0 && index < activeIndex;
        const active = id === current;
        return (
          <div className="resume-studio-step" key={id} data-active={active} data-complete={complete} aria-current={active ? "step" : undefined}>
            <span className="resume-studio-step-icon">{complete ? <Check aria-hidden="true" /> : <Icon aria-hidden="true" />}</span>
            <span>{label}</span>
            {index < steps.length - 1 && <i aria-hidden="true" />}
          </div>
        );
      })}
    </nav>
  );
}
