import type { Request, RequestHandler } from "express";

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
