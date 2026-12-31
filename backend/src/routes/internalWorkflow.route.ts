import { Router } from "express";
import {
  prepareResumeGitHubContext,
  validateWorkflowSource,
} from "../controllers/internalWorkflow.controller";
import { wokerMiddlewareSecret } from "../middleware/worker.middleware";

const internalWorkflowRouter = Router();

internalWorkflowRouter.post(
  "/resume-github-context",
  wokerMiddlewareSecret,
  prepareResumeGitHubContext,
);
internalWorkflowRouter.post(
  "/validate-source",
  wokerMiddlewareSecret,
  validateWorkflowSource,
);

export default internalWorkflowRouter;
