import Router from "express";
import { uploadResume } from "../controllers/resume.controller";
import multer from "../middleware/multer.middleware";
import { authMiddleware } from "../middleware/auth.middleware";
import {
  aiWorkflowRateLimit,
  resumeUploadConcurrencyLimit,
} from "../middleware/rateLimit.middleware";

const resumeRouter = Router();

resumeRouter.post(
  "/resume",
  authMiddleware,
  aiWorkflowRateLimit,
  resumeUploadConcurrencyLimit,
  multer.single("resume"),
  uploadResume,
);

export default resumeRouter;
