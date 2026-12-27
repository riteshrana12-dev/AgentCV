import type { Request, Response } from "express";
import { z } from "zod";
import api from "../config/api";
import {
  deleteLearningRoadmap,
  cancelLearningRoadmapGeneration as cancelLearningRoadmapGenerationService,
  generateLearningRoadmap,
  getLearningRoadmap,
  listLearningRoadmaps,
  removeFailedRoadmap,
  receiveRoadmapGenerationCallback,
  updateRoadmapProgress,
} from "../services/learningRoadmap.service";

const ROADMAP_STREAM_POLL_MS = 2_500;

function writeRoadmapEvent(res: Response, payload: unknown) {
  res.write(`event: roadmap\ndata: ${JSON.stringify(payload)}\n\n`);
}

const progressSchema = z.object({
  kind: z.enum(["goal", "step"]),
  itemId: z.string().uuid(),
  status: z.enum(["not_started", "in_progress", "completed"]),
});

export async function createLearningRoadmap(req: Request, res: Response) {
  try {
    const result = await generateLearningRoadmap(
      req.userId!,
      String(req.params.id),
    );
    return res.status(result.created ? 202 : 200).json({
      success: true,
      status: result.roadmap.generationStatus,
      data: result.roadmap,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "INTERVIEW_NOT_FOUND")
      return res
        .status(404)
        .json({ error: message, message: "Interview not found." });
    if (message === "INTERVIEW_EXPIRED")
      return res.status(410).json({
        error: message,
        message: "This interview has passed its retention date.",
      });
    if (message === "EVALUATION_NOT_COMPLETED")
      return res.status(409).json({
        error: message,
        message:
          "Complete the interview evaluation before generating a roadmap.",
      });
    if (message === "NO_CANDIDATE_TURNS")
      return res.status(422).json({
        error: message,
        message: "There is not enough interview evidence to build a roadmap.",
      });
    console.error("Could not generate learning roadmap:", error);
    return res.status(503).json({
      error: message,
      message:
        "The learning roadmap could not be generated right now. Please try again.",
    });
  }
}

export async function roadmapGenerationCallback(req: Request, res: Response) {
  try {
    await receiveRoadmapGenerationCallback(String(req.params.id), req.body);
    return res.status(200).json({ success: true });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "INVALID_ROADMAP_CALLBACK"
    ) {
      return res
        .status(400)
        .json({ message: "Invalid roadmap callback payload." });
    }
    console.error("Could not process roadmap generation callback:", error);
    return res
      .status(500)
      .json({ message: "Could not save roadmap generation result." });
  }
}

export async function listRoadmaps(req: Request, res: Response) {
  try {
    return res
      .status(200)
      .json({ success: true, data: await listLearningRoadmaps(req.userId!) });
  } catch (error) {
    console.error("Could not list learning roadmaps:", error);
    return res
      .status(500)
      .json({ message: "Could not load learning roadmaps." });
  }
}

export async function getRoadmap(req: Request, res: Response) {
  try {
    const roadmap = await getLearningRoadmap(
      req.userId!,
      String(req.params.id),
    );
    return roadmap
      ? res.status(200).json({ success: true, data: roadmap })
      : res.status(404).json({ message: "Learning roadmap not found." });
  } catch (error) {
    console.error("Could not load learning roadmap:", error);
    return res
      .status(500)
      .json({ message: "Could not load this learning roadmap." });
  }
}

export async function streamRoadmap(
  req: Request,
  res: Response,
): Promise<void> {
  const roadmapId = String(req.params.id);
  const owner = await getLearningRoadmap(req.userId!, roadmapId);
  if (!owner) {
    res.status(404).json({ message: "Learning roadmap not found." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let closed = false;
  let timer: NodeJS.Timeout | undefined;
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
      let roadmap = await getLearningRoadmap(req.userId!, roadmapId);
      if (!roadmap) {
        writeRoadmapEvent(res, {
          roadmap: {
            id: roadmapId,
            generationStatus: "failed",
            generationError:
              "This generation attempt was not saved. Please try again from the interview evaluation.",
          },
          progress: null,
        });
        res.end();
        stop();
        return;
      }

      let progress: unknown = null;
      if (
        roadmap.jobId &&
        (roadmap.generationStatus === "queued" ||
          roadmap.generationStatus === "processing") &&
        process.env.WORKER_SECRET
      ) {
        try {
          const statusResponse = await api.get(
            `interview/roadmap-generation-status/${encodeURIComponent(roadmap.jobId)}`,
            {
              headers: { "x-worker-secret": process.env.WORKER_SECRET },
              timeout: 5_000,
            },
          );
          progress = statusResponse.data?.progress ?? null;
          if (
            ["failed", "stopped", "canceled", "finished", "missing"].includes(
              statusResponse.data?.status,
            )
          ) {
            const wasCancelled = ["stopped", "canceled", "cancelled"].includes(
              statusResponse.data?.status,
            );
            const failureMessage =
              statusResponse.data?.message ||
              (statusResponse.data?.status === "missing"
                ? "The roadmap job is no longer available. Please generate it again."
                : "The roadmap worker could not complete this plan. Please try again.");
            const removed = await removeFailedRoadmap(req.userId!, roadmapId);
            if (removed.count > 0) {
              if (wasCancelled) {
                writeRoadmapEvent(res, { cancelled: true });
                res.end();
                stop();
                return;
              }
              writeRoadmapEvent(res, {
                roadmap: {
                  id: roadmapId,
                  generationStatus: "failed",
                  generationError: failureMessage,
                },
                progress: null,
              });
              res.end();
              stop();
              return;
            }
            roadmap = await getLearningRoadmap(req.userId!, roadmapId);
          }
        } catch (statusError) {
          console.warn(
            "Could not read roadmap worker progress:",
            statusError instanceof Error ? statusError.message : statusError,
          );
        }
      }

      if (!roadmap) {
        res.end();
        stop();
        return;
      }

      const snapshot = JSON.stringify({ roadmap, progress });
      if (snapshot !== lastSnapshot) {
        writeRoadmapEvent(res, { roadmap, progress });
        lastSnapshot = snapshot;
      }
      if (["completed", "failed"].includes(roadmap.generationStatus)) {
        res.end();
        stop();
        return;
      }
    } catch (error) {
      console.error("Roadmap status stream failed:", error);
      if (!closed && !res.writableEnded) {
        res.write(
          `event: connection\ndata: ${JSON.stringify({ message: "Roadmap updates are temporarily unavailable." })}\n\n`,
        );
      }
    }

    if (!closed && Date.now() - lastHeartbeatAt >= 15_000) {
      res.write(`: heartbeat ${Date.now()}\n\n`);
      lastHeartbeatAt = Date.now();
    }
    if (!closed) timer = setTimeout(poll, ROADMAP_STREAM_POLL_MS);
  };

  await poll();
}

export async function deleteRoadmap(req: Request, res: Response) {
  try {
    const deleted = await deleteLearningRoadmap(
      req.userId!,
      String(req.params.id),
    );
    if (deleted === "deleted")
      return res
        .status(200)
        .json({ success: true, message: "Learning roadmap deleted." });
    return deleted === "processing"
      ? res
          .status(409)
          .json({
            message: "Cancel roadmap generation before deleting this roadmap.",
          })
      : res.status(404).json({ message: "Learning roadmap not found." });
  } catch (error) {
    console.error("Could not delete learning roadmap:", error);
    return res
      .status(500)
      .json({ message: "Could not delete this learning roadmap." });
  }
}

export async function cancelRoadmapGeneration(req: Request, res: Response) {
  try {
    const result = await cancelLearningRoadmapGenerationService(
      req.userId!,
      String(req.params.id),
    );
    if (result.kind === "not_found")
      return res.status(404).json({ message: "Learning roadmap not found." });
    if (result.kind === "not_processing")
      return res
        .status(409)
        .json({
          message:
            "This roadmap is no longer being generated. Refresh its status.",
        });
    if (result.kind === "job_unavailable")
      return res
        .status(409)
        .json({
          message:
            "The generation job is not available to cancel. Refresh the roadmap status.",
        });
    if (result.kind === "already_finished")
      return res
        .status(409)
        .json({
          message:
            "Roadmap generation finished before it could be cancelled. Refresh the roadmap list.",
        });
    return res.status(result.kind === "cancelled" ? 200 : 202).json({
      success: true,
      status: result.kind,
      message:
        result.kind === "cancelled"
          ? "Roadmap generation cancelled."
          : "The worker is stopping. This roadmap will disappear once it has stopped.",
    });
  } catch (error) {
    console.error("Could not cancel roadmap generation:", error);
    return res
      .status(503)
      .json({
        message:
          "The roadmap generation could not be stopped. Please refresh and try again.",
      });
  }
}

export async function updateRoadmapItemProgress(req: Request, res: Response) {
  const parsed = progressSchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({
      message: "Invalid roadmap progress update.",
      errors: parsed.error.issues,
    });
  try {
    const roadmap = await updateRoadmapProgress(
      req.userId!,
      String(req.params.id),
      parsed.data.kind,
      parsed.data.itemId,
      parsed.data.status,
    );
    return roadmap
      ? res.status(200).json({ success: true, data: roadmap })
      : res.status(404).json({ message: "Roadmap or roadmap item not found." });
  } catch (error) {
    console.error("Could not update learning roadmap progress:", error);
    return res
      .status(500)
      .json({ message: "Could not update roadmap progress." });
  }
}
