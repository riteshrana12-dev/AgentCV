import api from "../config/api";
import client from "../config/prismaClient";
import { deleteInterviewRecoverySnapshot } from "./interviewRecoveryCache.service";

function workerHeaders() {
  const secret = process.env.WORKER_SECRET;
  return secret ? { "x-worker-secret": secret } : null;
}

async function cancelRemoteJob(
  path: string,
  data: Record<string, string>,
  workflow: string,
): Promise<void> {
  const headers = workerHeaders();
  if (!headers) return;
  try {
    await api.post(path, data, { headers, timeout: 5_000 });
  } catch (error) {
    console.warn(
      `Could not cancel ${workflow} job before source deletion:`,
      error instanceof Error ? error.message : "unknown_error",
    );
  }
}

export async function cancelResumeTailoringJob(resumeId: string) {
  await cancelRemoteJob(
    `resume/cancel/${encodeURIComponent(resumeId)}`,
    {},
    "resume tailoring",
  );
}

export async function cancelInterviewJobsForSessions(sessionIds: string[]) {
  if (!sessionIds.length) return;
  const [evaluations, roadmaps] = await Promise.all([
    client.interviewEvaluation.findMany({
      where: { sessionId: { in: sessionIds }, status: { in: ["queued", "processing"] } },
      select: { sessionId: true, jobId: true },
    }),
    client.learningRoadmap.findMany({
      where: {
        sourceEvaluation: { sessionId: { in: sessionIds } },
        generationStatus: { in: ["queued", "processing"] },
      },
      select: { id: true, jobId: true },
    }),
  ]);

  await Promise.all([
    ...evaluations.map(({ sessionId, jobId }) =>
      jobId
        ? cancelRemoteJob(
            "interview/evaluation-cancel",
            { interviewSessionId: sessionId, jobId },
            "interview evaluation",
          )
        : Promise.resolve(),
    ),
    ...roadmaps.map(({ id, jobId }) =>
      jobId
        ? cancelRemoteJob(
            "interview/roadmap-generation-cancel",
            { roadmapId: id, jobId },
            "roadmap generation",
          )
        : Promise.resolve(),
    ),
    ...sessionIds.map((sessionId) => deleteInterviewRecoverySnapshot(sessionId)),
  ]);
}

export async function cancelRoadmapJobs(roadmapIds: string[]) {
  if (!roadmapIds.length) return;
  const roadmaps = await client.learningRoadmap.findMany({
    where: { id: { in: roadmapIds }, generationStatus: { in: ["queued", "processing"] } },
    select: { id: true, jobId: true },
  });
  await Promise.all(
    roadmaps.map(({ id, jobId }) =>
      jobId
        ? cancelRemoteJob(
            "interview/roadmap-generation-cancel",
            { roadmapId: id, jobId },
            "roadmap generation",
          )
        : Promise.resolve(),
    ),
  );
}
