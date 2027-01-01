import { redisClient } from "../config/redisClient";
import {
  getUsableGitHubAccessToken,
  markGitHubTokenRejected,
  refreshGitHubAccessAfterUnauthorized,
  type UsableGitHubConnection,
} from "./githubConnection.service";

const GITHUB_API_VERSION = "2022-11-28";
const REPOSITORY_CACHE_SECONDS = 300;
const MAX_REPOSITORY_PAGES = 10;
const REPOSITORIES_PER_GITHUB_PAGE = 100;
const CACHE_PREFIX = "github:repositories:v2:";

type GitHubRepositoryResponse = {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  language: string | null;
  html_url: string;
  private: boolean;
  updated_at: string;
  stargazers_count: number;
  owner: { id: number; login: string };
};

export type GitHubRepositorySummary = {
  id: number;
  name: string;
  fullName: string;
  ownerId: string;
  owner: string;
  description: string | null;
  language: string | null;
  url: string;
  updatedAt: string;
  stars: number;
  isPrivate: boolean;
};

export class GitHubRepositoryError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "GitHubRepositoryError";
  }
}

function retryAfterSeconds(response: Response) {
  const retryAfter = Number(response.headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0)
    return Math.ceil(retryAfter);
  const resetAt = Number(response.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(resetAt) && resetAt > 0) {
    return Math.max(1, Math.ceil(resetAt - Date.now() / 1000));
  }
  return undefined;
}

function cacheKey(userId: string) {
  return `${CACHE_PREFIX}${userId}`;
}

function toSummary(
  repository: GitHubRepositoryResponse,
): GitHubRepositorySummary {
  return {
    id: repository.id,
    name: repository.name,
    fullName: repository.full_name,
    ownerId: String(repository.owner.id),
    owner: repository.owner.login,
    description: repository.description,
    language: repository.language,
    url: repository.html_url,
    updatedAt: repository.updated_at,
    stars: repository.stargazers_count,
    isPrivate: repository.private,
  };
}

async function fetchAccessibleRepositoryPage(
  connection: UsableGitHubConnection,
  page: number,
  perPage = REPOSITORIES_PER_GITHUB_PAGE,
  canRefreshAfterUnauthorized = true,
) {
  const url = new URL("https://api.github.com/user/repos");
  url.searchParams.set("visibility", "all");
  url.searchParams.set("affiliation", "owner,collaborator,organization_member");
  url.searchParams.set("sort", "updated");
  url.searchParams.set("direction", "desc");
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("page", String(page));

  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${connection.accessToken}`,
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
      "User-Agent": "AgentCV",
    },
    signal: AbortSignal.timeout(10_000),
  });

  if (response.status === 401) {
    if (canRefreshAfterUnauthorized) {
      const refreshed = await refreshGitHubAccessAfterUnauthorized(
        connection.userId,
        connection.accessToken,
      );
      if (refreshed && refreshed.accessToken !== connection.accessToken) {
        return fetchAccessibleRepositoryPage(refreshed, page, perPage, false);
      }
    }
    await markGitHubTokenRejected(connection.userId, connection.accessToken);
    throw new GitHubRepositoryError(
      "GitHub authorization has expired. Reconnect your GitHub account.",
      401,
    );
  }
  const retryAfter = retryAfterSeconds(response);
  if (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get("x-ratelimit-remaining") === "0" || retryAfter))
  ) {
    throw new GitHubRepositoryError(
      "GitHub temporarily limited repository access. Try again shortly.",
      429,
      retryAfter,
    );
  }
  if (response.status === 403) {
    throw new GitHubRepositoryError(
      "GitHub access does not permit listing these repositories. Check the app's repository permissions.",
      403,
    );
  }
  if (!response.ok) {
    throw new GitHubRepositoryError(
      "Could not load repositories from GitHub right now.",
      502,
    );
  }

  const pageRepositories =
    (await response.json()) as GitHubRepositoryResponse[];
  return pageRepositories.map(toSummary);
}

async function fetchAccessibleRepositories(connection: UsableGitHubConnection) {
  const repositories: GitHubRepositorySummary[] = [];
  for (let page = 1; page <= MAX_REPOSITORY_PAGES; page += 1) {
    const pageRepositories = await fetchAccessibleRepositoryPage(
      connection,
      page,
    );
    repositories.push(...pageRepositories);
    if (pageRepositories.length < REPOSITORIES_PER_GITHUB_PAGE) break;
  }
  return repositories;
}

async function getAccessibleRepositories(userId: string) {
  const connection = await getUsableGitHubAccessToken(userId);
  if (!connection) {
    throw new GitHubRepositoryError(
      "Connect a valid GitHub account to view its repositories.",
      403,
    );
  }

  if (redisClient.isReady) {
    try {
      const cached = await redisClient.get(cacheKey(userId));
      if (cached) {
        try {
          return JSON.parse(cached) as GitHubRepositorySummary[];
        } catch {
          await redisClient.del(cacheKey(userId));
        }
      }
    } catch (error) {
      console.warn(
        "GitHub repository cache read failed; loading from GitHub:",
        error,
      );
    }
  }

  const repositories = await fetchAccessibleRepositories(connection);
  if (redisClient.isReady) {
    try {
      await redisClient.setEx(
        cacheKey(userId),
        REPOSITORY_CACHE_SECONDS,
        JSON.stringify(repositories),
      );
    } catch (error) {
      console.warn("GitHub repository cache write failed:", error);
    }
  }
  return repositories;
}

export async function searchGitHubRepositories(
  userId: string,
  input: { search: string; page: number; pageSize: number },
) {
  const allRepositories = await getAccessibleRepositories(userId);
  const query = input.search.trim().toLocaleLowerCase();
  const filtered = query
    ? allRepositories.filter((repository) =>
        [
          repository.fullName,
          repository.description ?? "",
          repository.language ?? "",
        ].some((value) => value.toLocaleLowerCase().includes(query)),
      )
    : allRepositories;
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / input.pageSize));
  const page = Math.min(input.page, totalPages);
  const start = (page - 1) * input.pageSize;

  return {
    repositories: filtered.slice(start, start + input.pageSize),
    page,
    pageSize: input.pageSize,
    total,
    totalPages,
  };
}

/** Read only the newest metadata page for bounded resume/interview enrichment. */
export async function getRecentGitHubRepositoriesForUser(
  userId: string,
  limit = 20,
) {
  const connection = await getUsableGitHubAccessToken(userId);
  if (!connection) {
    throw new GitHubRepositoryError(
      "Connect a valid GitHub account to include project context.",
      403,
    );
  }
  const boundedLimit = Math.max(1, Math.min(limit, 20));
  return fetchAccessibleRepositoryPage(connection, 1, boundedLimit);
}

export async function validateAccessibleGitHubRepository(
  token: UsableGitHubConnection,
  fullName: string,
) {
  const normalizedName = fullName
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\/$/, "");
  for (let page = 1; page <= MAX_REPOSITORY_PAGES; page += 1) {
    const repositories = await fetchAccessibleRepositoryPage(token, page);
    const match = repositories.find(
      (repository) =>
        repository.fullName.toLocaleLowerCase() ===
        normalizedName.toLocaleLowerCase(),
    );
    if (match) return match;
    if (repositories.length < REPOSITORIES_PER_GITHUB_PAGE) break;
  }

  throw new GitHubRepositoryError(
    "Choose a repository available through your connected GitHub account.",
    404,
  );
}

export async function clearGitHubRepositoryCache(userId: string) {
  if (!redisClient.isReady) return;
  try {
    await redisClient.del(cacheKey(userId));
  } catch (error) {
    console.warn("Could not clear GitHub repository cache:", error);
  }
}
