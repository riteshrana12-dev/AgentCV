import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware";
import {
  dashboardActivity,
  dashboardAnalytics,
  dashboardOverview,
} from "../controllers/dashboard.controller";

const dashboardRouter = Router();

dashboardRouter.use(authMiddleware);
dashboardRouter.get("/overview", dashboardOverview);
dashboardRouter.get("/activity", dashboardActivity);
dashboardRouter.get("/analytics", dashboardAnalytics);

export default dashboardRouter;
