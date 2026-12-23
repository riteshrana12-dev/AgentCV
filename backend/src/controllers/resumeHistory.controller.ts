import { Request, Response } from "express";
import client from "../config/prismaClient";
import { withSignedResumeDocuments } from "../services/resumeDocuments.service";
import { hideInternalExperienceEvaluation } from "../services/resumeAnalysisResponse.service";

const HISTORY_PAGE_SIZE = 10;

const historyInclude = {
  suggestion: true,
} as const;

export const listResumeHistory = async (req: Request, res: Response) => {
  try {
    const cursor =
      typeof req.query.cursor === "string" ? req.query.cursor : undefined;
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const search =
      typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
    const pageSize = Math.min(
      HISTORY_PAGE_SIZE,
      Math.max(1, Number(req.query.limit) || HISTORY_PAGE_SIZE),
    );
    const resumes = await client.resume.findMany({
      where: {
        userId: req.userId!,
        ...(status && ["pending", "finished", "failed"].includes(status)
          ? { status }
          : {}),
        ...(search
          ? {
              OR: [
                {
                  fileName: { contains: search, mode: "insensitive" as const },
                },
                { jd: { contains: search, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: pageSize + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = resumes.length > pageSize;
    const page = hasMore ? resumes.slice(0, pageSize) : resumes;
    const items = page.map((resume) => ({
      ...resume,
      originalResumeUrl: null,
      tailoredResumeUrlPdf: null,
      tailoreResumeUrlDocx: null,
    }));
    return res.status(200).json({
      data: items,
      pagination: {
        nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
        hasMore,
      },
    });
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
      return res
        .status(404)
        .json({ message: "Resume analysis was not found." });
    }
    return res
      .status(200)
      .json({
        data: hideInternalExperienceEvaluation(
          await withSignedResumeDocuments(resume),
        ),
      });
  } catch (error) {
    console.error("Could not load resume analysis:", error);
    return res
      .status(500)
      .json({ message: "Could not load this resume analysis." });
  }
};

export const deleteResumeHistoryItem = async (req: Request, res: Response) => {
  try {
    const resumeId = String(req.params.id);
    const deleted = await client.$transaction(async (tx) => {
      const resume = await tx.resume.findFirst({
        where: { id: resumeId, userId: req.userId! },
        select: { id: true },
      });

      if (!resume) return false;

      // Keep interview sessions intact if they referenced this resume.
      await tx.interviewSession.updateMany({
        where: { resumeId },
        data: { resumeId: null },
      });
      await tx.resume.delete({ where: { id: resumeId } });
      return true;
    });

    if (!deleted) {
      return res
        .status(404)
        .json({ message: "Resume analysis was not found." });
    }
    return res.status(200).json({ message: "Resume analysis deleted." });
  } catch (error) {
    console.error("Could not delete resume history item:", error);
    return res
      .status(500)
      .json({ message: "Could not delete this resume analysis." });
  }
};
