import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware";
import { wokerMiddlewareSecret } from "../middleware/worker.middleware";
import {
  createLearningRoadmap,
  deleteRoadmap,
  getRoadmap,
  listRoadmaps,
  roadmapGenerationCallback,
  streamRoadmap,
  updateRoadmapItemProgress,
} from "../controllers/learningRoadmap.controller";

const learningRoadmapRouter = Router();
learningRoadmapRouter.post("/:id/callback", wokerMiddlewareSecret, roadmapGenerationCallback);
learningRoadmapRouter.use(authMiddleware);
learningRoadmapRouter.get("/", listRoadmaps);
learningRoadmapRouter.get("/:id/events", streamRoadmap);
learningRoadmapRouter.get("/:id", getRoadmap);
learningRoadmapRouter.post("/interview/:id", createLearningRoadmap);
learningRoadmapRouter.patch("/:id/progress", updateRoadmapItemProgress);
learningRoadmapRouter.delete("/:id", deleteRoadmap);

export default learningRoadmapRouter;
