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

const prepareProjectContextSchema = z
  .object({
    githubUsername: z
      .string()
      .trim()
      .regex(/^@?[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/),
    repositoryName: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_.-]{1,100}$/),
  })
  .strict();

export async function prepareProjectInterviewContext(
  req: Request,
  res: Response,
) {
  const parsed = prepareProjectContextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Enter a valid GitHub username and repository name.",
      errors: parsed.error.issues,
    });
  }

  try {
    const project = await prepareSelectedGithubProject(parsed.data);
    const contextId = await storePreparedProjectContext(req.userId!, project);
    console.info(
      `Project interview context prepared and cached | user_id=${req.userId} | context_id=${contextId} | repository=${project.owner}/${project.name} | commits=${project.recent_commits.length} | readme_chars=${project.readme.length} | ttl_seconds=600`,
    );
    return res.status(200).json({ data: { contextId, project } });
  } catch (error) {
    if (error instanceof ProjectInterviewContextError) {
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
  duration: z.coerce.number().int().min(10).max(30),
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
    const project = await getPreparedProjectContext(
      req.userId!,
      parsed.data.contextId,
    );
    if (!project) {
      return res.status(410).json({
        message:
          "This prepared project context expired. Prepare it again to start.",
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
