import Client from "../config/prismaClient";
import { redisClient } from "../config/redisClient";
import type { Prisma } from "@prisma/client";

const KEY_PREFIX = "interview:recovery:";
export const INTERVIEW_RECONNECT_GRACE_SECONDS = 30 * 60;

export type InterviewRecoveryTurn = {
  idx: number;
  role: "agent" | "user";
  text: string;
};

export type InterviewRecoverySnapshot = {
  sessionId: string;
  status: string;
  startedAt: string;
  durationMinutes: number;
  remainingSeconds: number;
  context: Prisma.JsonObject;
  turns: InterviewRecoveryTurn[];
  contextCached?: boolean;
};

function cacheKey(sessionId: string) {
  return `${KEY_PREFIX}${sessionId}`;
}

export function interviewReconnectTtlSeconds(
  snapshot: Pick<InterviewRecoverySnapshot, "startedAt" | "durationMinutes">,
) {
  const endWithGrace =
    new Date(snapshot.startedAt).getTime() +
    snapshot.durationMinutes * 60_000 +
    INTERVIEW_RECONNECT_GRACE_SECONDS * 1000;
  return Math.max(0, Math.ceil((endWithGrace - Date.now()) / 1000));
}

async function writeSnapshot(snapshot: InterviewRecoverySnapshot) {
  if (!redisClient.isReady) return false;
  const sourceExists = await Client.interviewSession.findUnique({
    where: { id: snapshot.sessionId },
    select: { id: true, status: true },
  });
  if (
    !sourceExists ||
    ["completed", "abandoned"].includes(sourceExists.status)
  ) {
    await redisClient.del(cacheKey(snapshot.sessionId));
    return false;
  }
  const ttlSeconds = interviewReconnectTtlSeconds(snapshot);
  const key = cacheKey(snapshot.sessionId);
  if (ttlSeconds <= 0) {
    await redisClient.del(key);
    return false;
  }

  const turnsByIndex = Object.fromEntries(
    snapshot.turns.map((turn) => [`turn:${turn.idx}`, JSON.stringify(turn)]),
  );
  await redisClient.hSet(key, {
    session: JSON.stringify({
      sessionId: snapshot.sessionId,
      status: snapshot.status,
      startedAt: snapshot.startedAt,
      durationMinutes: snapshot.durationMinutes,
      context: snapshot.context,
    }),
    ...turnsByIndex,
  });
  await redisClient.expire(key, ttlSeconds);
  return true;
}

function snapshotFromCache(
  fields: Record<string, string>,
  authoritativeSession?: { startedAt: Date; duration: number; status: string },
): InterviewRecoverySnapshot | null {
  if (!fields.session) return null;

  try {
    const session = JSON.parse(fields.session) as Omit<
      InterviewRecoverySnapshot,
      "turns" | "remainingSeconds"
    >;
    if (authoritativeSession) {
      session.startedAt = authoritativeSession.startedAt.toISOString();
      session.durationMinutes = authoritativeSession.duration;
      session.status = authoritativeSession.status;
    }
    if (interviewReconnectTtlSeconds(session) <= 0) return null;
    const turns = Object.entries(fields)
      .filter(([field]) => field.startsWith("turn:"))
      .map(([, value]) => JSON.parse(value) as InterviewRecoveryTurn)
      .sort((a, b) => a.idx - b.idx);
    const remainingSeconds = Math.max(
      0,
      Math.ceil(
        (new Date(session.startedAt).getTime() +
          session.durationMinutes * 60_000 -
          Date.now()) /
          1000,
      ),
    );

    return { ...session, turns, remainingSeconds };
  } catch (error) {
    console.warn("Ignoring invalid interview recovery cache entry:", error);
    return null;
  }
}

/** Read the active snapshot from Redis; rebuild it from the database on a cache miss. */
export async function getInterviewRecoverySnapshot(
  sessionId: string,
  contextOverride?: Prisma.JsonObject,
): Promise<InterviewRecoverySnapshot | null> {
  const sourceExists = await Client.interviewSession.findUnique({
    where: { id: sessionId },
    select: { id: true, status: true, startedAt: true, duration: true },
  });
  if (
    !sourceExists ||
    ["completed", "abandoned"].includes(sourceExists.status)
  ) {
    if (redisClient.isReady) await redisClient.del(cacheKey(sessionId));
    return null;
  }

  if (redisClient.isReady) {
    try {
      const cached = snapshotFromCache(
        await redisClient.hGetAll(cacheKey(sessionId)),
        sourceExists,
      );
      if (cached) {
        const refreshedStatus = cached;
        if (!contextOverride) return refreshedStatus;

        const refreshed = {
          ...refreshedStatus,
          context: contextOverride,
        };
        const contextCached = await writeSnapshot(refreshed);
        return { ...refreshed, contextCached };
      }
    } catch (error) {
      console.warn(
        "Could not read interview recovery cache; using database:",
        error,
      );
    }
  }

  const session = await Client.interviewSession.findUnique({
    where: { id: sessionId },
    include: { turns: { orderBy: { idx: "asc" } } },
  });
  if (!session) return null;

  const startedAt = session.startedAt.toISOString();
  const storedContext: Prisma.JsonObject =
    contextOverride ??
    (session.interviewMode === "adaptive" &&
    session.adaptiveContext !== null &&
    typeof session.adaptiveContext === "object" &&
    !Array.isArray(session.adaptiveContext)
      ? (session.adaptiveContext as Prisma.JsonObject)
      : session.interviewMode === "project" &&
          session.projectContext !== null &&
          typeof session.projectContext === "object" &&
          !Array.isArray(session.projectContext)
        ? {
            mode: "project",
            duration_minutes: session.duration,
            difficulty: session.difficulty,
            project: session.projectContext as Prisma.JsonObject,
          }
        : {
            mode: "standard",
            resume_text: session.resumeText ?? "",
            jd_text: session.jd ?? "",
            position: session.position ?? "",
            company_name: session.companyName ?? "",
            difficulty: session.difficulty ?? "mid",
            interview_type: session.interviewType ?? "mixed",
            focus_areas: session.focusAreas ?? "",
            duration_minutes: session.duration,
            githubUsername: session.githubUsername ?? "",
          });
  const snapshot: InterviewRecoverySnapshot = {
    sessionId: session.id,
    status: session.status,
    startedAt,
    durationMinutes: session.duration,
    remainingSeconds: Math.max(
      0,
      Math.ceil(
        (session.startedAt.getTime() + session.duration * 60_000 - Date.now()) /
          1000,
      ),
    ),
    context: storedContext,
    turns: session.turns.map((turn) => ({
      idx: turn.idx,
      role: turn.role,
      text: turn.text,
    })),
  };

  let contextCached = false;
  if (redisClient.isReady) {
    try {
      contextCached = await writeSnapshot(snapshot);
    } catch (error) {
      console.warn("Could not rebuild interview recovery cache:", error);
    }
  }
  return contextOverride ? { ...snapshot, contextCached } : snapshot;
}

/** Cache a finalized turn only after its durable database write succeeds. */
export async function cacheInterviewRecoveryTurn(
  sessionId: string,
  turn: InterviewRecoveryTurn,
) {
  if (!redisClient.isReady) return;

  try {
    const key = cacheKey(sessionId);
    const session = await Client.interviewSession.findUnique({
      where: { id: sessionId },
      select: { status: true, startedAt: true, duration: true },
    });
    if (!session || ["completed", "abandoned"].includes(session.status)) {
      await redisClient.del(key);
      return;
    }
    const recoveryWindow = {
      startedAt: session.startedAt.toISOString(),
      durationMinutes: session.duration,
    };
    const ttlSeconds = interviewReconnectTtlSeconds(recoveryWindow);

    if (ttlSeconds <= 0) {
      await redisClient.del(key);
      return;
    }

    await redisClient.hSet(key, `turn:${turn.idx}`, JSON.stringify(turn));
    await redisClient.expire(key, ttlSeconds);
    const sourceStillExists = await Client.interviewSession.findUnique({
      where: { id: sessionId },
      select: { id: true },
    });
    if (!sourceStillExists) await redisClient.del(key);
  } catch (error) {
    console.warn("Could not update interview recovery cache:", error);
  }
}

export async function deleteInterviewRecoverySnapshot(sessionId: string) {
  if (!redisClient.isReady) return;
  try {
    await redisClient.del(cacheKey(sessionId));
  } catch (error) {
    console.warn("Could not delete completed interview recovery cache:", error);
  }
}
