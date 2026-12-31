import type { Request, Response } from "express";
import { z } from "zod";
import Client from "../config/prismaClient";
import {
  createInterviewFromSavedContext,
  getReusableInterviewContext as loadReusableInterviewContext,
  InterviewContextServiceError,
} from "../services/interviewContext.service";
import {
  deleteInterviewGithubPreparation,
  startInterviewGithubContextPreparation,
} from "../services/interviewGithubContext.service";
import { getUsableGitHubAccessToken } from "../services/githubConnection.service";
import {
  consumeDailyAiInterviewQuota,
  interviewQuotaFailure,
} from "../services/interviewUsageLimit.service";

const createFromContextSchema = z.object({
  sourceInterviewId: z.string().uuid(),
  companyName: z.string().trim().min(2).max(100),
  position: z.string().trim().min(2).max(100),
  difficulty: z.enum(["intern", "junior", "mid", "senior"]),
  interviewType: z.enum(["technical", "behavioral", "mixed"]),
  duration: z.coerce.number().int().refine((value) => [10, 15, 20].includes(value), {
    message: "Interview duration must be 10, 15, or 20 minutes.",
  }),
  focusAreas: z.string().trim().max(500).default(""),
  jd: z.string().trim().min(200).max(5000),
  githubUsername: z.preprocess(
    (value) => (typeof value === "string" && !value.trim() ? undefined : value),
    z.string().trim().min(2).max(30).optional(),
  ),
});

export async function getInterviewReuseContext(req: Request, res: Response) {
  try {
    const context = await loadReusableInterviewContext(
      req.userId!,
      String(req.params.id),
    );

    if (!context) {
      return res.status(404).json({
        message: "Interview context was not found.",
      });
    }

    return res.status(200).json({ data: context });
  } catch (error) {
    if (error instanceof InterviewContextServiceError) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    console.error("Could not load reusable interview context:", error);
    return res.status(500).json({
      message: "Could not load this interview context right now.",
    });
  }
}

export async function createInterviewWithPreviousContext(
  req: Request,
  res: Response,
) {
  let pendingSessionId: string | null = null;
  const parsed = createFromContextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "The interview setup details are invalid.",
      errors: parsed.error.issues,
    });
  }

  try {
    if (parsed.data.githubUsername) {
      let connection: Awaited<ReturnType<typeof getUsableGitHubAccessToken>> = null;
      try {
        connection = await getUsableGitHubAccessToken(req.userId!);
      } catch (error) {
        console.warn("Could not verify GitHub connection for saved interview context:", error);
        return res.status(503).json({
          message: "GitHub connection could not be verified. Reconnect and try again.",
        });
      }
      if (!connection) {
        return res.status(403).json({
          message: "Connect a valid GitHub account to include GitHub project context.",
        });
      }
      if (
        parsed.data.githubUsername.toLowerCase() !==
        connection.githubUsername.toLowerCase()
      ) {
        return res.status(403).json({
          message: "Use the username from your connected GitHub account.",
        });
      }
    }

    try {
      await consumeDailyAiInterviewQuota(req.userId!);
    } catch (error) {
      const quotaFailure = interviewQuotaFailure(error);
      if (!quotaFailure) throw error;
      if (quotaFailure.retryAfterSeconds) {
        res.setHeader("Retry-After", String(quotaFailure.retryAfterSeconds));
      }
      return res.status(quotaFailure.statusCode).json({
        message: quotaFailure.message,
      });
    }

    const session = await createInterviewFromSavedContext(
      req.userId!,
      parsed.data,
    );
    pendingSessionId = session.id;

    await startInterviewGithubContextPreparation(req.userId!, session.id, {
      mode: "standard",
      resume_text: session.resumeText ?? "",
      jd_text: parsed.data.jd,
      position: parsed.data.position,
      company_name: parsed.data.companyName,
      difficulty: parsed.data.difficulty,
      interview_type: parsed.data.interviewType,
      focus_areas: parsed.data.focusAreas,
      duration_minutes: parsed.data.duration,
      githubUsername: parsed.data.githubUsername ?? "",
    });

    return res.status(201).json({
      success: true,
      sessionId: session.id,
      message: "Interview session created from saved context.",
    });
  } catch (error) {
    if (pendingSessionId) {
      try {
        await deleteInterviewGithubPreparation(pendingSessionId);
        await Client.interviewSession.deleteMany({
          where: {
            id: pendingSessionId,
            userId: req.userId!,
            status: "created",
          },
        });
      } catch (cleanupError) {
        console.error("Could not remove failed interview setup:", cleanupError);
      }
    }
    if (error instanceof InterviewContextServiceError) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    console.error("Could not create interview from saved context:", error);
    return res.status(500).json({
      message: "Could not create the interview session right now.",
    });
  }
}
