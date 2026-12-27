import type { Request, Response } from "express";
import client from "../config/prismaClient";
import { getInterviewExpiresAt } from "../services/retentionPolicy.service";
import {
  buildInterviewEvaluationPdf,
  buildLearningRoadmapPdf,
} from "../services/reportPdf.service";
import { getLearningRoadmap } from "../services/learningRoadmap.service";

function fileSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 70) || "agentcv-report";
}

function sendPdf(res: Response, filename: string, content: Buffer) {
  const hasPdfHeader = content.subarray(0, 5).toString("ascii") === "%PDF-";
  const endWindow = content.subarray(Math.max(0, content.length - 32)).toString("ascii");
  if (!hasPdfHeader || !endWindow.includes("%%EOF")) {
    throw new Error("Generated report did not pass PDF integrity checks.");
  }

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Content-Length", content.length);
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(content);
}

export async function downloadInterviewEvaluationPdf(req: Request, res: Response) {
  try {
    const session = await client.interviewSession.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
      select: {
        id: true,
        position: true,
        companyName: true,
        difficulty: true,
        interviewType: true,
        interviewMode: true,
        status: true,
        startedAt: true,
        endedAt: true,
        evaluation: true,
        turns: {
          select: { idx: true, role: true, text: true },
          orderBy: { idx: "asc" },
        },
      },
    });
    if (!session) return res.status(404).json({ message: "Interview session was not found." });
    if (!session.evaluation || session.evaluation.status !== "completed") {
      return res.status(409).json({ message: "Complete the interview evaluation before downloading its report." });
    }
    if (getInterviewExpiresAt(session, session.evaluation) <= new Date()) {
      return res.status(410).json({ message: "This interview report has passed its retention date." });
    }

    const content = await buildInterviewEvaluationPdf({
      session: session as unknown as Record<string, unknown>,
      evaluation: session.evaluation as unknown as Record<string, unknown>,
      turns: session.turns,
    });
    return sendPdf(res, `${fileSlug(session.position)}-interview-evaluation.pdf`, content);
  } catch (error) {
    console.error("Could not generate interview evaluation PDF:", error);
    return res.status(500).json({ message: "Could not generate this interview report." });
  }
}

export async function downloadLearningRoadmapPdf(req: Request, res: Response) {
  try {
    const roadmap = await getLearningRoadmap(req.userId!, String(req.params.id));
    if (!roadmap) return res.status(404).json({ message: "Learning roadmap was not found." });
    if (roadmap.generationStatus !== "completed") {
      return res.status(409).json({ message: "Wait for roadmap generation to finish before downloading it." });
    }
    if (new Date(roadmap.expiresAt) <= new Date()) {
      return res.status(410).json({ message: "This roadmap has passed its retention date." });
    }

    const content = await buildLearningRoadmapPdf(roadmap as unknown as Record<string, unknown>);
    return sendPdf(res, `${fileSlug(roadmap.title)}-learning-roadmap.pdf`, content);
  } catch (error) {
    console.error("Could not generate learning roadmap PDF:", error);
    return res.status(500).json({ message: "Could not generate this learning roadmap." });
  }
}
