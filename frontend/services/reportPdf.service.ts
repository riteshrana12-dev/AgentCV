import api from "@/config/api";

function savePdf(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export async function downloadInterviewEvaluationPdf(sessionId: string) {
  const response = await api.get<Blob>(
    `/interview/history/${encodeURIComponent(sessionId)}/evaluation.pdf`,
    { responseType: "blob" },
  );
  savePdf(response.data, "agentcv-interview-evaluation.pdf");
}

export async function downloadLearningRoadmapPdf(roadmapId: string) {
  const response = await api.get<Blob>(
    `/learning-roadmaps/${encodeURIComponent(roadmapId)}/report.pdf`,
    { responseType: "blob" },
  );
  savePdf(response.data, "agentcv-learning-roadmap.pdf");
}
