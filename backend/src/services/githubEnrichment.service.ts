import {
  getRecentGitHubRepositoriesForUser,
  GitHubRepositoryError,
  type GitHubRepositorySummary,
} from "./githubRepository.service";
import {
  prepareSelectedGithubProject,
  type SelectedGithubProjectContext,
} from "./projectInterviewContext.service";
import { getUsableGitHubAccessToken } from "./githubConnection.service";
import { consumeGitHubContextPreparation } from "./githubContextUsageLimit.service";

const STOP_WORDS = new Set([
  "about", "after", "again", "also", "application", "applications", "build",
  "built", "candidate", "common", "create", "develop", "developed",
  "development", "experience", "for", "from", "have", "into", "make",
  "platform", "project", "projects", "role", "service", "services", "should",
  "software", "system", "systems", "that", "their", "this", "using", "with",
  "work", "your",
]);

export type GithubEnrichmentProject = {
  name: string;
  description: string;
  language: string;
  stars: number;
  url: string;
  topics: string[];
  readme: string;
  resume_project_match: boolean;
};

function tokens(value: string) {
  return new Set(
    (value.toLowerCase().match(/[a-z0-9+#.]+/g) ?? []).filter(
      (token) => (token.length > 1 || token === "c" || token === "r") && !STOP_WORDS.has(token),
    ),
  );
}

function projectNameMentioned(resumeText: string, projectName: string) {
  const resume = resumeText.toLowerCase().match(/[a-z0-9+#.]+/g) ?? [];
  const name = projectName.toLowerCase().match(/[a-z0-9+#.]+/g) ?? [];
  if (!name.length) return false;
  return resume.some((_, index) =>
    name.every((token, offset) => resume[index + offset] === token),
  );
}

function rankRepository(
  repository: GitHubRepositorySummary,
  resumeText: string,
  jdText: string,
) {
  const nameMatch = projectNameMentioned(resumeText, repository.name);
  const metadataTokens = tokens(
    `${repository.name} ${repository.description ?? ""} ${repository.language ?? ""}`,
  );
  const jdTokens = tokens(jdText);
  const resumeTokens = tokens(resumeText);
  const jdMatches = [...jdTokens].filter((token) => metadataTokens.has(token)).length;
  const resumeMatches = [...resumeTokens].filter((token) => metadataTokens.has(token)).length;
  const jdCoverage = jdMatches / Math.max(1, jdTokens.size);
  const resumeCoverage = resumeMatches / Math.max(1, resumeTokens.size);

  return {
    nameMatch,
    jdMatches,
    score: 4 * Number(nameMatch) + 2 * jdCoverage + 0.25 * resumeCoverage,
  };
}

function toEnrichmentProject(
  project: SelectedGithubProjectContext,
  resumeProjectMatch: boolean,
): GithubEnrichmentProject {
  return {
    name: project.name,
    description: project.description || "No description provided.",
    language: project.language ?? "Not specified",
    stars: project.stars,
    url: project.url,
    topics: project.topics,
    readme: project.readme.slice(0, 3_000),
    resume_project_match: resumeProjectMatch,
  };
}

/** Fetch only relevant repositories through the signed-in user's GitHub connection. */
export async function prepareRelevantGitHubProjects(
  userId: string,
  input: {
    resumeText: string;
    jdText: string;
    selectedLimit: number;
    requireResumeProjectMatch?: boolean;
  },
) {
  const connection = await getUsableGitHubAccessToken(userId);
  if (!connection) {
    throw new GitHubRepositoryError(
      "The connected GitHub account is unavailable. Reconnect to include project context.",
      403,
    );
  }

  await consumeGitHubContextPreparation(userId);
  const repositories = await getRecentGitHubRepositoriesForUser(userId, 20);
  const ranked = repositories
    .map((repository) => ({
      repository,
      rank: rankRepository(repository, input.resumeText, input.jdText),
    }))
    .filter(({ rank }) =>
      input.requireResumeProjectMatch
        ? rank.nameMatch
        : rank.nameMatch || rank.jdMatches > 0,
    )
    .sort(
      (left, right) =>
        right.rank.score - left.rank.score ||
        right.repository.updatedAt.localeCompare(left.repository.updatedAt),
    )
    .slice(0, Math.max(1, Math.min(input.selectedLimit, 5)));

  const prepared = await Promise.all(
    ranked.map(async ({ repository, rank }) => {
      const project = await prepareSelectedGithubProject(userId, connection, {
        id: repository.id,
        owner: repository.owner,
        name: repository.name,
      });
      return toEnrichmentProject(project, rank.nameMatch);
    }),
  );

  return prepared;
}

