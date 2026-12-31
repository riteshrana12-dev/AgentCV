import type { Request, Response } from "express";
import { z } from "zod";
import {
  createAdaptiveInterviewSession,
  getAdaptiveInterviewEligibility,
  prepareAdaptiveInterviewContext,
} from "../services/adaptiveInterviewContext.service";
import { interviewQuotaFailure } from "../services/interviewUsageLimit.service";

export async function getAdaptiveEligibility(req: Request, res: Response) {
  try {
    const eligibility = await getAdaptiveInterviewEligibility(req.userId!);
    return res.status(200).json({ eligibility });
  } catch (error) {
    console.error("Could not check adaptive interview eligibility:", error);
    return res.status(500).json({
      message: "Could not check adaptive interview eligibility right now.",
    });
  }
}

const prepareContextSchema = z.object({
  durationMinutes: z.number().int().refine((value) => [10, 15, 20].includes(value), {
    message: "Interview duration must be 10, 15, or 20 minutes.",
  }),
  learningTrack: z.string().trim().min(2).max(100).optional(),
}).strict();

export async function prepareAdaptiveContext(req: Request, res: Response) {
  const parsed = prepareContextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Adaptive interview settings are invalid.",
      errors: parsed.error.issues,
    });
  }

  try {
    const result = await prepareAdaptiveInterviewContext(req.userId!, parsed.data);
    if (!result.eligible) {
      return res.status(409).json({
        message: "Complete at least three sufficiently assessed interviews to use adaptive practice.",
        eligibility: result,
      });
    }
    return res.status(200).json({ data: result.context });
  } catch (error) {
    console.error("Could not prepare adaptive interview context:", error);
    return res.status(500).json({
      message: "Could not prepare adaptive interview context right now.",
    });
  }
}

export async function createAdaptiveSession(req: Request, res: Response) {
  const parsed = prepareContextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Adaptive interview settings are invalid.",
      errors: parsed.error.issues,
    });
  }

  try {
    const result = await createAdaptiveInterviewSession(req.userId!, parsed.data);
    if (!result.eligible) {
      return res.status(409).json({
        message: "Complete at least three sufficiently assessed interviews to use adaptive practice.",
        eligibility: result,
      });
    }
    return res.status(201).json({
      success: true,
      sessionId: result.sessionId,
      data: result.context,
    });
  } catch (error) {
    const quotaFailure = interviewQuotaFailure(error);
    if (quotaFailure) {
      if (quotaFailure.retryAfterSeconds) {
        res.setHeader("Retry-After", String(quotaFailure.retryAfterSeconds));
      }
      return res.status(quotaFailure.statusCode).json({
        message: quotaFailure.message,
      });
    }
    console.error("Could not create adaptive interview session:", error);
    return res.status(500).json({
      message: "Could not create the adaptive interview session right now.",
    });
  }
}
