import "dotenv/config";
import { createServer } from "node:http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import morgan from "morgan";

import resumeRouter from "./routes/resume.route";
import authRouter from "./routes/auth.route";
import tailorRouter from "./routes/jobCallback.route";
import interviewRouter from "./routes/interview.route";
import dashboardRouter from "./routes/dashboard.route";
import learningRoadmapRouter from "./routes/learningRoadmap.route";
import historyRouter from "./routes/history.route";
import adaptiveInterviewRouter from "./routes/adaptiveInterview.route";
import projectInterviewRouter from "./routes/projectInterview.route";
import internalWorkflowRouter from "./routes/internalWorkflow.route";
import Client from "./config/prismaClient";
import { connectRedis, redisClient } from "./config/redisClient";
import { destroyAllBranches } from "./webrtc/peerManager";
import { startDataRetentionScheduler } from "./services/dataRetentionScheduler.service";

const app = express();
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1));

app.use(helmet());

const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  }),
);

app.use(express.json());
app.use(morgan("combined"));
app.use(cookieParser());

app.get("/health/live", (_req, res) => res.status(200).json({ status: "ok" }));
app.get("/health/ready", async (_req, res) => {
  try {
    await Client.$queryRaw`SELECT 1`;
    return res.status(200).json({ status: "ready" });
  } catch {
    return res.status(503).json({ status: "not_ready" });
  }
});

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/upload", resumeRouter);
app.use("/api/v1/resume", tailorRouter);
app.use("/api/v1/interview", interviewRouter);
app.use("/api/v1/adaptive-interview", adaptiveInterviewRouter);
app.use("/api/v1/project-interview", projectInterviewRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/learning-roadmaps", learningRoadmapRouter);
app.use("/api/v1/history", historyRouter);
app.use("/api/v1/internal/workflows", internalWorkflowRouter);

const PORT = Number(process.env.PORT) || 3001;
const server = createServer(app);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server is running on port ${PORT}`);
  startDataRetentionScheduler();
});

void connectRedis().catch((error) => {
  console.warn(
    "Redis is unavailable; interview recovery will use the database until Redis reconnects:",
    error instanceof Error ? error.message : error,
  );
});

let shutdownStarted = false;
async function shutdown(signal: string) {
  if (shutdownStarted) return;
  shutdownStarted = true;
  console.info(`Received ${signal}; closing interview peers and HTTP server.`);

  const serverClosed = new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  const forceCloseTimer = setTimeout(() => {
    server.closeAllConnections();
  }, 10_000);
  forceCloseTimer.unref();

  try {
    await destroyAllBranches("server-shutdown");
    await serverClosed;
  } catch (error) {
    console.error("Graceful server shutdown encountered an error:", error);
  } finally {
    clearTimeout(forceCloseTimer);
    await Client.$disconnect().catch((error) => {
      console.error("Could not disconnect Prisma cleanly:", error);
    });
    if (redisClient.isOpen) {
      await redisClient.quit().catch((error) => {
        console.error("Could not disconnect Redis cleanly:", error);
      });
    }
  }
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

export default app;
