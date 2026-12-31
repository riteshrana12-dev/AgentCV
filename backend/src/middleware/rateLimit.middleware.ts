import type { Request, RequestHandler } from "express";
import { connectRedis, redisClient } from "../config/redisClient";

type RateLimitEntry = { count: number; resetAt: number };
type RateLimitOptions = {
  limit: number;
  windowMs: number;
  message: string;
  key?: (req: Request) => string;
};

const buckets = new Map<string, RateLimitEntry>();
const MAX_BUCKETS = 20_000;

const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 60_000);
cleanup.unref();

export function createRateLimit(options: RateLimitOptions): RequestHandler {
  return (req, res, next) => {
    const now = Date.now();
    const clientKey =
      options.key?.(req) || req.ip || req.socket.remoteAddress || "unknown";
    const key = `${req.baseUrl}${req.path}:${clientKey}`;
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= MAX_BUCKETS) {
        for (const [existingKey, existingBucket] of buckets) {
          if (existingBucket.resetAt <= now) buckets.delete(existingKey);
        }
        if (buckets.size >= MAX_BUCKETS) {
          return res
            .status(503)
            .json({
              message: "Service is temporarily busy. Try again shortly.",
            });
        }
      }
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > options.limit) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((bucket.resetAt - now) / 1000),
      );
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({ message: options.message });
    }

    return next();
  };
}

export const authRateLimit = createRateLimit({
  limit: 15,
  windowMs: 15 * 60 * 1000,
  message: "Too many authentication attempts. Wait a little and try again.",
});

export const aiWorkflowRateLimit = createRateLimit({
  limit: 8,
  windowMs: 60 * 60 * 1000,
  message: "You have started several AI workflows recently. Try again later.",
  key: (req) =>
    String(req.userId || req.ip || req.socket.remoteAddress || "unknown"),
});

const DEFAULT_GITHUB_REQUESTS_PER_USER_PER_HOUR = 30;

function githubRequestLimit() {
  const configured = Number(process.env.MAX_GITHUB_REQUESTS_PER_USER_PER_HOUR);
  if (!Number.isFinite(configured) || configured < 1) {
    return DEFAULT_GITHUB_REQUESTS_PER_USER_PER_HOUR;
  }
  return Math.min(Math.floor(configured), 300);
}

/** Redis-backed bound shared by all Node replicas for GitHub-facing routes. */
export const githubRequestRateLimit: RequestHandler = async (req, res, next) => {
  const userId = req.userId;
  if (!userId) {
    return res.status(401).json({ message: "Authentication is required." });
  }

  const now = Date.now();
  const hour = Math.floor(now / 3_600_000);
  const secondsUntilNextHour = Math.max(
    1,
    Math.ceil(((hour + 1) * 3_600_000 - now) / 1000),
  );
  const key = `ratelimit:github-route:${hour}:${userId}`;

  try {
    if (!(await connectRedis())) {
      return res.status(503).json({
        message: "GitHub request limits are temporarily unavailable.",
      });
    }
    const count = await redisClient.incr(key);
    await redisClient.expire(key, secondsUntilNextHour);
    if (count > githubRequestLimit()) {
      await redisClient.decr(key);
      res.setHeader("Retry-After", String(secondsUntilNextHour));
      return res.status(429).json({
        message: "Too many GitHub requests. Try again after the hourly reset.",
      });
    }
    return next();
  } catch (error) {
    console.error("Could not apply the GitHub request limit:", error);
    return res.status(503).json({
      message: "GitHub request limits are temporarily unavailable.",
    });
  }
};

let activeResumeUploads = 0;
const MAX_CONCURRENT_RESUME_UPLOADS = 4;

export const resumeUploadConcurrencyLimit: RequestHandler = (
  req,
  res,
  next,
) => {
  if (activeResumeUploads >= MAX_CONCURRENT_RESUME_UPLOADS) {
    res.setHeader("Retry-After", "5");
    return res.status(503).json({
      message: "Resume processing is busy right now. Please try again shortly.",
    });
  }

  activeResumeUploads += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeResumeUploads = Math.max(0, activeResumeUploads - 1);
  };
  res.once("finish", release);
  res.once("close", release);
  return next();
};
