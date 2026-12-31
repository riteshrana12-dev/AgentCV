import type { Difficulty, InterviewType } from "@prisma/client";
import client from "../config/prismaClient";
import { getInterviewExpiresAt } from "./retentionPolicy.service";

export type ReusedInterviewContextInput = {
  sourceInterviewId: string;
  companyName: string;
  position: string;
  difficulty: Difficulty;
  interviewType: InterviewType;
  duration: number;
  focusAreas: string;
  jd: string;
  githubUsername?: string;
};

export class InterviewContextServiceError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "InterviewContextServiceError";
  }
}

export async function getReusableInterviewContext(
  userId: string,
  interviewId: string,
) {
  const interview = await client.interviewSession.findFirst({
    where: {
      id: interviewId,
      userId,
      interviewMode: "standard",
      status: { in: ["in_progress", "completed", "abandoned"] },
      turns: { some: {} },
    },
    select: {
      id: true,
      companyName: true,
      position: true,
      difficulty: true,
      interviewType: true,
      duration: true,
      status: true,
      startedAt: true,
      endedAt: true,
      resumeText: true,
      jd: true,
      focusAreas: true,
      githubUsername: true,
      evaluation: {
        select: {
          status: true,
          completedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });

  if (!interview) return null;
  if (getInterviewExpiresAt(interview, interview.evaluation) <= new Date()) {
    throw new InterviewContextServiceError(
      "This interview context has expired.",
      410,
    );
  }

  if (!interview.resumeText?.trim() || !interview.jd?.trim()) {
    throw new InterviewContextServiceError(
      "This interview does not have saved resume and job context to reuse.",
      409,
    );
  }

  return interview;
}

export async function createInterviewFromSavedContext(
  userId: string,
  input: ReusedInterviewContextInput,
) {
  return client.$transaction(async (transaction) => {
    const source = await transaction.interviewSession.findFirst({
      where: {
        id: input.sourceInterviewId,
        userId,
        interviewMode: "standard",
      },
      select: {
        resumeText: true,
        status: true,
        startedAt: true,
        endedAt: true,
        evaluation: {
          select: {
            status: true,
            completedAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!source) {
      throw new InterviewContextServiceError(
        "The selected interview context was not found.",
        404,
      );
    }
    if (getInterviewExpiresAt(source, source.evaluation) <= new Date()) {
      throw new InterviewContextServiceError(
        "This interview context has expired.",
        410,
      );
    }

    const resumeText = source.resumeText?.trim();
    if (!resumeText) {
      throw new InterviewContextServiceError(
        "The selected interview has no saved resume text to reuse.",
        409,
      );
    }

    const session = await transaction.interviewSession.create({
      data: {
        userId,
        companyName: input.companyName,
        position: input.position,
        difficulty: input.difficulty,
        interviewType: input.interviewType,
        duration: input.duration,
        focusAreas: input.focusAreas,
        jd: input.jd,
        githubUsername: input.githubUsername || null,
        resumeText,
        status: "created",
      },
      select: { id: true, resumeText: true },
    });

    return session;
  });
}
