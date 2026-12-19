export type WorkerWorkflowStageStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed";

export type WorkerWorkflowProgress = {
  stage: string | null;
  message: string;
  stages: {
    id: string;
    label: string;
    status: WorkerWorkflowStageStatus;
  }[];
};
