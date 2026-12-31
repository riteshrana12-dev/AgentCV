import { randomUUID } from "node:crypto";
import { z } from "zod";
import { redisClient } from "../config/redisClient";
import type { SelectedGithubProjectContext } from "./projectInterviewContext.service";

const PREPARED_CONTEXT_TTL_SECONDS = 10 * 60;
const KEY_PREFIX = "project-interview:prepared:";
const INDEX_PREFIX = "project-interview:prepared:index:";

const preparedProjectSchema = z.object({
  repository_id: z.number().int().positive(),
  commit_sha: z.string().max(40),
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
    .max(400),
});

const preparedContextEnvelopeSchema = z.object({
  githubUserId: z.string().min(1),
  project: preparedProjectSchema,
});

function cacheKey(userId: string, contextId: string) {
  return `${KEY_PREFIX}${userId}:${contextId}`;
}

function indexKey(userId: string) {
  return `${INDEX_PREFIX}${userId}`;
}

export async function storePreparedProjectContext(
  userId: string,
  githubUserId: string,
  project: SelectedGithubProjectContext,
) {
  if (!redisClient.isReady) {
    throw new Error("Project context cache is unavailable.");
  }

  const contextId = randomUUID();
  const key = cacheKey(userId, contextId);
  try {
    await redisClient.setEx(
      key,
      PREPARED_CONTEXT_TTL_SECONDS,
      JSON.stringify({ githubUserId, project }),
    );
    await redisClient.sAdd(indexKey(userId), key);
    await redisClient.expire(indexKey(userId), PREPARED_CONTEXT_TTL_SECONDS);
  } catch (error) {
    await redisClient.del(key).catch(() => undefined);
    throw error;
  }
  return contextId;
}

export async function getPreparedProjectContext(
  userId: string,
  contextId: string,
  githubUserId: string,
) {
  if (!redisClient.isReady) {
    throw new Error("Project context cache is unavailable.");
  }

  const cached = await redisClient.get(cacheKey(userId, contextId));
  if (!cached) return null;

  try {
    const envelope = preparedContextEnvelopeSchema.parse(JSON.parse(cached));
    if (envelope.githubUserId !== githubUserId) {
      await deletePreparedProjectContext(userId, contextId);
      return null;
    }
    return envelope.project;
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
    await Promise.all([
      redisClient.del(cacheKey(userId, contextId)),
      redisClient.sRem(indexKey(userId), cacheKey(userId, contextId)),
    ]);
  }
}

export async function clearUserPreparedProjectContexts(userId: string) {
  if (!redisClient.isReady) return;
  const setKey = indexKey(userId);
  try {
    const contextKeys = await redisClient.sMembers(setKey);
    await redisClient.del([setKey, ...contextKeys]);
  } catch (error) {
    console.warn("Could not clear prepared GitHub project contexts:", error);
  }
}
