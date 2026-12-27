import { randomUUID } from "node:crypto";
import client from "../config/prismaClient";
import { deleteResumeDocuments } from "./resumeDocuments.service";
import { cancelResumeTailoringJob } from "./workflowCancellation.service";

export async function deleteOwnedResumeRecords(
  userId: string,
  requestedIds: string[],
): Promise<number> {
  const resumeIds = [...new Set(requestedIds)];
  if (!resumeIds.length) return 0;

  const claimToken = randomUUID();
  const claimedAt = new Date();
  const claimed = await client.resume.updateMany({
    where: {
      id: { in: resumeIds },
      userId,
      retentionClaimedAt: null,
    },
    data: { retentionClaimedAt: claimedAt, retentionClaimToken: claimToken },
  });
  if (!claimed.count) return 0;

  const resumes = await client.resume.findMany({
    where: { id: { in: resumeIds }, userId, retentionClaimToken: claimToken },
    select: {
      id: true,
      originalResumePath: true,
      originalResumeUrl: true,
      tailoredResumeUrlPdf: true,
      tailoreResumeUrlDocx: true,
    },
  });
  if (!resumes.length) return 0;

  await Promise.all(resumes.map(({ id }) => cancelResumeTailoringJob(id)));
  await deleteResumeDocuments(resumes);

  return client.$transaction(async (tx) => {
    const ids = resumes.map(({ id }) => id);
    await tx.interviewSession.updateMany({
      where: { resumeId: { in: ids }, userId },
      data: { resumeId: null },
    });
    const deleted = await tx.resume.deleteMany({
      where: { id: { in: ids }, userId, retentionClaimToken: claimToken },
    });
    return deleted.count;
  });
}
