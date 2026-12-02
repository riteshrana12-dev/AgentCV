import { Request, Response } from "express";
import client from "../config/prismaClient";

const historyInclude = {
  suggestion: true,
} as const;

export const listResumeHistory = async (req: Request, res: Response) => {
  try {
    const resumes = await client.resume.findMany({
      where: { userId: req.userId! },
      include: historyInclude,
      orderBy: { createdAt: "desc" },
    });
    return res.status(200).json({ data: resumes });
  } catch (error) {
    console.error("Could not load resume history:", error);
    return res.status(500).json({ message: "Could not load resume history." });
  }
};

export const getResumeHistoryItem = async (req: Request, res: Response) => {
  try {
    const resume = await client.resume.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
      include: historyInclude,
    });
    if (!resume) {
      return res.status(404).json({ message: "Resume analysis was not found." });
    }
    return res.status(200).json({ data: resume });
  } catch (error) {
    console.error("Could not load resume analysis:", error);
    return res.status(500).json({ message: "Could not load this resume analysis." });
  }
};
