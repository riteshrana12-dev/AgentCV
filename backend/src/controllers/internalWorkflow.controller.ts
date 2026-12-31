import { Request, Response } from "express";
import { z } from "zod";
import client from "../config/prismaClient";
import { getInterviewExpiresAt, getRoadmapExpiresAt } from "../services/retentionPolicy.service";
import { prepareRelevantGitHubProjects } from "../services/githubEnrichment.service";

const RETENTION_DAYS = {
  resume: 15,
} as const;

const validationRequestSchema = z.object({
  workflow: z.enum([
    "resume_tailoring",
    "interview_evaluation",
    "roadmap_generation",
  ]),
  sourceId: z.string().min(1).max(100),
  jobId: z.string().min(1).max(100).optional(),
  allowCompletedResume: z.boolean().optional(),
});

const resumeGitHubContextSchema = z.object({
  resumeId: z.string().min(1).max(100),
  resumeText: z.string().max(20_000),
  jdText: z.string().max(10_000),
});

export async function prepareResumeGitHubContext(req: Request, res: Response) {
  const parsed = resumeGitHubContextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Resume GitHub context input is invalid." });
  }

  try {
    const resume = await client.resume.findUnique({
      where: { id: parsed.data.resumeId },
      select: { userId: true, status: true, retentionClaimedAt: true },
    });
    if (!resume || resume.status !== "pending" || resume.retentionClaimedAt) {
      return res.status(410).json({ message: "This resume workflow is no longer active." });
    }

    const projects = await prepareRelevantGitHubProjects(resume.userId, {
      resumeText: parsed.data.resumeText,
      jdText: parsed.data.jdText,
      selectedLimit: 5,
    });
    console.info(
      `Resume GitHub context prepared | resume_id=${parsed.data.resumeId} | user_id=${resume.userId} | projects=${projects.length}`,
    );
    return res.status(200).json({ projects });
  } catch (error) {
    console.warn(
      `Resume GitHub context unavailable | resume_id=${parsed.data.resumeId} | reason=${error instanceof Error ? error.message : "unknown error"}`,
    );
    return res.status(200).json({ projects: [], unavailable: true });
  }
}

function cutoff(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

export async function validateWorkflowSource(req: Request, res: Response) {
  const parsed = validationRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ active: false });
  }

  const { workflow, sourceId, jobId, allowCompletedResume } = parsed.data;
  try {
    if (workflow === "resume_tailoring") {
      const resume = await client.resume.findUnique({
        where: { id: sourceId },
        select: {
          status: true,
          createdAt: true,
          completedAt: true,
          retentionClaimedAt: true,
        },
      });
      const active = Boolean(
        resume &&
        (resume.status === "pending" ||
          (allowCompletedResume && resume.status === "finished")) &&
        !resume.retentionClaimedAt &&
        (resume.completedAt ?? resume.createdAt) >
          cutoff(RETENTION_DAYS.resume),
      );
      return res.status(200).json({ active });
    }

    if (workflow === "interview_evaluation") {
      const session = await client.interviewSession.findUnique({
        where: { id: sourceId },
        select: {
          status: true,
          startedAt: true,
          endedAt: true,
          evaluation: {
            select: {
              status: true,
              completedAt: true,
              createdAt: true,
              updatedAt: true,
              jobId: true,
            },
          },
        },
      });
      const active = Boolean(
        session &&
        session.evaluation &&
        ["queued", "processing"].includes(session.evaluation.status) &&
        (!session.evaluation.jobId ||
          !jobId ||
          session.evaluation.jobId === jobId) &&
        getInterviewExpiresAt(session, session.evaluation) > new Date(),
      );
      return res.status(200).json({ active });
    }

    const roadmap = await client.learningRoadmap.findUnique({
      where: { id: sourceId },
      select: {
        generationStatus: true,
        jobId: true,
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
    const roadmapExpiry = roadmap ? getRoadmapExpiresAt(roadmap) : null;
    const active = Boolean(
      roadmap &&
      ["queued", "processing"].includes(roadmap.generationStatus) &&
      (!roadmap.jobId || !jobId || roadmap.jobId === jobId) &&
      roadmapExpiry !== null && roadmapExpiry > new Date(),
    );
    return res.status(200).json({ active });
  } catch (error) {
    console.error("Could not validate background workflow source:", error);
    return res.status(503).json({ active: false });
  }
}
