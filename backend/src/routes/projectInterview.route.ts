import { Router } from "express";
import {
  prepareProjectInterviewContext,
  startProjectInterview,
} from "../controllers/projectInterview.controller";
import { authMiddleware } from "../middleware/auth.middleware";
import { aiWorkflowRateLimit } from "../middleware/rateLimit.middleware";

const projectInterviewRouter = Router();

projectInterviewRouter.post(
  "/context",
  authMiddleware,
  aiWorkflowRateLimit,
  prepareProjectInterviewContext,
);
projectInterviewRouter.post(
  "/start",
  authMiddleware,
  aiWorkflowRateLimit,
  startProjectInterview,
);

export default projectInterviewRouter;
