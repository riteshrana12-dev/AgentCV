import { randomUUID } from "node:crypto";
import { z } from "zod";
import { redisClient } from "../config/redisClient";
import type { SelectedGithubProjectContext } from "./projectInterviewContext.service";

const PREPARED_CONTEXT_TTL_SECONDS = 10 * 60;
const KEY_PREFIX = "project-interview:prepared:";

const preparedProjectSchema = z.object({
  owner: z.string().min(1).max(39),
  name: z.string().min(1).max(100),
  description: z.string().max(2_000),
  language: z.string().nullable(),
  url: z.string().url(),
  topics: z.array(z.string().max(100)).max(100),
  default_branch: z.string().max(255),
  stars: z.number().int().nonnegative(),
  readme: z.string().max(12_000),
  recent_commits: z
    .array(
      z.object({
        sha: z.string().max(12),
        message: z.string().max(500),
        author: z.string().max(100),
        committed_at: z.string().max(50),
        url: z.string().url(),
      }),
    )
    .max(50),
});

function cacheKey(userId: string, contextId: string) {
  return `${KEY_PREFIX}${userId}:${contextId}`;
}

export async function storePreparedProjectContext(
  userId: string,
  project: SelectedGithubProjectContext,
) {
  if (!redisClient.isReady) {
    throw new Error("Project context cache is unavailable.");
  }

  const contextId = randomUUID();
  await redisClient.setEx(
    cacheKey(userId, contextId),
    PREPARED_CONTEXT_TTL_SECONDS,
    JSON.stringify(project),
  );
  return contextId;
}

export async function getPreparedProjectContext(
  userId: string,
  contextId: string,
) {
  if (!redisClient.isReady) {
    throw new Error("Project context cache is unavailable.");
  }

  const cached = await redisClient.get(cacheKey(userId, contextId));
  if (!cached) return null;

  try {
    return preparedProjectSchema.parse(JSON.parse(cached));
  } catch {
    await redisClient.del(cacheKey(userId, contextId));
    return null;
  }
}

export async function deletePreparedProjectContext(
  userId: string,
  contextId: string,
) {
  if (redisClient.isReady) {
    await redisClient.del(cacheKey(userId, contextId));
  }
}
