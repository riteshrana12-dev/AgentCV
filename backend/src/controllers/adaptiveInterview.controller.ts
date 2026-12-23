import type { Request, Response } from "express";
import { z } from "zod";
import { prepareAdaptiveInterviewContext } from "../services/adaptiveInterviewContext.service";

const prepareContextSchema = z.object({
  durationMinutes: z.number().int().min(10).max(30),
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
