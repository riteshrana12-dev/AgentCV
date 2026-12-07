import { Request, Response } from "express";
import client from "../config/prismaClient";
import api from "../config/api";

export const listInterviewHistory = async (req: Request, res: Response) => {
  try {
    const interviewSessions = await client.interviewSession.findMany({
      where: { userId: req.userId! },
      select: {
        id: true,
        companyName: true,
        position: true,
        difficulty: true,
        interviewType: true,
        focusAreas: true,
        status: true,
        duration: true,
        startedAt: true,
        endedAt: true,
        _count: { select: { turns: true } },
      },
      orderBy: { startedAt: "desc" },
    });
    return res.status(200).json({ data: interviewSessions });
  } catch (error) {
    console.error("Could not load interview history:", error);
    return res
      .status(500)
      .json({ message: "Could not load interview history." });
  }
};

export const getInterviewHistoryItem = async (req: Request, res: Response) => {
  try {
    const interviewSession = await client.interviewSession.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
      select: {
        id: true,
        companyName: true,
        position: true,
        difficulty: true,
        jd: true,
        interviewType: true,
        focusAreas: true,
        status: true,
        duration: true,
        startedAt: true,
        endedAt: true,
        turns: {
          select: {
            idx: true,
            role: true,
            text: true,
            wasInterrupted: true,
            createdAt: true,
          },
          orderBy: { idx: "asc" },
        },
      },
    });

    if (!interviewSession) {
      return res
        .status(404)
        .json({ message: "Interview session was not found." });
    }

    return res.status(200).json({ data: interviewSession });
  } catch (error) {
    console.error("Could not load interview history item:", error);
    return res
      .status(500)
      .json({ message: "Could not load this interview session." });
  }
};

export const deleteInterviewHistoryItem = async (
  req: Request,
  res: Response,
) => {
  try {
    const sessionId = String(req.params.id);

    const deleted = await client.$transaction(async (tx) => {
      const session = await tx.interviewSession.findFirst({
        where: { id: sessionId, userId: req.userId! },
        select: { id: true },
      });

      if (!session) return false;

      await tx.interviewSession.delete({ where: { id: sessionId } });
      return true;
    });

    if (!deleted) {
      return res
        .status(404)
        .json({ message: "Interview session was not found." });
    }

    return res
      .status(200)
      .json({ message: "Interview session deleted successfully." });
  } catch (error) {
    console.error("Could not delete interview session:", error);
    return res
      .status(500)
      .json({ message: "Could not delete interview session." });
  }
};

export const interviewEvaluation = async (req: Request, res: Response) => {
  try {
    const interviewSession = await client.interviewSession.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
      select: {
        id: true,
        companyName: true,
        position: true,
        difficulty: true,
        jd: true,
        interviewType: true,
        focusAreas: true,
        status: true,
        duration: true,
        startedAt: true,
        endedAt: true,
        turns: {
          select: {
            idx: true,
            role: true,
            text: true,
            wasInterrupted: true,
            createdAt: true,
          },
          orderBy: { idx: "asc" },
        },
      },
    });

    if (!interviewSession) {
      return res
        .status(404)
        .json({ message: "Interview session was not found." });
    }

    const workerResponse = await api.post("interview/evaluate", {
      interviewSessionId: interviewSession.id,
      interviewData: interviewSession,
      callbackUrl: `${process.env.NODEJS_HOST}/api/v1/interview/history/${interviewSession.id}/evaluation-callback`,
    });
    // Perform evaluation logic here (e.g., analyze the turns, generate feedback, etc.)

    return res
      .status(200)
      .json({ message: "Interview evaluation successful." });
  } catch (error) {
    console.error("Could not evaluate interview:", error);
    return res.status(500).json({ message: "Could not evaluate interview." });
  }
};
