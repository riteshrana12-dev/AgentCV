import type { Request, Response } from "express";
import Client from "../config/prismaClient";
import { getInterviewGithubPreparation } from "../services/interviewGithubContext.service";

export async function getInterviewGithubContextStatus(
  req: Request,
  res: Response,
) {
  const sessionId = String(req.params.id);
  const session = await Client.interviewSession.findFirst({
    where: { id: sessionId, userId: req.userId! },
    select: { id: true },
  });
  if (!session) {
    return res.status(404).json({ message: "Interview session not found." });
  }

  try {
    const preparation = await getInterviewGithubPreparation(sessionId);
    return res.status(200).json({
      status: preparation?.status ?? "unavailable",
      projectCount: preparation?.context.github_projects.length ?? 0,
    });
  } catch (error) {
    console.warn(
      `Could not read interview GitHub preparation status | session_id=${sessionId} | reason=${error instanceof Error ? error.message : "unknown error"}`,
    );
    return res.status(200).json({ status: "unavailable", projectCount: 0 });
  }
}
