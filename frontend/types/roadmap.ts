export type RoadmapGenerationStatus =
  | "queued"
  | "processing"
  | "completed"
  | "failed";

export type RoadmapProgressStatus = "not_started" | "in_progress" | "completed";

export type RoadmapResource = {
  id?: string;
  type: "youtube" | "documentation" | "article" | "course" | "other";
  title: string;
  url: string;
  description?: string | null;
};

export type RoadmapStep = {
  id: string;
  type: "learn" | "practice" | "reflect" | "reassess";
  title: string;
  description: string;
  estimatedMinutes: number | null;
  documentationTopics: string[];
  status: RoadmapProgressStatus;
  resources: RoadmapResource[];
};

export type RoadmapGoal = {
  id: string;
  skill: string;
  title: string;
  rationale: string;
  evidence: string | null;
  priority: "high" | "medium" | "low";
  status: RoadmapProgressStatus;
  steps: RoadmapStep[];
};

export type LearningRoadmap = {
  id: string;
  sourceEvaluationId: string | null;
  title: string;
  summary: string | null;
  status: "active" | "completed" | "archived";
  generationStatus: RoadmapGenerationStatus;
  generationError: string | null;
  targetDurationWeeks: number | null;
  weeklyCommitmentMins: number | null;
  generatedAt: string | null;
  createdAt: string;
  expiresAt?: string;
  sourceEvaluationAvailable?: boolean;
  updatedAt: string;
  goals: RoadmapGoal[];
};
