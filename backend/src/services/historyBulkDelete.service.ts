import client from "../config/prismaClient";
import { cancelInterviewJobsForSessions } from "./workflowCancellation.service";
import { deleteOwnedResumeRecords } from "./resumeDeletion.service";
import { deleteInterviewGithubPreparation } from "./interviewGithubContext.service";

export async function bulkDeleteHistory(
  userId: string,
  interviewIds: string[],
  resumeIds: string[],
) {
  const ownedSessions = await client.interviewSession.findMany({
    where: { id: { in: interviewIds }, userId },
    select: { id: true },
  });
  const [deletedResumeCount] = await Promise.all([
    deleteOwnedResumeRecords(userId, resumeIds),
    cancelInterviewJobsForSessions(ownedSessions.map(({ id }) => id)),
  ]);

  const result = await client.$transaction(async (tx) => {
    const evaluations = interviewIds.length
      ? await tx.interviewEvaluation.findMany({
          where: {
            sessionId: { in: interviewIds },
            session: { userId },
          },
          select: { id: true },
        })
      : [];

    if (evaluations.length) {
      await tx.learningRoadmap.deleteMany({
        where: { sourceEvaluationId: { in: evaluations.map(({ id }) => id) } },
      });
    }

    const interviews = interviewIds.length
      ? await tx.interviewSession.deleteMany({
          where: { id: { in: interviewIds }, userId },
        })
      : { count: 0 };

    return {
      deletedInterviewCount: interviews.count,
      deletedResumeCount,
    };
  });

  await Promise.all(
    ownedSessions.map(({ id }) => deleteInterviewGithubPreparation(id)),
  );
  return result;
}
