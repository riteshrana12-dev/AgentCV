import { connectRedis, redisClient } from "../config/redisClient";
import Client from "../config/prismaClient";
import { prepareRelevantGitHubProjects } from "./githubEnrichment.service";
import { getUsableGitHubAccessToken } from "./githubConnection.service";

const CACHE_PREFIX = "interview:prepared-context:";
// Max standard interview duration (30 minutes) plus its 30-minute recovery grace.
const CACHE_TTL_SECONDS = 60 * 60;

export type PreparedGithubProject = {
  name: string;
  description: string;
  language: string;
  stars: number;
  url: string;
  topics: string[];
  readme: string;
  resume_project_match: boolean;
};

export type PreparedStandardInterviewContext = {
  mode: "standard";
  resume_text: string;
  jd_text: string;
  position: string;
  company_name: string;
  difficulty: string;
  interview_type: string;
  focus_areas: string;
  duration_minutes: number;
  githubUsername: string;
  github_projects: PreparedGithubProject[];
};

type PreparationSnapshot = {
  status: "preparing" | "ready" | "unavailable";
  context: PreparedStandardInterviewContext;
  updatedAt: string;
};

function cacheKey(sessionId: string) {
  return `${CACHE_PREFIX}${sessionId}`;
}

function parseSnapshot(value: string | null): PreparationSnapshot | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as PreparationSnapshot;
    if (
      !["preparing", "ready", "unavailable"].includes(parsed.status) ||
      !parsed.context ||
      parsed.context.mode !== "standard" ||
      !Array.isArray(parsed.context.github_projects)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function storeSnapshot(sessionId: string, snapshot: PreparationSnapshot) {
  await redisClient.setEx(
    cacheKey(sessionId),
    CACHE_TTL_SECONDS,
    JSON.stringify(snapshot),
  );
}

async function sourceSessionIsActive(sessionId: string) {
  const session = await Client.interviewSession.findUnique({
    where: { id: sessionId },
    select: { status: true },
  });
  return Boolean(session && !["completed", "abandoned"].includes(session.status));
}

async function prepareAndCacheProjects(
  userId: string,
  sessionId: string,
  context: PreparedStandardInterviewContext,
) {
  try {
    const connection = await getUsableGitHubAccessToken(userId);
    if (
      !connection ||
      connection.githubUsername.toLowerCase() !==
        context.githubUsername.toLowerCase()
    ) {
      throw new Error("The connected GitHub account is unavailable or changed.");
    }
    const projects = await prepareRelevantGitHubProjects(userId, {
      resumeText: context.resume_text,
      jdText: context.jd_text,
      selectedLimit: 3,
      requireResumeProjectMatch: true,
    });
    if (!(await sourceSessionIsActive(sessionId))) {
      await deleteInterviewGithubPreparation(sessionId);
      console.info(
        `Discarded GitHub context for inactive interview | session_id=${sessionId}`,
      );
      return;
    }
    await storeSnapshot(sessionId, {
      status: "ready",
      context: { ...context, github_projects: projects },
      updatedAt: new Date().toISOString(),
    });
    console.info(
      `Interview context prepared and cached | session_id=${sessionId} | github_projects=${projects.length}`,
    );
  } catch (error) {
    console.warn(
      `Interview GitHub context unavailable | session_id=${sessionId} | proceeding_without_github=true | reason=${error instanceof Error ? error.message : "unknown error"}`,
    );
    try {
      if (!(await sourceSessionIsActive(sessionId))) {
        await deleteInterviewGithubPreparation(sessionId);
        return;
      }
      await storeSnapshot(sessionId, {
        status: "unavailable",
        context: { ...context, github_projects: [] },
        updatedAt: new Date().toISOString(),
      });
    } catch (cacheError) {
      console.warn(
        `Could not cache GitHub preparation result | session_id=${sessionId} | reason=${cacheError instanceof Error ? cacheError.message : "unknown error"}`,
      );
    }
  }
}

/** Start enrichment without keeping the HTTP request open for GitHub API latency. */
export async function startInterviewGithubContextPreparation(
  userId: string,
  sessionId: string,
  context: Omit<PreparedStandardInterviewContext, "github_projects">,
) {
  try {
    if (!(await connectRedis())) {
      console.warn(
        `Interview GitHub preparation skipped | session_id=${sessionId} | reason=redis_unavailable`,
      );
      return;
    }

    const preparedContext: PreparedStandardInterviewContext = {
      ...context,
      githubUsername: context.githubUsername.trim(),
      github_projects: [],
    };

    if (!preparedContext.githubUsername) {
      await storeSnapshot(sessionId, {
        status: "ready",
        context: preparedContext,
        updatedAt: new Date().toISOString(),
      });
      console.info(
        `Interview context prepared and cached | session_id=${sessionId} | github_projects=0 | reason=no_username`,
      );
      return;
    }

    await storeSnapshot(sessionId, {
      status: "preparing",
      context: preparedContext,
      updatedAt: new Date().toISOString(),
    });
    console.info(
      `Interview GitHub context preparation started | session_id=${sessionId}`,
    );
    void prepareAndCacheProjects(userId, sessionId, preparedContext);
  } catch (error) {
    console.warn(
      `Could not start interview GitHub preparation | session_id=${sessionId} | reason=${error instanceof Error ? error.message : "unknown error"}`,
    );
  }
}

export async function getInterviewGithubPreparation(sessionId: string) {
  if (!redisClient.isReady) return null;
  return parseSnapshot(await redisClient.get(cacheKey(sessionId)));
}

export async function getPreparedStandardInterviewContext(sessionId: string) {
  const snapshot = await getInterviewGithubPreparation(sessionId);
  return snapshot && snapshot.status !== "preparing" ? snapshot.context : null;
}

export async function deleteInterviewGithubPreparation(sessionId: string) {
  if (!redisClient.isReady) return;
  try {
    await redisClient.del(cacheKey(sessionId));
  } catch (error) {
    console.warn(
      `Could not delete cached GitHub interview context | session_id=${sessionId} | reason=${error instanceof Error ? error.message : "unknown error"}`,
    );
  }
}
