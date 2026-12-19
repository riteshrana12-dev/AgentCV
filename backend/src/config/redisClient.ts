import { createClient } from "redis";

const configuredUrl = process.env.REDIS_URL?.trim();
const usableUrl =
  configuredUrl && /^rediss?:\/\//i.test(configuredUrl)
    ? configuredUrl
    : undefined;

export const redisClient = createClient({
  url: usableUrl,
});

redisClient.on("error", (error) => {
  console.error("Redis connection error:", error.message);
});

let connectPromise: Promise<void> | null = null;

/** Connect once during backend startup. Cache operations may fall back to the database. */
export async function connectRedis(): Promise<boolean> {
  if (redisClient.isReady) return true;

  if (!configuredUrl) {
    console.warn(
      "REDIS_URL is not configured; interview recovery cache is disabled.",
    );
    return false;
  }
  if (!usableUrl) {
    console.warn(
      "REDIS_URL must use redis:// or rediss://; interview recovery cache is disabled.",
    );
    return false;
  }

  if (!connectPromise) {
    connectPromise = (async () => {
      await redisClient.connect();
    })().finally(() => {
      connectPromise = null;
    });
  }

  await connectPromise;
  return redisClient.isReady;
}
