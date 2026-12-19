import type { Request, Response } from "express";
import {
  getDashboardActivity,
  getDashboardAnalytics,
  getDashboardOverview,
} from "../services/dashboard.service";
import {
  activityQuerySchema,
  analyticsQuerySchema,
} from "../validation/dashboard.validation";

export async function dashboardOverview(req: Request, res: Response) {
  try {
    const data = await getDashboardOverview(req.userId!);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Could not load dashboard overview:", error);
    return res
      .status(500)
      .json({ message: "Could not load your dashboard right now." });
  }
}

export async function dashboardActivity(req: Request, res: Response) {
  const parsed = activityQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid activity filters.",
      errors: parsed.error.issues,
    });
  }
  try {
    const data = await getDashboardActivity(req.userId!, parsed.data);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Invalid dashboard activity cursor"
    ) {
      return res.status(400).json({ message: error.message });
    }
    console.error("Could not load dashboard activity:", error);
    return res
      .status(500)
      .json({ message: "Could not load dashboard activity right now." });
  }
}

export async function dashboardAnalytics(req: Request, res: Response) {
  const parsed = analyticsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid analytics date range.",
      errors: parsed.error.issues,
    });
  }
  try {
    const data = await getDashboardAnalytics(req.userId!, parsed.data.range);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Could not load dashboard analytics:", error);
    return res
      .status(500)
      .json({ message: "Could not load dashboard analytics right now." });
  }
}
