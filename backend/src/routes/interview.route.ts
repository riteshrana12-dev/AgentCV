import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware";
import multer from "../middleware/multer.middleware";
import { mockInterview } from "../controllers/mockInterview.controller";
import { getInterviewGithubContextStatus } from "../controllers/interviewGithubContext.controller";
import {
  createInterviewWithPreviousContext,
  getInterviewReuseContext,
} from "../controllers/interviewContext.controller";
import {
  closeWebRTCPeer,
  getInterviewReconnectState,
  getWebRTCIceConfig,
  getWebRTCSignal,
  postWebRTCSignal,
} from "../controllers/interviewWebRTC.controller";
import {
  deleteInterviewHistoryItem,
  deleteInterviewEvaluation,
  cancelInterviewEvaluation,
  getInterviewHistoryItem,
  interviewEvaluationEventStream,
  listInterviewHistory,
  receiveInterviewEvaluationCallback,
  requestInterviewEvaluation,
} from "../controllers/interviewHistory.controller";
import { wokerMiddlewareSecret } from "../middleware/worker.middleware";
import { downloadInterviewEvaluationPdf } from "../controllers/reportPdf.controller";
import {
  aiWorkflowRateLimit,
  resumeUploadConcurrencyLimit,
} from "../middleware/rateLimit.middleware";

const interviewRouter = Router();

interviewRouter.post(
  "/mock-interview",
  authMiddleware,
  aiWorkflowRateLimit,
  resumeUploadConcurrencyLimit,
  multer.single("resume"),
  mockInterview,
);
interviewRouter.post(
  "/mock-interview/reuse-context",
  authMiddleware,
  aiWorkflowRateLimit,
  createInterviewWithPreviousContext,
);
interviewRouter.get(
  "/:id/github-context-status",
  authMiddleware,
  getInterviewGithubContextStatus,
);

interviewRouter.post("/webrtc/signal", authMiddleware, postWebRTCSignal);
interviewRouter.get("/webrtc/ice-config", authMiddleware, getWebRTCIceConfig);
interviewRouter.get("/webrtc/signal", authMiddleware, getWebRTCSignal);
interviewRouter.post("/webrtc/close", authMiddleware, closeWebRTCPeer);
interviewRouter.get(
  "/:id/reconnect",
  authMiddleware,
  getInterviewReconnectState,
);
interviewRouter.get("/history", authMiddleware, listInterviewHistory);
interviewRouter.get(
  "/history/:id/reuse-context",
  authMiddleware,
  getInterviewReuseContext,
);
interviewRouter.get("/history/:id", authMiddleware, getInterviewHistoryItem);
interviewRouter.get(
  "/history/:id/evaluation.pdf",
  authMiddleware,
  downloadInterviewEvaluationPdf,
);
interviewRouter.get(
  "/history/:id/evaluation-stream",
  authMiddleware,
  interviewEvaluationEventStream,
);
interviewRouter.delete(
  "/history/:id",
  authMiddleware,
  deleteInterviewHistoryItem,
);
interviewRouter.delete(
  "/history/:id/evaluation",
  authMiddleware,
  deleteInterviewEvaluation,
);
interviewRouter.post(
  "/history/:id/evaluate",
  authMiddleware,
  aiWorkflowRateLimit,
  requestInterviewEvaluation,
);
interviewRouter.post(
  "/history/:id/evaluation-cancel",
  authMiddleware,
  cancelInterviewEvaluation,
);
interviewRouter.post(
  "/history/:id/evaluation-callback",
  wokerMiddlewareSecret,
  receiveInterviewEvaluationCallback,
);

export default interviewRouter;
