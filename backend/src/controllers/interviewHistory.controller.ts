import { Prisma } from "@prisma/client";
import axios from "axios";
import { Request, Response } from "express";
import { z } from "zod";
import client from "../config/prismaClient";
import api from "../config/api";
import {
  cancelInterviewJobsForSessions,
  cancelRoadmapJobs,
} from "../services/workflowCancellation.service";
import {
  getEvaluationExpiresAt,
  getInterviewExpiresAt,
  INTERVIEW_RETENTION_DAYS,
} from "../services/retentionPolicy.service";
import { deleteInterviewGithubPreparation } from "../services/interviewGithubContext.service";

const jsonObject = z.record(z.string(), z.unknown());
const nullableScore = z.number().min(0).max(100).nullable();
const evaluationCallbackSchema = z.discriminatedUnion("status", [
  z
    .object({
      interviewSessionId: z.string().min(1),
      status: z.literal("failed"),
      jobId: z.string().nullable().optional(),
      errorMessage: z.string().nullable().optional(),
      schemaVersion: z.string().optional(),
    })
    .passthrough(),
  z
    .object({
      interviewSessionId: z.string().min(1),
      status: z.literal("completed"),
      jobId: z.string().nullable(),
      modelUsed: z.string().nullable(),
      schemaVersion: z.string(),
      // Python datetime.isoformat() emits an explicit +00:00 offset, not always Z.
      completedAt: z.string().datetime({ offset: true }),
      overallScore: nullableScore,
      performanceLevel: z
        .enum([
          "exceptional",
          "strong",
          "competent",
          "developing",
          "insufficient_data",
        ])
        .nullable(),
      executiveSummary: z.string(),
      assessmentCoverage: nullableScore,
      dimensionScores: jsonObject,
      totalQuestions: z.number().int().nonnegative(),
      answeredQuestions: z.number().int().nonnegative(),
      questionEvaluations: z.array(z.unknown()),
      competencyEvaluations: z.array(z.unknown()),
      communicationAnalysis: jsonObject,
      strengths: z.array(z.unknown()),
      weaknesses: z.array(z.unknown()),
      speechAnalytics: jsonObject,
      jobAlignmentScore: nullableScore,
      jobAlignmentAnalysis: jsonObject.nullable(),
      resumeClaimEvaluations: z.array(z.unknown()).nullable(),
      typeSpecificAnalysis: jsonObject,
      recommendations: jsonObject,
      adaptiveProgress: jsonObject.nullable().optional(),
    })
    .passthrough(),
]);

function toPrismaJson(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null || value === undefined
    ? Prisma.DbNull
    : (value as Prisma.InputJsonValue);
}

export const listInterviewHistory = async (req: Request, res: Response) => {
  try {
    const page = Math.max(
      1,
      Math.min(100000, Number.parseInt(String(req.query.page ?? "1"), 10) || 1),
    );
    const limit = Math.max(
      1,
      Math.min(50, Number.parseInt(String(req.query.limit ?? "20"), 10) || 20),
    );
    const status =
      typeof req.query.status === "string" &&
      ["created", "in_progress", "completed", "abandoned"].includes(
        req.query.status,
      ) &&
      req.query.status !== "all"
        ? req.query.status
        : undefined;
    const type =
      typeof req.query.type === "string" &&
      ["technical", "behavioral", "mixed"].includes(req.query.type) &&
      req.query.type !== "all"
        ? req.query.type
        : undefined;
    const mode =
      typeof req.query.mode === "string" &&
      ["standard", "adaptive", "project"].includes(req.query.mode)
        ? req.query.mode
        : undefined;
    const rangeDays =
      typeof req.query.range === "string" &&
      ["7", "30", "90"].includes(req.query.range)
        ? Number(req.query.range)
        : null;
    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim().slice(0, 100)
        : "";
    const retentionCutoff = new Date(
      Date.now() - INTERVIEW_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    const where: Prisma.InterviewSessionWhereInput = {
      userId: req.userId!,
      AND: [
        // Setup-only rows are transport/context placeholders, not interview history.
        // A persisted turn proves that the candidate actually started the session.
        { status: { in: ["in_progress", "completed", "abandoned"] } },
        { turns: { some: {} } },
        {
          OR: [
            {
              status: { in: ["completed", "abandoned"] },
              endedAt: { gt: retentionCutoff },
            },
            {
              status: { notIn: ["completed", "abandoned"] },
              startedAt: { gt: retentionCutoff },
            },
          ],
        },
        {
          OR: [
            { evaluation: { is: null } },
            { evaluation: { is: { completedAt: { gt: retentionCutoff } } } },
            {
              evaluation: {
                is: { completedAt: null, createdAt: { gt: retentionCutoff } },
              },
            },
          ],
        },
        ...(search
          ? [
              {
                OR: [
                  {
                    position: {
                      contains: search,
                      mode: "insensitive" as const,
                    },
                  },
                  {
                    companyName: {
                      contains: search,
                      mode: "insensitive" as const,
                    },
                  },
                ],
              },
            ]
          : []),
      ],
      ...(status
        ? {
            status: status as
              | "created"
              | "in_progress"
              | "completed"
              | "abandoned",
          }
        : {}),
      ...(type
        ? { interviewType: type as "technical" | "behavioral" | "mixed" }
        : {}),
      ...(mode
        ? { interviewMode: mode as "standard" | "adaptive" | "project" }
        : {}),
      ...(rangeDays
        ? {
            startedAt: {
              gte: new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000),
            },
          }
        : {}),
    };
    const [interviewSessions, total] = await Promise.all([
      client.interviewSession.findMany({
        where,
        select: {
          id: true,
          companyName: true,
          position: true,
          difficulty: true,
          interviewType: true,
          interviewMode: true,
          focusAreas: true,
          status: true,
          duration: true,
          startedAt: true,
          endedAt: true,
          _count: { select: { turns: true } },
          evaluation: {
            select: {
              status: true,
              overallScore: true,
              performanceLevel: true,
              executiveSummary: true,
              completedAt: true,
              createdAt: true,
              updatedAt: true,
            },
          },
        },
        orderBy: { startedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      client.interviewSession.count({ where }),
    ]);
    const data = interviewSessions.map((session) => ({
      ...session,
      expiresAt: getInterviewExpiresAt(
        session,
        session.evaluation,
      ).toISOString(),
      evaluation: session.evaluation
        ? {
            ...session.evaluation,
            expiresAt: getEvaluationExpiresAt(
              session.evaluation,
              session,
            ).toISOString(),
          }
        : null,
    }));
    return res.status(200).json({
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    });
  } catch (error) {
    console.error("Could not load interview history:", error);
    return res
      .status(500)
      .json({ message: "Could not load interview history." });
  }
};

export const getInterviewHistoryItem = async (req: Request, res: Response) => {
  try {
    const interviewSession = await client.interviewSession.findFirst({
      where: {
        id: String(req.params.id),
        userId: req.userId!,
        status: { in: ["in_progress", "completed", "abandoned"] },
        turns: { some: {} },
      },
      select: {
        id: true,
        interviewMode: true,
        companyName: true,
        position: true,
        difficulty: true,
        jd: true,
        projectContext: true,
        interviewType: true,
        focusAreas: true,
        status: true,
        duration: true,
        startedAt: true,
        endedAt: true,
        turns: {
          select: {
            idx: true,
            role: true,
            text: true,
            wasInterrupted: true,
            createdAt: true,
          },
          orderBy: { idx: "asc" },
        },
        evaluation: true,
      },
    });

    if (!interviewSession) {
      return res
        .status(404)
        .json({ message: "Interview session was not found." });
    }

    if (
      getInterviewExpiresAt(interviewSession, interviewSession.evaluation) <=
      new Date()
    ) {
      return res
        .status(410)
        .json({ message: "This interview history has expired." });
    }

    const { evaluation, ...session } = interviewSession;
    return res.status(200).json({
      data: {
        ...session,
        expiresAt: getInterviewExpiresAt(session, evaluation).toISOString(),
        evaluation: evaluation
          ? {
              ...evaluation,
              expiresAt: getEvaluationExpiresAt(
                evaluation,
                session,
              ).toISOString(),
            }
          : null,
      },
    });
  } catch (error) {
    console.error("Could not load interview history item:", error);
    return res
      .status(500)
      .json({ message: "Could not load this interview session." });
  }
};

export const interviewEvaluationEventStream = async (
  req: Request,
  res: Response,
) => {
  const sessionId = String(req.params.id);

  try {
    const ownedSession = await client.interviewSession.findFirst({
      where: { id: sessionId, userId: req.userId! },
      select: {
        id: true,
        status: true,
        startedAt: true,
        endedAt: true,
        evaluation: {
          select: {
            completedAt: true,
            createdAt: true,
            status: true,
            updatedAt: true,
          },
        },
      },
    });
    if (!ownedSession) {
      return res
        .status(404)
        .json({ message: "Interview session was not found." });
    }
    if (
      getInterviewExpiresAt(ownedSession, ownedSession.evaluation) <= new Date()
    ) {
      return res
        .status(410)
        .json({ message: "This interview evaluation has expired." });
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    let closed = false;
    let lastFingerprint = "";
    let pollTimer: NodeJS.Timeout | undefined;
    const heartbeat = setInterval(() => {
      if (!closed) res.write(": keep-alive\n\n");
    }, 20_000);

    const closeStream = () => {
      if (closed) return;
      closed = true;
      if (pollTimer) clearTimeout(pollTimer);
      clearInterval(heartbeat);
      res.off("close", closeStream);
      if (!res.writableEnded) res.end();
    };

    res.on("close", closeStream);
    res.write(`data: ${JSON.stringify({ status: "connected" })}\n\n`);

    const pollEvaluation = async () => {
      if (closed) return;
      try {
        const session = await client.interviewSession.findFirst({
          where: { id: sessionId, userId: req.userId! },
          select: {
            status: true,
            startedAt: true,
            endedAt: true,
            evaluation: true,
          },
        });
        if (!session) {
          res.write(
            `data: ${JSON.stringify({
              status: "failed",
              message: "Interview session was not found.",
            })}\n\n`,
          );
          closeStream();
          return;
        }

        if (getInterviewExpiresAt(session, session.evaluation) <= new Date()) {
          res.write(
            `data: ${JSON.stringify({
              status: "expired",
              message:
                "This interview evaluation has passed its retention date.",
            })}\n\n`,
          );
          closeStream();
          return;
        }

        let evaluation = session.evaluation;
        if (evaluation) {
          let workerProgress: unknown = null;
          const failEvaluationIfActive = async (errorMessage: string) => {
            await client.interviewEvaluation.updateMany({
              where: {
                sessionId,
                status: { in: ["queued", "processing"] },
              },
              data: { status: "failed", errorMessage },
            });
            const latest = await client.interviewEvaluation.findUnique({
              where: { sessionId },
            });
            if (latest) evaluation = latest;
          };

          const evaluationAgeMs = Date.now() - evaluation.updatedAt.getTime();
          const stuckMessage =
            evaluation.status === "queued" && evaluationAgeMs > 10 * 60_000
              ? "No interview evaluation worker picked up this job within 10 minutes. Check that a worker is online for the interview_evaluation queue, then retry."
              : evaluation.status === "processing" &&
                  evaluationAgeMs > 15 * 60_000
                ? "The interview evaluation worker did not report a result in time. Check the worker logs, then retry."
                : null;
          if (stuckMessage) {
            if (evaluation.jobId && process.env.WORKER_SECRET) {
              try {
                await api.post(
                  "interview/evaluation-cancel",
                  { interviewSessionId: sessionId, jobId: evaluation.jobId },
                  {
                    headers: { "x-worker-secret": process.env.WORKER_SECRET },
                    timeout: 5_000,
                  },
                );
              } catch (cancelError) {
                console.warn(
                  "Could not stop stale interview evaluation job:",
                  cancelError instanceof Error
                    ? cancelError.message
                    : cancelError,
                );
              }
            }
            await failEvaluationIfActive(stuckMessage);
          }

          if (
            (evaluation.status === "queued" ||
              evaluation.status === "processing") &&
            evaluation.jobId
          ) {
            try {
              const workerStatus = await api.get(
                `interview/evaluation-status/${encodeURIComponent(evaluation.jobId)}`,
                {
                  headers: {
                    "x-worker-secret": process.env.WORKER_SECRET,
                  },
                  timeout: 5_000,
                },
              );
              workerProgress = workerStatus.data?.progress ?? null;
              if (
                workerStatus.data?.status === "failed" ||
                workerStatus.data?.status === "finished" ||
                workerStatus.data?.status === "missing"
              ) {
                await failEvaluationIfActive(
                  workerStatus.data?.message ||
                    (workerStatus.data?.status === "missing"
                      ? "The evaluation job is no longer available. You can retry the evaluation."
                      : "The background worker could not finish this evaluation. You can retry it."),
                );
              } else if (
                workerStatus.data?.status === "started" &&
                evaluation.status === "queued"
              ) {
                await client.interviewEvaluation.updateMany({
                  where: { sessionId, status: "queued" },
                  data: { status: "processing" },
                });
                const latest = await client.interviewEvaluation.findUnique({
                  where: { sessionId },
                });
                if (latest) evaluation = latest;
              }
            } catch (statusError) {
              // Keep polling on service/Redis outages. A missing RQ job is
              // returned as HTTP 200 with status=missing and handled above.
              if (
                evaluation.jobId &&
                axios.isAxiosError(statusError) &&
                statusError.response?.status === 404
              ) {
                try {
                  await api.post(
                    "interview/evaluation-cancel",
                    { interviewSessionId: sessionId, jobId: evaluation.jobId },
                    {
                      headers: { "x-worker-secret": process.env.WORKER_SECRET },
                      timeout: 5_000,
                    },
                  );
                } catch (cancelError) {
                  console.warn(
                    "Could not stop evaluation after worker status returned 404:",
                    cancelError instanceof Error
                      ? cancelError.message
                      : cancelError,
                  );
                }
                await failEvaluationIfActive(
                  "The evaluation job is no longer available. You can retry the evaluation.",
                );
              }
              console.warn(
                "Could not read interview evaluation worker status:",
                statusError instanceof Error
                  ? statusError.message
                  : statusError,
              );
            }
          }

          const fingerprint = `${evaluation.status}:${evaluation.updatedAt.toISOString()}:${JSON.stringify(workerProgress)}`;
          if (fingerprint !== lastFingerprint) {
            lastFingerprint = fingerprint;
            res.write(
              `data: ${JSON.stringify({
                status: evaluation.status,
                evaluation,
                workerProgress,
              })}\n\n`,
            );
          }
          if (
            evaluation.status === "completed" ||
            evaluation.status === "failed" ||
            evaluation.status === "cancelled"
          ) {
            closeStream();
            return;
          }
        }

        pollTimer = setTimeout(() => void pollEvaluation(), 5_000);
      } catch (error) {
        console.error("Interview evaluation event stream failed:", error);
        if (!closed) {
          res.write(
            `data: ${JSON.stringify({
              status: "stream_error",
              message:
                "Could not read evaluation status. Reconnect to try again.",
            })}\n\n`,
          );
          closeStream();
        }
      }
    };

    void pollEvaluation();
    return;
  } catch (error) {
    console.error("Could not start interview evaluation event stream:", error);
    if (!res.headersSent) {
      return res.status(500).json({
        message: "Could not connect to interview evaluation updates.",
      });
    }
    return res.end();
  }
};

export const deleteInterviewHistoryItem = async (
  req: Request,
  res: Response,
) => {
  try {
    const sessionId = String(req.params.id);
    const ownedSession = await client.interviewSession.findFirst({
      where: { id: sessionId, userId: req.userId! },
      select: { id: true },
    });
    if (!ownedSession) {
      return res
        .status(404)
        .json({ message: "Interview session was not found." });
    }
    await cancelInterviewJobsForSessions([sessionId]);

    const deleted = await client.$transaction(async (tx) => {
      const session = await tx.interviewSession.findFirst({
        where: { id: sessionId, userId: req.userId! },
        select: { id: true, evaluation: { select: { id: true } } },
      });

      if (!session) return false;

      if (session.evaluation) {
        await tx.learningRoadmap.deleteMany({
          where: { sourceEvaluationId: session.evaluation.id },
        });
      }
      await tx.interviewSession.delete({ where: { id: sessionId } });
      return true;
    });

    if (!deleted) {
      return res
        .status(404)
        .json({ message: "Interview session was not found." });
    }

    await deleteInterviewGithubPreparation(sessionId);

    return res
      .status(200)
      .json({ message: "Interview session deleted successfully." });
  } catch (error) {
    console.error("Could not delete interview session:", error);
    return res
      .status(500)
      .json({ message: "Could not delete interview session." });
  }
};

export const requestInterviewEvaluation = async (
  req: Request,
  res: Response,
) => {
  try {
    const callbackHost = process.env.NODEJS_HOST?.replace(/\/+$/, "");
    const workerSecret = process.env.WORKER_SECRET;
    if (!callbackHost || !workerSecret) {
      return res.status(503).json({
        message: "Interview evaluation is not configured on the backend.",
      });
    }

    const interviewSession = await client.interviewSession.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
      select: {
        id: true,
        interviewMode: true,
        adaptiveContext: true,
        projectContext: true,
        learningTrack: true,
        companyName: true,
        position: true,
        difficulty: true,
        jd: true,
        resumeText: true,
        interviewType: true,
        focusAreas: true,
        status: true,
        duration: true,
        startedAt: true,
        endedAt: true,
        turns: {
          select: {
            idx: true,
            role: true,
            text: true,
            wasInterrupted: true,
            createdAt: true,
          },
          orderBy: { idx: "asc" },
        },
      },
    });

    if (!interviewSession) {
      return res
        .status(404)
        .json({ message: "Interview session was not found." });
    }

    if (!["completed", "abandoned"].includes(interviewSession.status)) {
      return res.status(409).json({
        message:
          "Finish or stop the interview before requesting its evaluation.",
      });
    }

    const existingEvaluation = await client.interviewEvaluation.findUnique({
      where: { sessionId: interviewSession.id },
    });
    if (
      getInterviewExpiresAt(interviewSession, existingEvaluation) <= new Date()
    ) {
      return res
        .status(410)
        .json({ message: "This interview evaluation has expired." });
    }
    if (existingEvaluation?.status === "completed") {
      return res.status(200).json({
        status: "completed",
        data: existingEvaluation,
      });
    }
    if (
      existingEvaluation?.status === "queued" ||
      existingEvaluation?.status === "processing"
    ) {
      return res.status(202).json({
        status: existingEvaluation.status,
        jobId: existingEvaluation.jobId,
      });
    }

    const queuedEvaluation = await client.interviewEvaluation.upsert({
      where: { sessionId: interviewSession.id },
      create: {
        sessionId: interviewSession.id,
        status: "queued",
      },
      update: {
        status: "queued",
        overallScore: null,
        performanceLevel: null,
        executiveSummary: null,
        assessmentCoverage: null,
        dimensionScores: Prisma.DbNull,
        totalQuestions: null,
        answeredQuestions: null,
        questionEvaluations: Prisma.DbNull,
        competencyEvaluations: Prisma.DbNull,
        communicationAnalysis: Prisma.DbNull,
        strengths: Prisma.DbNull,
        weaknesses: Prisma.DbNull,
        speechAnalytics: Prisma.DbNull,
        jobAlignmentScore: null,
        jobAlignmentAnalysis: Prisma.DbNull,
        resumeClaimEvaluations: Prisma.DbNull,
        typeSpecificAnalysis: Prisma.DbNull,
        recommendations: Prisma.DbNull,
        adaptiveProgress: Prisma.DbNull,
        jobId: null,
        modelUsed: null,
        errorMessage: null,
        completedAt: null,
      },
    });

    const callbackUrl = `${callbackHost}/api/v1/interview/history/${interviewSession.id}/evaluation-callback`;
    let submittedJobId: string | null = null;
    try {
      const response = await api.post(
        "interview/evaluate",
        {
          interviewSessionId: interviewSession.id,
          interviewData: interviewSession,
          callbackUrl,
        },
        { headers: { "x-worker-secret": workerSecret } },
      );
      const jobId = response.data?.jobId;
      if (typeof jobId === "string") {
        submittedJobId = jobId;
        await client.interviewEvaluation.update({
          where: { sessionId: interviewSession.id },
          data: { jobId },
        });
      }

      return res.status(202).json({
        status: "queued",
        jobId: typeof jobId === "string" ? jobId : null,
        evaluationId: queuedEvaluation.id,
      });
    } catch (queueError) {
      console.error("Could not queue interview evaluation:", queueError);
      // The queue request may have succeeded before a later response/database
      // step failed. Stop that job when its id is available to avoid orphan work.
      if (submittedJobId) {
        try {
          await api.post(
            "interview/evaluation-cancel",
            { interviewSessionId: interviewSession.id, jobId: submittedJobId },
            { headers: { "x-worker-secret": workerSecret }, timeout: 5_000 },
          );
        } catch (cancelError) {
          console.warn(
            "Could not stop interview evaluation after request failure:",
            cancelError instanceof Error ? cancelError.message : cancelError,
          );
        }
      }
      await client.interviewEvaluation.update({
        where: { sessionId: interviewSession.id },
        data: {
          status: "failed",
          jobId: submittedJobId,
          errorMessage:
            "Interview evaluation could not be queued. Please try again.",
        },
      });
      return res.status(503).json({
        message: "Interview evaluation could not be queued. Please try again.",
      });
    }
  } catch (error) {
    console.error("Could not request interview evaluation:", error);
    return res.status(500).json({
      message: "Could not request this interview evaluation.",
    });
  }
};

export const cancelInterviewEvaluation = async (
  req: Request,
  res: Response,
) => {
  try {
    const sessionId = String(req.params.id);
    const evaluation = await client.interviewEvaluation.findFirst({
      where: { sessionId, session: { userId: req.userId! } },
    });

    if (!evaluation) {
      return res
        .status(404)
        .json({ message: "No interview evaluation was found." });
    }
    if (evaluation.status === "cancelled") {
      return res.status(200).json({ status: "cancelled", data: evaluation });
    }
    if (evaluation.status === "completed" || evaluation.status === "failed") {
      return res.status(409).json({
        message:
          "This evaluation has already finished and can no longer be cancelled.",
        status: evaluation.status,
      });
    }
    if (!evaluation.jobId) {
      return res.status(409).json({
        message:
          "The evaluation job is still being submitted. Please try again shortly.",
      });
    }

    const workerSecret = process.env.WORKER_SECRET;
    if (!workerSecret) {
      return res
        .status(503)
        .json({ message: "Evaluation cancellation is not configured." });
    }

    let workerStatus: string;
    try {
      const response = await api.post(
        "interview/evaluation-cancel",
        { interviewSessionId: sessionId, jobId: evaluation.jobId },
        { headers: { "x-worker-secret": workerSecret } },
      );
      workerStatus = response.data?.status;
    } catch (workerError) {
      if (axios.isAxiosError(workerError)) {
        console.error(
          "AI service rejected interview evaluation cancellation:",
          {
            sessionId,
            jobId: evaluation.jobId,
            status: workerError.response?.status,
            detail: workerError.response?.data?.detail,
            code: workerError.code,
            message: workerError.message,
          },
        );
        return res.status(502).json({
          message:
            "The evaluation service could not stop this job. It may still be running; refresh and try again.",
        });
      }
      throw workerError;
    }

    if (workerStatus === "finished" || workerStatus === "failed") {
      return res.status(409).json({
        message:
          "The evaluation finished before cancellation was processed. Refresh the report.",
        status: workerStatus,
      });
    }
    if (
      ![
        "cancelled",
        "cancellation_requested",
        "missing",
        "canceled",
        "stopped",
      ].includes(workerStatus)
    ) {
      return res.status(409).json({
        message:
          "The evaluation is no longer cancellable. Refresh its status and try again if needed.",
      });
    }

    const updated = await client.interviewEvaluation.updateMany({
      where: {
        sessionId,
        jobId: evaluation.jobId,
        status: { in: ["queued", "processing"] },
      },
      data: {
        status: "cancelled",
        errorMessage: "Cancelled by you.",
      },
    });

    const latest = await client.interviewEvaluation.findUnique({
      where: { sessionId },
    });
    if (updated.count === 0 && latest?.status !== "cancelled") {
      return res.status(409).json({
        message:
          "The evaluation finished before cancellation was processed. Refresh the report.",
        status: latest?.status,
      });
    }

    return res.status(200).json({ status: "cancelled", data: latest });
  } catch (error) {
    console.error("Could not cancel interview evaluation:", error);
    return res.status(503).json({
      message:
        "Could not update the evaluation status. Refresh the page and try again.",
    });
  }
};

export const deleteInterviewEvaluation = async (
  req: Request,
  res: Response,
) => {
  try {
    const sessionId = String(req.params.id);
    const ownerFilter = {
      sessionId,
      session: { userId: req.userId! },
    };
    const existingEvaluation = await client.interviewEvaluation.findFirst({
      where: ownerFilter,
      select: {
        status: true,
        learningRoadmaps: { select: { id: true } },
      },
    });
    if (
      existingEvaluation &&
      ["completed", "failed", "cancelled"].includes(existingEvaluation.status)
    ) {
      await cancelRoadmapJobs(
        existingEvaluation.learningRoadmaps.map(({ id }) => id),
      );
    }
    const deletion = await client.$transaction(async (tx) => {
      const evaluation = await tx.interviewEvaluation.findFirst({
        where: ownerFilter,
        select: { id: true, status: true },
      });
      if (!evaluation) return "not_found" as const;
      if (!["completed", "failed", "cancelled"].includes(evaluation.status)) {
        return "active" as const;
      }

      await tx.learningRoadmap.deleteMany({
        where: { sourceEvaluationId: evaluation.id },
      });
      await tx.interviewEvaluation.deleteMany({
        where: { id: evaluation.id, ...ownerFilter },
      });
      return "deleted" as const;
    });

    if (deletion === "not_found") {
      return res.status(404).json({
        message: "No interview evaluation was found.",
      });
    }
    if (deletion === "active") {
      return res.status(409).json({
        message: "Cancel or wait for the active evaluation before deleting it.",
      });
    }

    return res.status(200).json({
      message: "Interview evaluation deleted successfully.",
    });
  } catch (error) {
    console.error("Could not delete interview evaluation:", error);
    return res.status(500).json({
      message: "Could not delete the interview evaluation.",
    });
  }
};

export const receiveInterviewEvaluationCallback = async (
  req: Request,
  res: Response,
) => {
  const parsed = evaluationCallbackSchema.safeParse(req.body);
  if (!parsed.success) {
    console.error(
      "Interview evaluation callback payload validation failed:",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        code: issue.code,
        message: issue.message,
      })),
    );
    return res.status(400).json({
      message: "Interview evaluation callback payload is invalid.",
    });
  }

  const sessionId = String(req.params.id);
  const callback = parsed.data;
  if (callback.interviewSessionId !== sessionId) {
    return res.status(400).json({
      message: "Interview session id does not match callback payload.",
    });
  }

  try {
    const session = await client.interviewSession.findUnique({
      where: { id: sessionId },
      select: { id: true, status: true, startedAt: true, endedAt: true },
    });
    if (!session) {
      return res
        .status(404)
        .json({ message: "Interview session was not found." });
    }

    const currentEvaluation = await client.interviewEvaluation.findUnique({
      where: { sessionId },
      select: {
        status: true,
        jobId: true,
        completedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (getInterviewExpiresAt(session, currentEvaluation) <= new Date()) {
      return res.status(200).json({ status: "ignored", received: true });
    }
    if (currentEvaluation?.status === "cancelled") {
      return res.status(200).json({ status: "cancelled", received: true });
    }
    if (
      currentEvaluation?.jobId &&
      callback.jobId &&
      currentEvaluation.jobId !== callback.jobId
    ) {
      return res.status(200).json({ status: "ignored", received: true });
    }

    if (callback.status === "failed") {
      await client.interviewEvaluation.updateMany({
        where: { sessionId, status: { in: ["queued", "processing"] } },
        data: {
          status: "failed",
          jobId: callback.jobId ?? null,
          errorMessage: callback.errorMessage ?? "Interview evaluation failed.",
          schemaVersion: callback.schemaVersion ?? "1",
        },
      });
      return res.status(200).json({ status: "failed", received: true });
    }

    const completedAt = new Date(callback.completedAt);
    const evaluationData = {
      status: "completed" as const,
      overallScore: callback.overallScore,
      performanceLevel: callback.performanceLevel,
      executiveSummary: callback.executiveSummary,
      assessmentCoverage: callback.assessmentCoverage,
      dimensionScores: toPrismaJson(callback.dimensionScores),
      totalQuestions: callback.totalQuestions,
      answeredQuestions: callback.answeredQuestions,
      questionEvaluations: toPrismaJson(callback.questionEvaluations),
      competencyEvaluations: toPrismaJson(callback.competencyEvaluations),
      communicationAnalysis: toPrismaJson(callback.communicationAnalysis),
      strengths: toPrismaJson(callback.strengths),
      weaknesses: toPrismaJson(callback.weaknesses),
      speechAnalytics: toPrismaJson(callback.speechAnalytics),
      jobAlignmentScore: callback.jobAlignmentScore,
      jobAlignmentAnalysis: toPrismaJson(callback.jobAlignmentAnalysis),
      resumeClaimEvaluations: toPrismaJson(callback.resumeClaimEvaluations),
      typeSpecificAnalysis: toPrismaJson(callback.typeSpecificAnalysis),
      recommendations: toPrismaJson(callback.recommendations),
      adaptiveProgress: toPrismaJson(callback.adaptiveProgress),
      jobId: callback.jobId,
      modelUsed: callback.modelUsed,
      errorMessage: null,
      schemaVersion: callback.schemaVersion,
      completedAt,
    };

    await client.interviewEvaluation.updateMany({
      where: { sessionId, status: { in: ["queued", "processing"] } },
      data: evaluationData,
    });

    return res.status(200).json({ status: "completed", received: true });
  } catch (error) {
    console.error("Could not save interview evaluation callback:", error);
    return res.status(500).json({
      message: "Could not save this interview evaluation.",
    });
  }
};
