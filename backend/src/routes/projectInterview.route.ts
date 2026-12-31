import { Router } from "express";
import {
  listProjectInterviewRepositories,
  prepareProjectInterviewContext,
  startProjectInterview,
} from "../controllers/projectInterview.controller";
import { authMiddleware } from "../middleware/auth.middleware";
import {
  aiWorkflowRateLimit,
  githubRequestRateLimit,
} from "../middleware/rateLimit.middleware";

const projectInterviewRouter = Router();

projectInterviewRouter.get(
  "/repositories",
  authMiddleware,
  listProjectInterviewRepositories,
);
projectInterviewRouter.post(
  "/context",
  authMiddleware,
  aiWorkflowRateLimit,
  githubRequestRateLimit,
  prepareProjectInterviewContext,
);
projectInterviewRouter.post(
  "/start",
  authMiddleware,
  aiWorkflowRateLimit,
  startProjectInterview,
);

export default projectInterviewRouter;
