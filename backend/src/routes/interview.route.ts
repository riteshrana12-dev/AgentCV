import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware";
import multer from "../middleware/multer.middleware";
import { mockInterview } from "../controllers/mockInterview.controller";
import {
  closeWebRTCPeer,
  getWebRTCIceConfig,
  getWebRTCSignal,
  postWebRTCSignal,
} from "../controllers/interviewWebRTC.controller";
import {
  deleteInterviewHistoryItem,
  getInterviewHistoryItem,
  listInterviewHistory,
} from "../controllers/interviewHistory.controller";

const interviewRouter = Router();

interviewRouter.post(
  "/mock-interview",
  authMiddleware,
  multer.single("resume"),
  mockInterview,
);

interviewRouter.post("/webrtc/signal", authMiddleware, postWebRTCSignal);
interviewRouter.get("/webrtc/ice-config", authMiddleware, getWebRTCIceConfig);
interviewRouter.get("/webrtc/signal", authMiddleware, getWebRTCSignal);
interviewRouter.post("/webrtc/close", authMiddleware, closeWebRTCPeer);
interviewRouter.get("/history", authMiddleware, listInterviewHistory);
interviewRouter.get("/history/:id", authMiddleware, getInterviewHistoryItem);
interviewRouter.delete("/history/:id", authMiddleware, deleteInterviewHistoryItem);

export default interviewRouter;
