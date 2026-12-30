import api from "../config/api";

const PREPARE_PROJECT_CONTEXT_PATH = "/interview/prepare-project-context";
const PREPARATION_TIMEOUT_MS = 25_000;

export type SelectedGithubProjectContext = {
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

type PrepareProjectContextInput = {
  githubUsername: string;
  repositoryName: string;
};

type PrepareProjectContextResponse = {
  project?: Partial<SelectedGithubProjectContext>;
};

export class ProjectInterviewContextError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "ProjectInterviewContextError";
  }
}

function isProjectContext(
  value: Partial<SelectedGithubProjectContext> | undefined,
): value is SelectedGithubProjectContext {
  return Boolean(
    value &&
    typeof value.owner === "string" &&
    typeof value.name === "string" &&
    typeof value.description === "string" &&
    (typeof value.language === "string" || value.language === null) &&
    typeof value.url === "string" &&
    Array.isArray(value.topics) &&
    value.topics.every((topic) => typeof topic === "string") &&
    typeof value.default_branch === "string" &&
    typeof value.stars === "number" &&
    typeof value.readme === "string" &&
    Array.isArray(value.recent_commits) &&
    value.recent_commits.every(
      (commit) =>
        typeof commit === "object" &&
        commit !== null &&
        typeof commit.sha === "string" &&
        typeof commit.message === "string" &&
        typeof commit.author === "string" &&
        typeof commit.committed_at === "string" &&
        typeof commit.url === "string",
    ),
  );
}

export async function prepareSelectedGithubProject(
  input: PrepareProjectContextInput,
): Promise<SelectedGithubProjectContext> {
  try {
    const response = await api.post<PrepareProjectContextResponse>(
      PREPARE_PROJECT_CONTEXT_PATH,
      {
        username: input.githubUsername,
        repository_name: input.repositoryName,
      },
      { timeout: PREPARATION_TIMEOUT_MS },
    );

    if (!isProjectContext(response.data?.project)) {
      throw new ProjectInterviewContextError(
        "GitHub returned incomplete project details.",
        502,
      );
    }

    return response.data.project;
  } catch (error) {
    if (error instanceof ProjectInterviewContextError) throw error;

    const status =
      typeof error === "object" && error !== null && "response" in error
        ? (error as { response?: { status?: number } }).response?.status
        : undefined;

    if (status === 404) {
      throw new ProjectInterviewContextError(
        "The selected public GitHub repository was not found.",
        404,
      );
    }

    if (status === 400 || status === 422) {
      throw new ProjectInterviewContextError(
        "The GitHub username or repository name is invalid.",
        400,
      );
    }

    if (status === 429) {
      throw new ProjectInterviewContextError(
        "GitHub project preparation is temporarily rate-limited. Try again shortly.",
        429,
      );
    }

    throw error;
  }
}
