import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware";
import tailorResumeResult from "../controllers/tailorResume.controller";
import tailorResumeEventStream from "../controllers/tailorResumeEventStream.controller";
import { getResumeHistoryItem, listResumeHistory } from "../controllers/resumeHistory.controller";
import { wokerMiddlewareSecret } from "../middleware/worker.middleware";
const tailorRouter = Router();

tailorRouter.post(
  "/tailor_resume_callback",
  wokerMiddlewareSecret,
  tailorResumeResult,
);
tailorRouter.get("/history", authMiddleware, listResumeHistory);
tailorRouter.get("/history/:id", authMiddleware, getResumeHistoryItem);
tailorRouter.get("/stream-status/:id", authMiddleware, tailorResumeEventStream);

export default tailorRouter;
