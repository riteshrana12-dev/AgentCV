import { connectRedis, redisClient } from "../config/redisClient";

const DEFAULT_CONTEXT_PREPARATIONS_PER_HOUR = 10;
const CONTEXT_PREPARATION_WINDOW_SECONDS = 60 * 60;

export class GitHubContextLimitError extends Error {
  constructor(
    message: string,
    readonly statusCode: 429 | 503,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "GitHubContextLimitError";
  }
}

function configuredLimit() {
  const configured = Number(
    process.env.MAX_GITHUB_CONTEXT_PREPARATIONS_PER_USER_PER_HOUR,
  );
  if (!Number.isFinite(configured) || configured < 1) {
    return DEFAULT_CONTEXT_PREPARATIONS_PER_HOUR;
  }
  return Math.min(Math.floor(configured), 100);
}

/** Bound costly context preparations independently from AI interview starts. */
export async function consumeGitHubContextPreparation(userId: string) {
  if (!(await connectRedis())) {
    throw new GitHubContextLimitError(
      "GitHub request limits are temporarily unavailable. Try again shortly.",
      503,
    );
  }

  const now = new Date();
  const hour = now.toISOString().slice(0, 13);
  const key = `quota:github-context:${hour}:${userId}`;
  const secondsUntilNextHour = Math.max(
    1,
    Math.ceil(
      (Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        now.getUTCHours() + 1,
      ) - now.getTime()) / 1000,
    ),
  );

  try {
    const count = await redisClient.incr(key);
    await redisClient.expire(key, secondsUntilNextHour);
    const limit = configuredLimit();
    if (count > limit) {
      await redisClient.decr(key);
      throw new GitHubContextLimitError(
        "Too many GitHub project preparations this hour. Try again shortly.",
        429,
        secondsUntilNextHour,
      );
    }
  } catch (error) {
    if (error instanceof GitHubContextLimitError) throw error;
    throw new GitHubContextLimitError(
      "GitHub request limits are temporarily unavailable. Try again shortly.",
      503,
    );
  }
}

