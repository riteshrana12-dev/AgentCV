import { z } from "zod";
import client from "../config/prismaClient";
import api from "../config/api";
import {
  getInterviewExpiresAt,
  getRoadmapExpiresAt,
  INTERVIEW_RETENTION_DAYS,
} from "./retentionPolicy.service";

function presentRoadmap<
  T extends {
    sourceEvaluationId: string | null;
    completedAt: Date | null;
    generatedAt: Date | null;
    createdAt: Date;
    sourceEvaluation?: { completedAt: Date | null; createdAt: Date } | null;
  },
>(roadmap: T) {
  return {
    ...roadmap,
    expiresAt: getRoadmapExpiresAt(roadmap).toISOString(),
    sourceEvaluationAvailable: Boolean(roadmap.sourceEvaluationId),
  };
}

const roadmapResponseSchema = z.object({
  title: z.string().min(1),
  summary: z.string().nullable().optional(),
  targetDurationWeeks: z.number().int().positive().nullable().optional(),
  weeklyCommitmentMins: z.number().int().positive().nullable().optional(),
  goals: z
    .array(
      z.object({
        skill: z.string().min(1),
        title: z.string().min(1),
        rationale: z.string().min(1),
        evidence: z.string().nullable().optional(),
        priority: z.enum(["high", "medium", "low"]).default("medium"),
        steps: z
          .array(
            z.object({
              type: z
                .enum(["learn", "practice", "reflect", "reassess"])
                .default("learn"),
              title: z.string().min(1),
              description: z.string().min(1),
              estimatedMinutes: z
                .number()
                .int()
                .positive()
                .nullable()
                .optional(),
              documentationTopics: z
                .array(z.string().min(1).max(300))
                .max(5)
                .default([]),
              resources: z
                .array(
                  z.object({
                    type: z.enum([
                      "youtube",
                      "documentation",
                      "article",
                      "course",
                      "other",
                    ]),
                    title: z.string().min(1),
                    url: z.string().url(),
                    description: z.string().nullable().optional(),
                  }),
                )
                .default([]),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

export async function generateLearningRoadmap(
  userId: string,
  sessionId: string,
) {
  const interview = await client.interviewSession.findFirst({
    where: { id: sessionId, userId },
    include: { evaluation: true, turns: { orderBy: { idx: "asc" } } },
  });
  if (!interview) throw new Error("INTERVIEW_NOT_FOUND");
  if (getInterviewExpiresAt(interview, interview.evaluation) <= new Date())
    throw new Error("INTERVIEW_EXPIRED");
  if (interview.evaluation?.status !== "completed")
    throw new Error("EVALUATION_NOT_COMPLETED");
  if (!interview.turns.some((turn) => turn.role === "user" && turn.text.trim()))
    throw new Error("NO_CANDIDATE_TURNS");

  const existing = await client.learningRoadmap.findFirst({
    where: {
      userId,
      sourceEvaluationId: interview.evaluation.id,
      generationStatus: { in: ["queued", "processing", "completed"] },
    },
    include: {
      goals: {
        orderBy: { sortOrder: "asc" },
        include: {
          steps: {
            orderBy: { sortOrder: "asc" },
            include: { resources: true },
          },
        },
      },
      sourceEvaluation: {
        select: {
          completedAt: true,
          createdAt: true,
          session: { select: { status: true, startedAt: true, endedAt: true } },
        },
      },
    },
  });
  if (existing) return { roadmap: presentRoadmap(existing), created: false };

  const roadmap = await client.learningRoadmap.create({
    data: {
      userId,
      sourceEvaluationId: interview.evaluation.id,
      title: `Learning roadmap: ${interview.position}`,
      status: "active",
      generationStatus: "queued",
    },
  });
  let submittedJobId: string | null = null;
  try {
    const nodeHost = process.env.NODEJS_HOST?.replace(/\/+$/, "");
    const workerSecret = process.env.WORKER_SECRET;
    if (!nodeHost || !workerSecret)
      throw new Error("Roadmap callback is not configured.");
    const callbackUrl = `${nodeHost}/api/v1/learning-roadmaps/${roadmap.id}/callback`;
    const queueResponse = await api.post(
      "interview/learning-roadmap",
      {
        roadmapId: roadmap.id,
        interviewSessionId: interview.id,
        position: interview.position,
        interviewType: interview.interviewType,
        interviewLevel: interview.difficulty,
        jobDescription: interview.jd ?? "",
        evaluation: interview.evaluation,
        callbackUrl,
        turns: interview.turns.map(({ idx, role, text, wasInterrupted }) => ({
          idx,
          role,
          text,
          wasInterrupted,
        })),
      },
      { timeout: 10_000, headers: { "x-worker-secret": workerSecret } },
    );
    const jobId = z.string().min(1).parse(queueResponse.data?.jobId);
    submittedJobId = jobId;
    const queuedRoadmap = await client.learningRoadmap.updateMany({
      where: {
        id: roadmap.id,
        generationStatus: "queued",
        jobId: null,
      },
      data: { generationStatus: "processing", jobId },
    });
    const latestRoadmap = await client.learningRoadmap.findUnique({
      where: { id: roadmap.id },
      include: {
        sourceEvaluation: {
          select: {
            completedAt: true,
            createdAt: true,
            session: {
              select: { status: true, startedAt: true, endedAt: true },
            },
          },
        },
        goals: {
          orderBy: { sortOrder: "asc" },
          include: {
            steps: {
              orderBy: { sortOrder: "asc" },
              include: { resources: true },
            },
          },
        },
      },
    });
    if (!latestRoadmap) throw new Error("ROADMAP_SOURCE_DELETED");
    if (
      !queuedRoadmap.count &&
      latestRoadmap.generationStatus !== "completed"
    ) {
      throw new Error("ROADMAP_JOB_STATE_CHANGED");
    }
    return { roadmap: presentRoadmap(latestRoadmap), created: true };
  } catch (error) {
    if (submittedJobId && process.env.WORKER_SECRET) {
      await api
        .post(
          "interview/roadmap-generation-cancel",
          { roadmapId: roadmap.id, jobId: submittedJobId },
          {
            headers: { "x-worker-secret": process.env.WORKER_SECRET },
            timeout: 5_000,
          },
        )
        .catch((cancelError) => {
          console.warn(
            "Could not cancel roadmap job after source creation failed:",
            cancelError instanceof Error
              ? cancelError.message
              : "unknown_error",
          );
        });
    }
    await client.learningRoadmap.deleteMany({
      where: { id: roadmap.id, userId },
    });
    throw error;
  }
}

export async function receiveRoadmapGenerationCallback(
  roadmapId: string,
  payload: unknown,
) {
  const callbackSchema = z.discriminatedUnion("status", [
    z.object({
      roadmapId: z.string(),
      jobId: z.string().optional(),
      status: z.literal("failed"),
      errorMessage: z.string().optional(),
    }),
    z.object({
      roadmapId: z.string(),
      jobId: z.string().optional(),
      status: z.literal("completed"),
      roadmap: roadmapResponseSchema,
    }),
  ]);
  const result = callbackSchema.safeParse(payload);
  if (!result.success || result.data.roadmapId !== roadmapId)
    throw new Error("INVALID_ROADMAP_CALLBACK");
  const currentRoadmap = await client.learningRoadmap.findUnique({
    where: { id: roadmapId },
    select: {
      jobId: true,
      generationStatus: true,
      completedAt: true,
      generatedAt: true,
      createdAt: true,
      sourceEvaluation: {
        select: {
          completedAt: true,
          createdAt: true,
          session: { select: { status: true, startedAt: true, endedAt: true } },
        },
      },
    },
  });
  if (!currentRoadmap) return;
  if (
    result.data.jobId &&
    currentRoadmap?.jobId &&
    result.data.jobId !== currentRoadmap.jobId
  )
    throw new Error("INVALID_ROADMAP_CALLBACK");
  if (
    !["queued", "processing"].includes(currentRoadmap.generationStatus) ||
    getRoadmapExpiresAt(currentRoadmap) <= new Date()
  ) {
    return;
  }
  if (result.data.status === "failed") {
    await client.learningRoadmap.deleteMany({
      where: {
        id: roadmapId,
        generationStatus: { in: ["queued", "processing"] },
      },
    });
    return;
  }
  const generated = result.data.roadmap;
  await client.learningRoadmap.update({
    where: { id: roadmapId },
    data: {
      title: generated.title,
      summary: generated.summary ?? null,
      targetDurationWeeks: generated.targetDurationWeeks ?? null,
      weeklyCommitmentMins: generated.weeklyCommitmentMins ?? null,
      generationStatus: "completed",
      generationError: null,
      generatedAt: new Date(),
      goals: {
        create: generated.goals.map((goal, i) => ({
          skill: goal.skill,
          title: goal.title,
          rationale: goal.rationale,
          evidence: goal.evidence ?? null,
          priority: goal.priority,
          sortOrder: i,
          steps: {
            create: goal.steps.map((step, j) => ({
              type: step.type,
              title: step.title,
              description: step.description,
              estimatedMinutes: step.estimatedMinutes ?? null,
              documentationTopics: step.documentationTopics,
              sortOrder: j,
              resources: {
                create: step.resources.map((resource) => ({
                  ...resource,
                  description: resource.description ?? null,
                })),
              },
            })),
          },
        })),
      },
    },
  });
}

export async function listLearningRoadmaps(userId: string) {
  const activeRoadmaps = await client.learningRoadmap.findMany({
    where: {
      userId,
      generationStatus: { in: ["queued", "processing"] },
      jobId: { not: null },
    },
    select: { id: true, jobId: true },
  });
  const workerSecret = process.env.WORKER_SECRET;
  if (workerSecret && activeRoadmaps.length) {
    await Promise.all(
      activeRoadmaps.map(async ({ id, jobId }) => {
        if (!jobId) return;
        try {
          const response = await api.get(
            `interview/roadmap-generation-status/${encodeURIComponent(jobId)}`,
            { headers: { "x-worker-secret": workerSecret }, timeout: 2_500 },
          );
          if (
            [
              "failed",
              "stopped",
              "canceled",
              "cancelled",
              "finished",
              "missing",
            ].includes(response.data?.status)
          ) {
            await client.learningRoadmap.deleteMany({
              where: {
                id,
                userId,
                jobId,
                generationStatus: { in: ["queued", "processing"] },
              },
            });
          }
        } catch (error) {
          console.warn(
            "Could not reconcile roadmap generation status:",
            error instanceof Error ? error.message : error,
          );
        }
      }),
    );
  }

  const roadmaps = await client.learningRoadmap.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    include: {
      goals: {
        orderBy: { sortOrder: "asc" },
        include: {
          steps: {
            orderBy: { sortOrder: "asc" },
            include: { resources: true },
          },
        },
      },
      sourceEvaluation: {
        select: {
          completedAt: true,
          createdAt: true,
          session: { select: { status: true, startedAt: true, endedAt: true } },
        },
      },
    },
  });
  const now = Date.now();
  return roadmaps
    .map(presentRoadmap)
    .filter((roadmap) => Date.parse(roadmap.expiresAt) > now);
}

export async function getLearningRoadmap(userId: string, roadmapId: string) {
  const roadmap = await client.learningRoadmap.findFirst({
    where: { id: roadmapId, userId },
    include: {
      goals: {
        orderBy: { sortOrder: "asc" },
        include: {
          steps: {
            orderBy: { sortOrder: "asc" },
            include: { resources: true },
          },
        },
      },
      sourceEvaluation: {
        select: {
          completedAt: true,
          createdAt: true,
          session: { select: { status: true, startedAt: true, endedAt: true } },
        },
      },
    },
  });
  return roadmap && getRoadmapExpiresAt(roadmap) > new Date()
    ? presentRoadmap(roadmap)
    : null;
}

export async function removeFailedRoadmap(userId: string, roadmapId: string) {
  return client.learningRoadmap.deleteMany({
    where: {
      id: roadmapId,
      userId,
      generationStatus: { in: ["queued", "processing"] },
    },
  });
}

export async function deleteLearningRoadmap(userId: string, roadmapId: string) {
  const result = await client.learningRoadmap.deleteMany({
    where: {
      id: roadmapId,
      userId,
      generationStatus: { notIn: ["queued", "processing"] },
    },
  });
  if (result.count > 0) return "deleted" as const;
  const current = await client.learningRoadmap.findFirst({
    where: { id: roadmapId, userId },
    select: { generationStatus: true },
  });
  return current ? ("processing" as const) : ("not_found" as const);
}

export async function cancelLearningRoadmapGeneration(
  userId: string,
  roadmapId: string,
) {
  const roadmap = await client.learningRoadmap.findFirst({
    where: { id: roadmapId, userId },
    select: { id: true, jobId: true, generationStatus: true },
  });
  if (!roadmap) return { kind: "not_found" as const };
  if (
    roadmap.generationStatus === "completed" ||
    roadmap.generationStatus === "failed"
  )
    return { kind: "not_processing" as const };
  if (!roadmap.jobId) return { kind: "job_unavailable" as const };

  const workerSecret = process.env.WORKER_SECRET;
  if (!workerSecret)
    throw new Error("Roadmap worker authentication is not configured.");
  const response = await api.post(
    "interview/roadmap-generation-cancel",
    { roadmapId, jobId: roadmap.jobId },
    { headers: { "x-worker-secret": workerSecret }, timeout: 5_000 },
  );
  const workerStatus = z
    .object({ status: z.string() })
    .parse(response.data).status;
  if (workerStatus === "cancelled") {
    const deleted = await client.learningRoadmap.deleteMany({
      where: {
        id: roadmapId,
        userId,
        jobId: roadmap.jobId,
        generationStatus: { in: ["queued", "processing"] },
      },
    });
    return deleted.count
      ? { kind: "cancelled" as const }
      : { kind: "already_finished" as const };
  }
  if (workerStatus === "cancellation_requested")
    return { kind: "cancellation_requested" as const };
  return { kind: "already_finished" as const };
}

export async function updateRoadmapProgress(
  userId: string,
  roadmapId: string,
  kind: "goal" | "step",
  itemId: string,
  status: "not_started" | "in_progress" | "completed",
) {
  const roadmap = await client.learningRoadmap.findFirst({
    where: { id: roadmapId, userId, generationStatus: "completed" },
  });
  if (!roadmap || getRoadmapExpiresAt(roadmap) <= new Date()) return null;
  const completedAt = status === "completed" ? new Date() : null;
  if (kind === "goal") {
    const result = await client.learningRoadmapGoal.updateMany({
      where: { id: itemId, roadmapId },
      data: { status, completedAt },
    });
    if (!result.count) return null;
  } else {
    const result = await client.learningRoadmapStep.updateMany({
      where: { id: itemId, goal: { roadmapId } },
      data: { status, completedAt },
    });
    if (!result.count) return null;
    const updatedStep = await client.learningRoadmapStep.findUnique({
      where: { id: itemId },
      select: { goalId: true },
    });
    if (updatedStep) {
      const goalSteps = await client.learningRoadmapStep.findMany({
        where: { goalId: updatedStep.goalId },
        select: { status: true },
      });
      const goalStatus = goalSteps.every((step) => step.status === "completed")
        ? "completed"
        : goalSteps.some((step) => step.status !== "not_started")
          ? "in_progress"
          : "not_started";
      await client.learningRoadmapGoal.update({
        where: { id: updatedStep.goalId },
        data: {
          status: goalStatus,
          completedAt: goalStatus === "completed" ? new Date() : null,
        },
      });
    }
  }
  const goals = await client.learningRoadmapGoal.findMany({
    where: { roadmapId },
    select: { status: true },
  });
  const allComplete =
    goals.length > 0 && goals.every((goal) => goal.status === "completed");
  await client.learningRoadmap.update({
    where: { id: roadmapId },
    data: {
      status: allComplete ? "completed" : "active",
      completedAt: allComplete ? new Date() : null,
    },
  });
  return getLearningRoadmap(userId, roadmapId);
}
