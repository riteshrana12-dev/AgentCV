import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import "./workspace.css";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
