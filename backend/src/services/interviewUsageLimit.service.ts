import { connectRedis, redisClient } from "../config/redisClient";

const DEFAULT_DAILY_INTERVIEW_LIMIT = 5;
const MAX_DAILY_INTERVIEW_LIMIT = 100;

export class InterviewQuotaError extends Error {
  constructor(
    message: string,
    readonly statusCode: 429 | 503,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "InterviewQuotaError";
  }
}

export function interviewQuotaFailure(error: unknown) {
  if (!(error instanceof InterviewQuotaError)) return null;
  return {
    statusCode: error.statusCode,
    message: error.message,
    retryAfterSeconds: error.retryAfterSeconds,
  };
}

function configuredLimit() {
  const configured = Number(process.env.MAX_AI_INTERVIEWS_PER_USER_PER_DAY);
  if (!Number.isFinite(configured) || configured < 1) {
    return DEFAULT_DAILY_INTERVIEW_LIMIT;
  }
  return Math.min(Math.floor(configured), MAX_DAILY_INTERVIEW_LIMIT);
}

function secondsUntilUtcMidnight(now: Date) {
  const tomorrow = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
  );
  return Math.max(1, Math.ceil((tomorrow - now.getTime()) / 1000));
}

/** Count a newly created voice interview separately from GitHub API usage. */
export async function consumeDailyAiInterviewQuota(userId: string) {
  if (!(await connectRedis())) {
    throw new InterviewQuotaError(
      "Interview usage limits are temporarily unavailable. Try again shortly.",
      503,
    );
  }

  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const key = `quota:ai-interview:${day}:${userId}`;
  const retryAfterSeconds = secondsUntilUtcMidnight(now);

  try {
    const count = await redisClient.incr(key);
    await redisClient.expire(key, retryAfterSeconds);
    const limit = configuredLimit();
    if (count > limit) {
      await redisClient.decr(key);
      throw new InterviewQuotaError(
        `You have reached today's interview limit (${limit}). Try again after the daily reset.`,
        429,
        retryAfterSeconds,
      );
    }
  } catch (error) {
    if (error instanceof InterviewQuotaError) throw error;
    throw new InterviewQuotaError(
      "Interview usage limits are temporarily unavailable. Try again shortly.",
      503,
    );
  }
}

