import type { Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import Client from "../config/prismaClient";
import {
  prepareSelectedGithubProject,
  ProjectInterviewContextError,
} from "../services/projectInterviewContext.service";
import {
  deletePreparedProjectContext,
  getPreparedProjectContext,
  storePreparedProjectContext,
} from "../services/projectInterviewPreparedContext.service";
import { getUsableGitHubAccessToken } from "../services/githubConnection.service";
import {
  GitHubRepositoryError,
  searchGitHubRepositories,
  validateAccessibleGitHubRepository,
} from "../services/githubRepository.service";
import { clearUserProjectContextCache } from "../services/projectInterviewContext.service";
import {
  consumeGitHubContextPreparation,
  GitHubContextLimitError,
} from "../services/githubContextUsageLimit.service";
import {
  consumeDailyAiInterviewQuota,
  interviewQuotaFailure,
} from "../services/interviewUsageLimit.service";

const prepareProjectContextSchema = z
  .object({
    repository: z
      .string()
      .trim()
      .max(300)
      .regex(/^(?:https?:\/\/(?:www\.)?github\.com\/)?[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9_.-]{1,100}\/?$/),
  })
  .strict();

const repositoryListQuerySchema = z.object({
  search: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

export async function listProjectInterviewRepositories(
  req: Request,
  res: Response,
) {
  const parsed = repositoryListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ message: "Repository search options are invalid." });
  }

  try {
    const result = await searchGitHubRepositories(req.userId!, parsed.data);
    return res.status(200).json({ data: result });
  } catch (error) {
    if (error instanceof GitHubRepositoryError) {
      if (error.retryAfterSeconds) {
        res.setHeader("Retry-After", String(error.retryAfterSeconds));
      }
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("Could not list connected GitHub repositories:", error);
    return res.status(502).json({ message: "Could not load GitHub repositories right now." });
  }
}

export async function prepareProjectInterviewContext(
  req: Request,
  res: Response,
) {
  const parsed = prepareProjectContextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Choose a valid repository from your GitHub account.",
      errors: parsed.error.issues,
    });
  }

  try {
    const linkedGitHub = await getUsableGitHubAccessToken(req.userId!);
    if (!linkedGitHub) {
      return res.status(403).json({
        message: "Connect a valid GitHub account before preparing project context.",
      });
    }
    await consumeGitHubContextPreparation(req.userId!);
    const selectedRepository = await validateAccessibleGitHubRepository(
      linkedGitHub,
      parsed.data.repository,
    );
    const project = await prepareSelectedGithubProject(
      req.userId!,
      linkedGitHub,
      selectedRepository,
    );
    const contextId = await storePreparedProjectContext(
      req.userId!,
      linkedGitHub.githubUserId,
      project,
    );
    console.info(
      `Project interview context prepared and cached | user_id=${req.userId} | context_id=${contextId} | repository_id=${project.repository_id} | commit_ref=${project.commit_sha.slice(0, 12) || "empty"} | commits=${project.recent_commits.length} | readme_chars=${project.readme.length} | ttl_seconds=600`,
    );
    return res.status(200).json({ data: { contextId, project } });
  } catch (error) {
    if (error instanceof GitHubContextLimitError) {
      if (error.retryAfterSeconds) {
        res.setHeader("Retry-After", String(error.retryAfterSeconds));
      }
      return res.status(error.statusCode).json({ message: error.message });
    }
    if (error instanceof GitHubRepositoryError) {
      if (error.retryAfterSeconds) {
        res.setHeader("Retry-After", String(error.retryAfterSeconds));
      }
      return res.status(error.statusCode).json({ message: error.message });
    }
    if (error instanceof ProjectInterviewContextError) {
      if (error.retryAfterSeconds) {
        res.setHeader("Retry-After", String(error.retryAfterSeconds));
      }
      return res.status(error.statusCode).json({ message: error.message });
    }

    console.error(
      "Could not prepare the selected GitHub project context:",
      error,
    );
    return res.status(502).json({
      message:
        "Could not prepare this GitHub project for an interview right now.",
    });
  }
}

const startProjectInterviewSchema = z.object({
  contextId: z.string().uuid(),
  duration: z.coerce.number().int().refine((value) => [10, 15, 20].includes(value), {
    message: "Interview duration must be 10, 15, or 20 minutes.",
  }),
  difficulty: z.enum(["intern", "junior", "mid", "senior"]).default("mid"),
});

export async function startProjectInterview(req: Request, res: Response) {
  const parsed = startProjectInterviewSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Choose a valid project context, duration, and interview level.",
      errors: parsed.error.issues,
    });
  }

  try {
    const linkedGitHub = await getUsableGitHubAccessToken(req.userId!);
    if (!linkedGitHub) {
      return res.status(403).json({
        message: "Connect a valid GitHub account before starting a project interview.",
      });
    }

    const project = await getPreparedProjectContext(
      req.userId!,
      parsed.data.contextId,
      linkedGitHub.githubUserId,
    );
    if (!project) {
      return res.status(410).json({
        message:
          "This prepared project context expired. Prepare it again to start.",
      });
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

    const session = await Client.interviewSession.create({
      data: {
        userId: req.userId!,
        interviewMode: "project",
        projectContext: project as Prisma.InputJsonObject,
        companyName: null,
        position: project.name,
        difficulty: parsed.data.difficulty,
        resumeText: null,
        jd: null,
        interviewType: "technical",
        focusAreas: project.topics.join(", "),
        duration: parsed.data.duration,
        githubUsername: project.owner,
        status: "created",
      },
    });
    console.info(
      `Project interview session created from prepared context | session_id=${session.id} | user_id=${req.userId} | repository=${project.owner}/${project.name}`,
    );

    try {
      await deletePreparedProjectContext(req.userId!, parsed.data.contextId);
    } catch (error) {
      // The session already owns a durable copy; the short cache TTL handles cleanup.
      console.warn("Could not clear consumed project context cache:", error);
    }
    return res.status(201).json({ success: true, sessionId: session.id });
  } catch (error) {
    console.error("Could not create project interview session:", error);
    return res.status(503).json({
      message: "The project interview could not be started right now.",
    });
  }
}
