import api from "@/config/api";
import type { LearningRoadmap } from "@/types/roadmap";

type ApiEnvelope<T> = { success: boolean; data: T };

export async function listLearningRoadmaps() {
  const response =
    await api.get<ApiEnvelope<LearningRoadmap[]>>("/learning-roadmaps");
  return response.data.data;
}

export async function getLearningRoadmap(roadmapId: string) {
  const response = await api.get<ApiEnvelope<LearningRoadmap>>(
    `/learning-roadmaps/${encodeURIComponent(roadmapId)}`,
  );
  return response.data.data;
}

export async function createRoadmapFromInterview(sessionId: string) {
  const response = await api.post<ApiEnvelope<LearningRoadmap>>(
    `/learning-roadmaps/interview/${encodeURIComponent(sessionId)}`,
  );
  return response.data.data;
}

export async function updateRoadmapProgress(
  roadmapId: string,
  kind: "goal" | "step",
  itemId: string,
  status: "not_started" | "in_progress" | "completed",
) {
  const response = await api.patch<ApiEnvelope<LearningRoadmap>>(
    `/learning-roadmaps/${encodeURIComponent(roadmapId)}/progress`,
    { kind, itemId, status },
  );
  return response.data.data;
}

export async function deleteLearningRoadmap(roadmapId: string) {
  await api.delete(`/learning-roadmaps/${encodeURIComponent(roadmapId)}`);
}

export async function cancelLearningRoadmapGeneration(roadmapId: string) {
  const response = await api.post<{
    success: boolean;
    status: "cancelled" | "cancellation_requested";
    message: string;
  }>(`/learning-roadmaps/${encodeURIComponent(roadmapId)}/cancel`);
  return response.data;
}
