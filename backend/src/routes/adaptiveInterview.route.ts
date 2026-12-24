import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware";
import {
  createAdaptiveSession,
  getAdaptiveEligibility,
  prepareAdaptiveContext,
} from "../controllers/adaptiveInterview.controller";

const adaptiveInterviewRouter = Router();

adaptiveInterviewRouter.get("/eligibility", authMiddleware, getAdaptiveEligibility);
adaptiveInterviewRouter.post("/context", authMiddleware, prepareAdaptiveContext);
adaptiveInterviewRouter.post("/session", authMiddleware, createAdaptiveSession);

export default adaptiveInterviewRouter;
