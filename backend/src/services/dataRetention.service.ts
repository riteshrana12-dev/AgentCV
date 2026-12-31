import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import client from "../config/prismaClient";
import { deleteResumeDocuments } from "./resumeDocuments.service";
import {
  cancelInterviewJobsForSessions,
  cancelRoadmapJobs,
  cancelResumeTailoringJob,
} from "./workflowCancellation.service";
import {
  INTERVIEW_RETENTION_DAYS,
  RESUME_RETENTION_DAYS,
} from "./retentionPolicy.service";
import { deleteInterviewGithubPreparation } from "./interviewGithubContext.service";

const DELETE_BATCH_SIZE = 100;
const RETENTION_CLAIM_LEASE_MS = 10 * 60 * 1000;

function cutoffFromDays(days: number, now = new Date()): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

async function deleteExpiredResumes(cutoff: Date): Promise<number> {
  const staleClaimBefore = new Date(Date.now() - RETENTION_CLAIM_LEASE_MS);
  const expired = await client.resume.findMany({
    where: {
      OR: [
        { completedAt: { lte: cutoff } },
        { completedAt: null, createdAt: { lte: cutoff } },
        { retentionClaimedAt: { lt: staleClaimBefore } },
      ],
      AND: [
        {
          OR: [
            { retentionClaimedAt: null },
            { retentionClaimedAt: { lt: staleClaimBefore } },
          ],
        },
      ],
    },
    select: {
      id: true,
    },
    take: DELETE_BATCH_SIZE,
    orderBy: { createdAt: "asc" },
  });

  if (!expired.length) return 0;

  const ids = expired.map((resume) => resume.id);
  const claimedAt = new Date();
  const claimExpiredBefore = new Date(
    claimedAt.getTime() - RETENTION_CLAIM_LEASE_MS,
  );
  const claimToken = randomUUID();

  // Recheck expiry before claiming. A worker that completes at the same time
  // updates completedAt first, so its newly completed files survive.
  await client.resume.updateMany({
    where: {
      id: { in: ids },
      OR: [
        { retentionClaimedAt: null },
        { retentionClaimedAt: { lt: claimExpiredBefore } },
      ],
      AND: [
        {
          OR: [
            { completedAt: { lte: cutoff } },
            { completedAt: null, createdAt: { lte: cutoff } },
            { retentionClaimedAt: { lt: claimExpiredBefore } },
          ],
        },
      ],
    },
    data: { retentionClaimedAt: claimedAt, retentionClaimToken: claimToken },
  });

  const claimed = await client.resume.findMany({
    where: {
      id: { in: ids },
      retentionClaimToken: claimToken,
    },
    select: {
      id: true,
      originalResumePath: true,
      originalResumeUrl: true,
      tailoredResumeUrlPdf: true,
      tailoreResumeUrlDocx: true,
    },
  });
  if (!claimed.length) return 0;

  const claimedIds = claimed.map((resume) => resume.id);
  await Promise.all(
    claimedIds.map((resumeId) => cancelResumeTailoringJob(resumeId)),
  );
  await deleteResumeDocuments(claimed);

  await client.$transaction(async (tx) => {
    await tx.interviewSession.updateMany({
      where: { resumeId: { in: claimedIds } },
      // Interview sessions keep their own parsed resume context for their
      // 30-day interview history. Only detach the deleted tailoring record.
      data: { resumeId: null },
    });
    await tx.resume.deleteMany({
      where: { id: { in: claimedIds }, retentionClaimToken: claimToken },
    });
  });

  return claimed.length;
}

function expiredRoadmapWhere(cutoff: Date) {
  return {
    OR: [
      { completedAt: { lte: cutoff } },
      { completedAt: null, generatedAt: { lte: cutoff } },
      { completedAt: null, generatedAt: null, createdAt: { lte: cutoff } },
      {
        sourceEvaluation: {
          is: {
            OR: [
              { completedAt: { lte: cutoff } },
              { completedAt: null, createdAt: { lte: cutoff } },
            ],
          },
        },
      },
    ],
  };
}

async function deleteExpiredRoadmaps(cutoff: Date): Promise<number> {
  const expiredRoadmaps = await client.learningRoadmap.findMany({
    where: expiredRoadmapWhere(cutoff),
    select: { id: true },
    take: DELETE_BATCH_SIZE,
    orderBy: { createdAt: "asc" },
  });
  if (!expiredRoadmaps.length) return 0;

  const ids = expiredRoadmaps.map(({ id }) => id);
  await cancelRoadmapJobs(ids);
  const deleted = await client.learningRoadmap.deleteMany({
    where: { id: { in: ids }, ...expiredRoadmapWhere(cutoff) },
  });
  return deleted.count;
}

async function deleteExpiredInterviews(cutoff: Date, now: Date): Promise<number> {
  const expiredSessions = await client.$queryRaw<Array<{ id: string }>>`
    SELECT session."id"
    FROM "InterviewSession" AS session
    WHERE (
      COALESCE(
        CASE
          WHEN session."status" IN ('completed', 'abandoned')
            THEN COALESCE(session."endedAt", session."startedAt")
          ELSE session."startedAt"
        END
      ) <= ${cutoff}
      OR (
        session."status" = 'created'
        AND session."startedAt"
          + (session."duration" * interval '1 minute')
          + interval '30 minutes' <= ${now}
      )
    )
    ORDER BY session."startedAt" ASC
    LIMIT ${DELETE_BATCH_SIZE}
  `;

  if (!expiredSessions.length) return 0;
  const expiredIds = expiredSessions.map(({ id }) => id);
  await cancelInterviewJobsForSessions(expiredIds);

  const deletedSessions = await client.$transaction(async (tx) => {
    return tx.$queryRaw<Array<{ id: string }>>`
      DELETE FROM "InterviewSession" AS session
      WHERE session."id" IN (${Prisma.join(expiredIds)})
        AND (
          COALESCE(
            CASE
              WHEN session."status" IN ('completed', 'abandoned')
                THEN COALESCE(session."endedAt", session."startedAt")
              ELSE session."startedAt"
            END
          ) <= ${cutoff}
          OR (
            session."status" = 'created'
            AND session."startedAt"
              + (session."duration" * interval '1 minute')
              + interval '30 minutes' <= ${now}
          )
        )
      RETURNING session."id"
    `;
  });

  await Promise.all(
    deletedSessions.map(({ id }) => deleteInterviewGithubPreparation(id)),
  );

  return deletedSessions.length;
}

export async function deleteExpiredUserData(now = new Date()) {
  const resumeCutoff = cutoffFromDays(RESUME_RETENTION_DAYS, now);
  const interviewCutoff = cutoffFromDays(INTERVIEW_RETENTION_DAYS, now);
  const results = await Promise.allSettled([
    deleteExpiredResumes(resumeCutoff),
    deleteExpiredInterviews(interviewCutoff, now),
    deleteExpiredRoadmaps(interviewCutoff),
  ]);

  return {
    resumesDeleted: results[0].status === "fulfilled" ? results[0].value : 0,
    interviewsDeleted: results[1].status === "fulfilled" ? results[1].value : 0,
    roadmapsDeleted: results[2].status === "fulfilled" ? results[2].value : 0,
    failures: results.flatMap((result, index) =>
      result.status === "rejected"
            ? [
                {
                  category: ["resume", "interview", "roadmap"][index],
                  errorType:
                    result.reason instanceof Error &&
                    /^[A-Z0-9_]+$/.test(result.reason.message)
                      ? result.reason.message
                      : result.reason instanceof Error
                        ? result.reason.name
                        : "unknown_error",
                },
              ]
        : [],
    ),
  };
}
