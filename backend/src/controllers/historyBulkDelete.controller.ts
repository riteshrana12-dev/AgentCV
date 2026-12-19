import type { Request, Response } from "express";
import { z } from "zod";
import { bulkDeleteHistory } from "../services/historyBulkDelete.service";

const bulkDeleteSchema = z
  .object({
    interviewIds: z.array(z.string().uuid()).max(100).default([]),
    resumeIds: z.array(z.string().uuid()).max(100).default([]),
  })
  .refine((data) => data.interviewIds.length + data.resumeIds.length > 0, {
    message: "Select at least one history item to delete.",
  });

export async function bulkDeleteHistoryItems(req: Request, res: Response) {
  const parsed = bulkDeleteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid bulk-delete request.",
      errors: parsed.error.issues,
    });
  }
  try {
    const counts = await bulkDeleteHistory(
      req.userId!,
      parsed.data.interviewIds,
      parsed.data.resumeIds,
    );
    return res.status(200).json({ success: true, data: counts });
  } catch (error) {
    console.error("Could not bulk-delete history:", error);
    return res
      .status(500)
      .json({ message: "Could not delete the selected history items." });
  }
}
