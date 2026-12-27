import { Request, Response } from "express";
import Client from "../config/prismaClient";
import api from "../config/api";
import { withSignedResumeDocuments } from "../services/resumeDocuments.service";
import { hideInternalExperienceEvaluation } from "../services/resumeAnalysisResponse.service";
import { getResumeExpiresAt } from "../services/retentionPolicy.service";

const POLL_INTERVAL_MS = 2_500;

function writeProgress(res: Response, snapshot: Record<string, unknown>) {
  const sequence = Number(snapshot.sequence ?? 0);
  res.write(
    `id: ${sequence}\nevent: progress\ndata: ${JSON.stringify(snapshot)}\n\n`,
  );
}

const tailorResumeEventStream = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const resumeId = String(req.params.id);
  const owner = await Client.resume.findFirst({
    where: { id: resumeId, userId: req.userId! },
    select: {
      id: true,
      createdAt: true,
      completedAt: true,
      retentionClaimedAt: true,
    },
  });

  if (!owner) {
    res.status(404).json({ message: "Resume analysis was not found." });
    return;
  }
  if (owner.retentionClaimedAt || getResumeExpiresAt(owner) <= new Date()) {
    res.status(410).json({ message: "This resume analysis has expired or is being removed." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let closed = false;
  let timer: NodeJS.Timeout | undefined;
  let lastSequence = Number(req.get("Last-Event-ID") || 0);
  let lastSnapshot = "";
  let lastHeartbeatAt = Date.now();

  const stop = () => {
    closed = true;
    if (timer) clearTimeout(timer);
    res.off("close", stop);
  };
  res.on("close", stop);

  const poll = async () => {
    if (closed) return;
    try {
      const resume = await Client.resume.findFirst({
        where: { id: resumeId, userId: req.userId! },
        include: { suggestion: true },
      });
      if (!resume) {
        writeProgress(res, {
          analysisId: resumeId,
          sequence: lastSequence + 1,
          status: "failed",
          message: "This resume analysis is no longer available.",
          timestamp: new Date().toISOString(),
          stages: [],
        });
        res.end();
        stop();
        return;
      }
      if (resume.retentionClaimedAt || getResumeExpiresAt(resume) <= new Date()) {
        writeProgress(res, {
          analysisId: resumeId,
          sequence: lastSequence + 1,
          status: "expired",
          message: "This resume analysis has expired or is being removed.",
          timestamp: new Date().toISOString(),
          stages: [],
        });
        res.end();
        stop();
        return;
      }

      if (resume.status === "finished") {
        const {
          retentionClaimedAt: _claimAt,
          retentionClaimToken: _claimToken,
          ...visibleResume
        } = resume;
        const signedResume = hideInternalExperienceEvaluation(
          await withSignedResumeDocuments(visibleResume),
        );
        writeProgress(res, {
          analysisId: resumeId,
          sequence: lastSequence + 1,
          status: "completed",
          message: "Your resume analysis is ready.",
          timestamp: new Date().toISOString(),
          stages: [],
          result: signedResume,
        });
        res.end();
        stop();
        return;
      }
      if (resume.status === "failed") {
        writeProgress(res, {
          analysisId: resumeId,
          sequence: lastSequence + 1,
          status: "failed",
          message:
            "AI services could not complete this analysis right now. Please try again in a few minutes.",
          timestamp: new Date().toISOString(),
          stages: [],
        });
        res.end();
        stop();
        return;
      }

      let snapshot: Record<string, unknown> | null = null;
      try {
        const response = await api.get(
          `/resume/job-status/${encodeURIComponent(resumeId)}`,
          {
            headers: { "x-worker-secret": process.env.WORKER_SECRET },
            timeout: 8_000,
          },
        );
        snapshot = response.data as Record<string, unknown>;
      } catch (error) {
        const status = (error as { response?: { status?: number } }).response
          ?.status;
        if (status !== 404) {
          console.warn("Resume progress snapshot is temporarily unavailable", {
            resumeId,
            status,
          });
        }
      }

      if (snapshot) {
        const sequence = Number(snapshot.sequence ?? 0);
        const serialized = JSON.stringify(snapshot);
        if (sequence > lastSequence || serialized !== lastSnapshot) {
          writeProgress(res, snapshot);
          lastSequence = sequence;
          lastSnapshot = serialized;
        }
        if (snapshot.status === "failed") {
          await Client.resume
            .updateMany({
              where: {
                id: resumeId,
                userId: req.userId!,
                status: "pending",
                retentionClaimedAt: null,
                createdAt: {
                  gt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
                },
              },
              data: { status: "failed", completedAt: new Date() },
            })
            .catch((error) => {
              console.error(
                "Could not persist failed resume worker state:",
                error,
              );
            });
          res.end();
          stop();
          return;
        }
      } else if (!lastSnapshot) {
        // Durable AI progress may have expired; never pretend that a DB pending row
        // means an active stage. The UI can accurately show a queued/unknown state.
        const queued = {
          analysisId: resumeId,
          sequence: ++lastSequence,
          status: "queued",
          stage: null,
          message:
            "Waiting for the processing worker to report its current state.",
          timestamp: new Date().toISOString(),
          stages: [],
        };
        writeProgress(res, queued);
        lastSnapshot = JSON.stringify(queued);
      }
    } catch (error) {
      console.error("Resume progress stream poll failed:", error);
      if (!closed && !res.writableEnded) {
        res.write(
          `event: connection\ndata: ${JSON.stringify({ status: "connection_error", message: "Progress updates are temporarily unavailable." })}\n\n`,
        );
      }
    }

    if (!closed && Date.now() - lastHeartbeatAt >= 15_000) {
      res.write(`: heartbeat ${Date.now()}\n\n`);
      lastHeartbeatAt = Date.now();
    }
    if (!closed) timer = setTimeout(poll, POLL_INTERVAL_MS);
  };

  await poll();
};

export default tailorResumeEventStream;
