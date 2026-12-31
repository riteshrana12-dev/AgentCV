import { redisClient } from "../config/redisClient";
import {
  markGitHubTokenRejected,
  refreshGitHubAccessAfterUnauthorized,
  type UsableGitHubConnection,
} from "./githubConnection.service";

const GITHUB_API = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";
const PROJECT_CONTEXT_CACHE_PREFIX = "github:project-context:v1:";
const PROJECT_CONTEXT_CACHE_SECONDS = 6 * 60 * 60;
const MAX_README_CHARS = 12_000;
const MAX_COMMITS = 400;
const GITHUB_COMMITS_PER_PAGE = 100;
const MAX_COMMIT_MESSAGE_CHARS = 400;
const GITHUB_REQUEST_TIMEOUT_MS = 10_000;

export type SelectedGithubProjectContext = {
  repository_id: number;
  commit_sha: string;
  owner: string;
  name: string;
  description: string;
  language: string | null;
  url: string;
  topics: string[];
  default_branch: string;
  stars: number;
  readme: string;
  recent_commits: {
    sha: string;
    message: string;
    author: string;
    committed_at: string;
    url: string;
  }[];
};

export type SelectedGitHubRepository = {
  id: number;
  owner: string;
  name: string;
};

type GitHubCommitResponse = {
  sha?: string;
  html_url?: string;
  author?: { login?: string } | null;
  commit?: {
    author?: { name?: string; date?: string } | null;
    message?: string;
  } | null;
};

type GitHubRepositoryResponse = {
  id?: number;
  name?: string;
  description?: string | null;
  language?: string | null;
  html_url?: string;
  topics?: string[];
  default_branch?: string;
  stargazers_count?: number;
};

type GitHubReadmeResponse = {
  content?: string;
  encoding?: string;
};

type PrepareProjectContextInput = SelectedGitHubRepository;

export class ProjectInterviewContextError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ProjectInterviewContextError";
  }
}

function retryAfterSeconds(response: Response) {
  const retryAfter = Number(response.headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.ceil(retryAfter);
  const resetAt = Number(response.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(resetAt) && resetAt > 0) {
    return Math.max(1, Math.ceil(resetAt - Date.now() / 1000));
  }
  return undefined;
}

function githubHeaders(accessToken: string) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${accessToken}`,
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
    "User-Agent": "AgentCV",
  };
}

function contextCacheKey(userId: string, repositoryId: number, commitSha: string) {
  // User scoping keeps private repository context isolated and makes disconnect cleanup exact.
  return `${PROJECT_CONTEXT_CACHE_PREFIX}${userId}:${repositoryId}:${commitSha || "empty"}`;
}

function contextCacheIndexKey(userId: string) {
  return `${PROJECT_CONTEXT_CACHE_PREFIX}${userId}:index`;
}

function asProjectContext(value: unknown): SelectedGithubProjectContext | null {
  if (!value || typeof value !== "object") return null;
  const project = value as Partial<SelectedGithubProjectContext>;
  if (
    typeof project.repository_id !== "number" ||
    typeof project.commit_sha !== "string" ||
    typeof project.owner !== "string" ||
    typeof project.name !== "string" ||
    typeof project.description !== "string" ||
    !(typeof project.language === "string" || project.language === null) ||
    typeof project.url !== "string" ||
    !Array.isArray(project.topics) ||
    !project.topics.every((topic) => typeof topic === "string") ||
    typeof project.default_branch !== "string" ||
    typeof project.stars !== "number" ||
    typeof project.readme !== "string" ||
    !Array.isArray(project.recent_commits) ||
    !project.recent_commits.every(
      (commit) =>
        typeof commit === "object" &&
        commit !== null &&
        typeof commit.sha === "string" &&
        typeof commit.message === "string" &&
        typeof commit.author === "string" &&
        typeof commit.committed_at === "string" &&
        typeof commit.url === "string",
    )
  ) {
    return null;
  }
  return project as SelectedGithubProjectContext;
}

async function cachedProjectContext(userId: string, repositoryId: number, commitSha: string) {
  if (!redisClient.isReady) return null;
  const key = contextCacheKey(userId, repositoryId, commitSha);
  try {
    const cached = await redisClient.get(key);
    if (!cached) return null;
    const parsed = asProjectContext(JSON.parse(cached));
    if (!parsed) await redisClient.del(key);
    return parsed;
  } catch (error) {
    console.warn("GitHub project context cache read failed:", error);
    return null;
  }
}

async function cacheProjectContext(userId: string, project: SelectedGithubProjectContext) {
  if (!redisClient.isReady) return;
  const key = contextCacheKey(userId, project.repository_id, project.commit_sha);
  try {
    await redisClient.setEx(
      key,
      PROJECT_CONTEXT_CACHE_SECONDS,
      JSON.stringify(project),
    );
    await redisClient.sAdd(contextCacheIndexKey(userId), key);
    await redisClient.expire(contextCacheIndexKey(userId), PROJECT_CONTEXT_CACHE_SECONDS);
  } catch (error) {
    await redisClient.del(key).catch(() => undefined);
    console.warn("GitHub project context cache write failed:", error);
  }
}

async function githubGet<T>(
  url: URL,
  connection: UsableGitHubConnection,
  canRefreshAfterUnauthorized = true,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: githubHeaders(connection.accessToken),
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new ProjectInterviewContextError(
      "GitHub could not be reached right now. Try again shortly.",
      502,
    );
  }

  if (response.status === 401) {
    if (canRefreshAfterUnauthorized) {
      const refreshed = await refreshGitHubAccessAfterUnauthorized(
        connection.userId,
        connection.accessToken,
      );
      if (refreshed && refreshed.accessToken !== connection.accessToken) {
        return githubGet<T>(url, refreshed, false);
      }
    }
    await markGitHubTokenRejected(connection.userId, connection.accessToken);
    throw new ProjectInterviewContextError(
      "GitHub authorization needs attention. Reconnect your GitHub account.",
      401,
    );
  }
  const retryAfter = retryAfterSeconds(response);
  if (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get("x-ratelimit-remaining") === "0" || retryAfter))
  ) {
    throw new ProjectInterviewContextError(
      "GitHub temporarily limited repository access. Try again shortly.",
      429,
      retryAfter,
    );
  }
  if (response.status === 403) {
    throw new ProjectInterviewContextError(
      "The connected GitHub account does not have permission to read this repository.",
      403,
    );
  }
  if (response.status === 404) {
    throw new ProjectInterviewContextError(
      "This repository is no longer available through your connected GitHub account.",
      404,
    );
  }
  if (!response.ok) {
    throw new ProjectInterviewContextError(
      "GitHub project preparation is temporarily unavailable.",
      502,
    );
  }
  return (await response.json()) as T;
}

function repositoryPath(repository: SelectedGitHubRepository, suffix = "") {
  return `${GITHUB_API}/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}${suffix}`;
}

async function fetchLatestCommit(
  repository: SelectedGitHubRepository,
  connection: UsableGitHubConnection,
) {
  const url = new URL(repositoryPath(repository, "/commits"));
  url.searchParams.set("per_page", "1");
  const commits = await githubGet<GitHubCommitResponse[]>(url, connection);
  return commits[0]?.sha ?? "";
}

async function fetchRecentCommits(
  repository: SelectedGitHubRepository,
  connection: UsableGitHubConnection,
  commitSha: string,
) {
  const commits: GitHubCommitResponse[] = [];
  const pageCount = Math.ceil(MAX_COMMITS / GITHUB_COMMITS_PER_PAGE);
  for (let page = 1; page <= pageCount; page += 1) {
    const url = new URL(repositoryPath(repository, "/commits"));
    url.searchParams.set("per_page", String(GITHUB_COMMITS_PER_PAGE));
    url.searchParams.set("page", String(page));
    if (commitSha) url.searchParams.set("sha", commitSha);
    const pageCommits = await githubGet<GitHubCommitResponse[]>(url, connection);
    commits.push(...pageCommits);
    if (pageCommits.length < GITHUB_COMMITS_PER_PAGE) break;
  }

  return commits.slice(0, MAX_COMMITS).map((item) => {
    const commit = item.commit ?? {};
    const author = commit.author ?? {};
    const firstMessageLine = (commit.message ?? "").split(/\r?\n/, 1)[0] ?? "";
    return {
      sha: (item.sha ?? "").slice(0, 12),
      message: firstMessageLine.slice(0, MAX_COMMIT_MESSAGE_CHARS),
      author: item.author?.login ?? author.name ?? "",
      committed_at: author.date ?? "",
      url: item.html_url ?? "",
    };
  });
}

async function fetchReadme(
  repository: SelectedGitHubRepository,
  connection: UsableGitHubConnection,
  commitSha: string,
) {
  const url = new URL(repositoryPath(repository, "/readme"));
  if (commitSha) url.searchParams.set("ref", commitSha);

  try {
    const payload = await githubGet<GitHubReadmeResponse>(url, connection);
    if (payload.encoding !== "base64" || !payload.content) return "";
    return Buffer.from(payload.content.replace(/\s/g, ""), "base64")
      .toString("utf8")
      .slice(0, MAX_README_CHARS);
  } catch (error) {
    if (error instanceof ProjectInterviewContextError && error.statusCode === 404) {
      return "";
    }
    throw error;
  }
}

export async function prepareSelectedGithubProject(
  userId: string,
  connection: UsableGitHubConnection,
  input: PrepareProjectContextInput,
): Promise<SelectedGithubProjectContext> {
  const repository = { id: input.id, owner: input.owner, name: input.name };
  const metadata = await githubGet<GitHubRepositoryResponse>(
    new URL(repositoryPath(repository)),
    connection,
  );
  if (metadata.id !== input.id) {
    throw new ProjectInterviewContextError(
      "The repository changed during preparation. Select it again and retry.",
      409,
    );
  }

  const latestCommitSha = await fetchLatestCommit(repository, connection);
  // The latest SHA decides whether README and commit details need to be fetched again.
  const cached = await cachedProjectContext(userId, input.id, latestCommitSha);
  if (cached) {
    console.info(
      `GitHub project context cache hit | repository_id=${input.id} | commit_ref=${latestCommitSha.slice(0, 12) || "empty"}`,
    );
    return cached;
  }

  const [readme, recentCommits] = await Promise.all([
    fetchReadme(repository, connection, latestCommitSha),
    fetchRecentCommits(repository, connection, latestCommitSha),
  ]);
  const project: SelectedGithubProjectContext = {
    repository_id: input.id,
    commit_sha: latestCommitSha,
    owner: input.owner,
    name: metadata.name ?? input.name,
    description: metadata.description ?? "",
    language: metadata.language ?? null,
    url: metadata.html_url ?? `https://github.com/${input.owner}/${input.name}`,
    topics: Array.isArray(metadata.topics) ? metadata.topics.slice(0, 30) : [],
    default_branch: metadata.default_branch ?? "",
    stars: Math.max(0, Number(metadata.stargazers_count ?? 0)),
    readme,
    recent_commits: recentCommits,
  };
  await cacheProjectContext(userId, project);
  return project;
}

export async function clearUserProjectContextCache(userId: string) {
  if (!redisClient.isReady) return;
  const indexKey = contextCacheIndexKey(userId);
  try {
    const cachedKeys = await redisClient.sMembers(indexKey);
    await redisClient.del([indexKey, ...cachedKeys]);
  } catch (error) {
    console.warn("Could not clear GitHub project context cache:", error);
  }
}
