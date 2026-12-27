import { Router } from "express";
import { validateWorkflowSource } from "../controllers/internalWorkflow.controller";
import { wokerMiddlewareSecret } from "../middleware/worker.middleware";

const internalWorkflowRouter = Router();

internalWorkflowRouter.post(
  "/validate-source",
  wokerMiddlewareSecret,
  validateWorkflowSource,
);

export default internalWorkflowRouter;
