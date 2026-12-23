import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware";
import { prepareAdaptiveContext } from "../controllers/adaptiveInterview.controller";

const adaptiveInterviewRouter = Router();

adaptiveInterviewRouter.post("/context", authMiddleware, prepareAdaptiveContext);

export default adaptiveInterviewRouter;
