import { Request, Response } from "express";
import { z } from "zod";
import client from "../config/prismaClient";
import { getInterviewExpiresAt, getRoadmapExpiresAt } from "../services/retentionPolicy.service";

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
