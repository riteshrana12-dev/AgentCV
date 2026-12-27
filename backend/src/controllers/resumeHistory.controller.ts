import { Request, Response } from "express";
import client from "../config/prismaClient";
import { withSignedResumeDocuments } from "../services/resumeDocuments.service";
import { hideInternalExperienceEvaluation } from "../services/resumeAnalysisResponse.service";
import { deleteOwnedResumeRecords } from "../services/resumeDeletion.service";
import { getResumeExpiresAt } from "../services/retentionPolicy.service";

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
    const retentionCutoff = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);
    const resumes = await client.resume.findMany({
      where: {
        userId: req.userId!,
        retentionClaimedAt: null,
        AND: [
          {
            OR: [
              { completedAt: { gt: retentionCutoff } },
              { completedAt: null, createdAt: { gt: retentionCutoff } },
            ],
          },
          ...(search
            ? [{
                OR: [
                  { fileName: { contains: search, mode: "insensitive" as const } },
                  { jd: { contains: search, mode: "insensitive" as const } },
                ],
              }]
            : []),
        ],
        ...(status && ["pending", "finished", "failed"].includes(status)
          ? { status }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: pageSize + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = resumes.length > pageSize;
    const page = hasMore ? resumes.slice(0, pageSize) : resumes;
    const items = page.map(({ retentionClaimedAt: _claimAt, retentionClaimToken: _claimToken, ...resume }) => ({
      ...resume,
      expiresAt: getResumeExpiresAt(resume).toISOString(),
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
    if (resume.retentionClaimedAt) {
      return res.status(410).json({ message: "This resume analysis is being removed." });
    }
    if (getResumeExpiresAt(resume) <= new Date()) {
      return res.status(410).json({ message: "This resume analysis has expired." });
    }
    const {
      retentionClaimedAt: _claimAt,
      retentionClaimToken: _claimToken,
      ...visibleResume
    } = resume;
    return res.status(200).json({
      data: hideInternalExperienceEvaluation(
        {
          ...(await withSignedResumeDocuments(visibleResume)),
          expiresAt: getResumeExpiresAt(resume).toISOString(),
        },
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
    const ownedResume = await client.resume.findFirst({
      where: { id: resumeId, userId: req.userId! },
      select: { id: true },
    });
    if (!ownedResume) {
      return res
        .status(404)
        .json({ message: "Resume analysis was not found." });
    }
    const deletedCount = await deleteOwnedResumeRecords(req.userId!, [resumeId]);

    if (!deletedCount) {
      return res
        .status(409)
        .json({ message: "This resume analysis is already being deleted. Refresh and try again." });
    }
    return res.status(200).json({ message: "Resume analysis deleted." });
  } catch (error) {
    console.error("Could not delete resume history item:", error);
    return res
      .status(500)
      .json({ message: "Could not delete this resume analysis." });
  }
};
