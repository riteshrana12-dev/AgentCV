import type { Request, Response } from "express";
import Client from "../config/prismaClient";
import { clearWebRTCSignals, getWebRTCSignals } from "../webrtc/signalStore";
import { destroyBranch, handleWebRTCSignal } from "../webrtc/peerManager";
import { getInterviewIceServers } from "../webrtc/iceConfig";
import {
  getInterviewRecoverySnapshot,
  interviewReconnectTtlSeconds,
} from "../services/interviewRecoveryCache.service";
import { getInterviewGithubPreparation } from "../services/interviewGithubContext.service";

export const getWebRTCIceConfig = (req: Request, res: Response) => {
  try {
    res.set("Cache-Control", "no-store");
    return res.json({ iceServers: getInterviewIceServers() });
  } catch (error) {
    return res.status(503).json({
      message:
        error instanceof Error
          ? error.message
          : "WebRTC ICE servers are not configured.",
    });
  }
};

export const postWebRTCSignal = async (req: Request, res: Response) => {
  const { sessionId, peerId, type, payload } = req.body ?? {};

  if (!sessionId || !peerId || !type) {
    return res.status(400).json({
      message: "sessionId, peerId, and type are required.",
    });
  }

  if (!["offer", "answer", "candidate"].includes(type)) {
    return res.status(400).json({ message: "Unsupported WebRTC signal type." });
  }

  const interviewSession = await Client.interviewSession.findFirst({
    where: {
      id: String(sessionId),
      userId: req.userId!,
    },
  });

  if (!interviewSession) {
    return res.status(404).json({ message: "Interview session not found." });
  }
  if (
    interviewSession.status === "completed" ||
    interviewSession.status === "abandoned"
  ) {
    return res
      .status(409)
      .json({ message: "This interview session is already closed." });
  }
  if (
    interviewSession.interviewMode === "standard" &&
    !interviewSession.resumeText
  ) {
    return res
      .status(409)
      .json({ message: "Interview resume context is not ready." });
  }
  if (
    interviewSession.interviewMode === "adaptive" &&
    (!interviewSession.adaptiveContext ||
      typeof interviewSession.adaptiveContext !== "object" ||
      Array.isArray(interviewSession.adaptiveContext))
  ) {
    return res.status(409).json({
      message:
        "Adaptive interview context is not ready. Please prepare the session again.",
    });
  }
  if (
    interviewSession.interviewMode === "project" &&
    (!interviewSession.projectContext ||
      typeof interviewSession.projectContext !== "object" ||
      Array.isArray(interviewSession.projectContext))
  ) {
    return res.status(409).json({
      message:
        "Project interview context is not ready. Prepare the project again.",
    });
  }

  if (interviewSession.interviewMode === "standard") {
    try {
      const githubPreparation = await getInterviewGithubPreparation(
        interviewSession.id,
      );
      if (githubPreparation?.status === "preparing") {
        return res.status(425).json({
          message: "Interview context preparation is still in progress.",
        });
      }
    } catch (error) {
      // GitHub data is optional. Redis trouble should not make the interview unavailable.
      console.warn(
        `Could not check GitHub context before WebRTC startup | session_id=${interviewSession.id} | reason=${error instanceof Error ? error.message : "unknown error"}`,
      );
    }
  }

  try {
    await handleWebRTCSignal(
      String(sessionId),
      String(peerId),
      type,
      payload ?? null,
      {
        interviewMode: interviewSession.interviewMode,
        adaptiveContext: interviewSession.adaptiveContext,
        projectContext: interviewSession.projectContext,
        resumeText: interviewSession.resumeText,
        jd: interviewSession.jd,
        position: interviewSession.position,
        companyName: interviewSession.companyName,
        difficulty: interviewSession.difficulty,
        interviewType: interviewSession.interviewType,
        focusAreas: interviewSession.focusAreas,
        duration: interviewSession.duration,
        githubUsername: interviewSession.githubUsername,
      },
    );

    return res.json({
      ok: true,
      sessionId: String(sessionId),
      peerId: String(peerId),
      type,
    });
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error
          ? error.message
          : "Invalid WebRTC signal payload.",
    });
  }
};

export const getWebRTCSignal = async (req: Request, res: Response) => {
  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });

  const sessionId = req.query.sessionId;
  const peerId = req.query.peerId;

  if (!sessionId) {
    return res.status(400).json({ message: "sessionId is required." });
  }

  const interviewSession = await Client.interviewSession.findFirst({
    where: {
      id: String(sessionId),
      userId: req.userId!,
    },
  });

  if (!interviewSession) {
    return res.status(404).json({ message: "Interview session not found." });
  }

  const signals = getWebRTCSignals(
    String(sessionId),
    peerId ? String(peerId) : undefined,
  );

  if (peerId) {
    clearWebRTCSignals(String(sessionId), String(peerId));
  }

  return res.json({ signals });
};

export const closeWebRTCPeer = async (req: Request, res: Response) => {
  const { sessionId, peerId } = req.body ?? {};
  if (!sessionId || !peerId) {
    return res
      .status(400)
      .json({ message: "sessionId and peerId are required." });
  }

  const interviewSession = await Client.interviewSession.findFirst({
    where: { id: String(sessionId), userId: req.userId! },
    select: { id: true },
  });
  if (!interviewSession) {
    return res.status(404).json({ message: "Interview session not found." });
  }

  await destroyBranch(
    String(sessionId),
    String(peerId),
    "browser-close-request",
  );
  return res.json({ ok: true });
};

export const getInterviewReconnectState = async (
  req: Request,
  res: Response,
) => {
  const interviewId = req.params.id;
  const userId = req.userId;

  if (!interviewId || !userId) {
    return res
      .status(400)
      .json({ message: "interviewId and userId are required." });
  }

  try {
    const session = await Client.interviewSession.findFirst({
      where: { id: String(interviewId), userId: userId },
      select: {
        id: true,
        interviewMode: true,
        adaptiveContext: true,
        projectContext: true,
        learningTrack: true,
        status: true,
        companyName: true,
        position: true,
        difficulty: true,
        jd: true,
        resumeText: true,
        interviewType: true,
        focusAreas: true,
        duration: true,
        githubUsername: true,
        startedAt: true,
      },
    });

    if (!session) {
      return res.status(404).json({
        message: "Interview session not found.",
      });
    }

    const statusAllowsResume =
      session.status === "created" || session.status === "in_progress";
    const reconnectWindowOpen =
      interviewReconnectTtlSeconds({
        startedAt: session.startedAt.toISOString(),
        durationMinutes: session.duration,
      }) > 0;
    const resumable = statusAllowsResume && reconnectWindowOpen;

    if (!resumable) {
      return res.status(200).json({
        success: true,
        resumable: false,
        status: session.status,
        message: reconnectWindowOpen
          ? "This interview cannot be resumed."
          : "The interview reconnect window has expired.",
      });
    }

    const recovery = await getInterviewRecoverySnapshot(session.id);
    const remainingSeconds = recovery?.remainingSeconds ?? 0;

    return res.status(200).json({
      success: true,
      message: "connection successfull",
      sessionId: session.id,
      resumable: true,
      status: session.status,
      turns: recovery?.turns ?? [],
      remainingSeconds,
      interviewContext: {
        mode: session.interviewMode,
        adaptiveContext: session.adaptiveContext,
        projectContext: session.projectContext,
        learningTrack: session.learningTrack,
        resumeText: session.resumeText,
        jd: session.jd,
        role: session.position,
        difficulty: session.difficulty,
        interviewType: session.interviewType,
        focusArea: session.focusAreas,
        duration: session.duration,
        githubUsername: session.githubUsername,
        startedAt: session.startedAt,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message:
        error instanceof Error
          ? error.message
          : "error in reconnecting please try again.",
    });
  }
};
