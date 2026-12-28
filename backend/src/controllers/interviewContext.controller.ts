import type { Request, Response } from "express";
import { z } from "zod";
import {
  createInterviewFromSavedContext,
  getReusableInterviewContext as loadReusableInterviewContext,
  InterviewContextServiceError,
} from "../services/interviewContext.service";
import { startInterviewGithubContextPreparation } from "../services/interviewGithubContext.service";

const createFromContextSchema = z.object({
  sourceInterviewId: z.string().uuid(),
  companyName: z.string().trim().min(2).max(100),
  position: z.string().trim().min(2).max(100),
  difficulty: z.enum(["intern", "junior", "mid", "senior"]),
  interviewType: z.enum(["technical", "behavioral", "mixed"]),
  duration: z.coerce.number().int().min(10).max(30),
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
  const parsed = createFromContextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "The interview setup details are invalid.",
      errors: parsed.error.issues,
    });
  }

  try {
    const session = await createInterviewFromSavedContext(
      req.userId!,
      parsed.data,
    );

    await startInterviewGithubContextPreparation(session.id, {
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
    if (error instanceof InterviewContextServiceError) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    console.error("Could not create interview from saved context:", error);
    return res.status(500).json({
      message: "Could not create the interview session right now.",
    });
  }
}
