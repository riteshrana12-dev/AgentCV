import { z } from "zod";

const activityStatuses = [
  "pending",
  "finished",
  "failed",
  "created",
  "in_progress",
  "completed",
  "abandoned",
] as const;

export const activityQuerySchema = z.object({
  type: z.enum(["all", "resume", "interview"]).default("all"),
  status: z.enum(activityStatuses).optional(),
  range: z.enum(["7d", "30d", "90d", "all"]).default("all"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(512).optional(),
});

export const analyticsQuerySchema = z.object({
  range: z.enum(["7d", "30d", "90d", "all"]).default("30d"),
});

export type ActivityQuery = z.infer<typeof activityQuerySchema>;
