"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  Check,
  Code2,
  ExternalLink,
  GitBranch,
  LoaderCircle,
  Sparkles,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import GitHubRepositoryPicker from "./GitHubRepositoryPicker";

type GitHubConnectionStatus = {
  connected: boolean;
  username?: string;
  connectedAt?: string;
  accessTokenExpiresAt?: string | null;
  needsReconnect?: boolean;
};

type PreparedProject = {
  repository_id: number;
  commit_sha: string;
  name: string;
  description: string;
  language: string | null;
  url: string;
  topics: string[];
  readme: string;
  owner: string;
  default_branch: string;
  stars: number;
  recent_commits: Array<{
    sha: string;
    message: string;
    author: string;
    committed_at: string;
    url: string;
  }>;
};

export default function ProjectInterviewSetup() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [selectedRepository, setSelectedRepository] = useState("");
  const [project, setProject] = useState<PreparedProject | null>(null);
  const [contextId, setContextId] = useState<string | null>(null);
  const [duration, setDuration] = useState(15);
  const [difficulty, setDifficulty] = useState("mid");
  const [isPreparing, setIsPreparing] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isLoadingGitHubStatus, setIsLoadingGitHubStatus] = useState(true);
  const [isConnectingGitHub, setIsConnectingGitHub] = useState(false);
  const [isDisconnectingGitHub, setIsDisconnectingGitHub] = useState(false);
  const [githubStatus, setGithubStatus] = useState<GitHubConnectionStatus | null>(null);
  const [githubNotice, setGithubNotice] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    api
      .get("/auth/github/status")
      .then((response) => {
        if (active) setGithubStatus(response.data?.github ?? { connected: false });
      })
      .catch(() => {
        if (active) setGithubStatus(null);
      })
      .finally(() => {
        if (active) setIsLoadingGitHubStatus(false);
      });

    const result = new URLSearchParams(window.location.search).get("github");
    if (result) {
      const notices: Record<string, string> = {
        connected: "GitHub is connected to your AgentCV account.",
        cancelled: "GitHub connection was cancelled.",
        "already-linked": "That GitHub account is connected to a different AgentCV account.",
        error: "GitHub could not be connected. Try again.",
      };
      Promise.resolve().then(() => {
        if (active) setGithubNotice(notices[result] ?? "");
      });
      window.history.replaceState(null, "", window.location.pathname);
    }
    return () => {
      active = false;
    };
  }, []);

  function connectGitHub() {
    setIsConnectingGitHub(true);
    window.location.assign(api.getUri({ url: "/auth/github/connect" }));
  }

  async function disconnectGitHub() {
    setIsDisconnectingGitHub(true);
    setGithubNotice("");
    try {
      await api.delete("/auth/github");
      setGithubStatus({ connected: false });
      setSelectedRepository("");
      setProject(null);
      setContextId(null);
      setGithubNotice("GitHub was disconnected from your AgentCV account.");
    } catch (error) {
      const responseError = error as {
        response?: { data?: { message?: string } };
      };
      setGithubNotice(
        responseError.response?.data?.message ??
          "GitHub could not be disconnected right now.",
      );
    } finally {
      setIsDisconnectingGitHub(false);
    }
  }

  async function prepareContext(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!githubStatus?.connected) {
      setErrorMessage("Connect GitHub before preparing a project interview.");
      return;
    }
    setErrorMessage("");
    setProject(null);
    setContextId(null);
    setIsPreparing(true);

    try {
      const response = await api.post("/project-interview/context", {
        repository: selectedRepository,
      });
      const prepared = response.data?.data as
        | { contextId?: string; project?: PreparedProject }
        | undefined;
      const preparedProject = prepared?.project;
      if (!preparedProject?.name || !preparedProject.url) {
        throw new Error("The project details were incomplete. Try again.");
      }
      if (!prepared?.contextId) {
        throw new Error(
          "The prepared project context could not be saved. Try again.",
        );
      }
      setProject(preparedProject);
      setContextId(prepared.contextId);
    } catch (error) {
      const responseError = error as {
        response?: { data?: { message?: string } };
      };
      setErrorMessage(
        responseError.response?.data?.message ??
          (error instanceof Error
            ? error.message
            : "Could not prepare this project right now."),
      );
    } finally {
      setIsPreparing(false);
    }
  }

  async function startProjectInterview() {
    if (!githubStatus?.connected || !contextId || isStarting) return;
    setErrorMessage("");
    setIsStarting(true);
    try {
      const response = await api.post("/project-interview/start", {
        contextId,
        duration,
        difficulty,
      });
      const sessionId = response.data?.sessionId;
      if (typeof sessionId !== "string") {
        throw new Error("The server did not return an interview session ID.");
      }
      sessionStorage.setItem("agentcv:interview-ready-session", sessionId);
      router.push(`/mock-interview/interview/${encodeURIComponent(sessionId)}`);
    } catch (error) {
      const responseError = error as {
        response?: { data?: { message?: string } };
      };
      setErrorMessage(
        responseError.response?.data?.message ??
          (error instanceof Error
            ? error.message
            : "Could not start this project interview right now."),
      );
    } finally {
      setIsStarting(false);
    }
  }

  function clearPreparedProject() {
    setProject(null);
    setContextId(null);
    setErrorMessage("");
  }

  return (
    <motion.main
      className="project-interview-page"
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.35 }}
    >
      <Button
        variant="ghost"
        className="project-interview-back"
        render={<Link href="/mock-interview" />}
      >
        <ArrowLeft /> Interview modes
      </Button>

      <header className="project-interview-hero">
        <Badge className="project-interview-kicker">
          <Code2 /> PROJECT PRACTICE
        </Badge>
        <h1>
          Know your project.
          <br />
          <span>Explain your choices.</span>
        </h1>
        <p>
          Choose one GitHub repository available to your connected account. The interviewer will use its
          project details to ask focused questions and follow up on your
          explanations.
        </p>
      </header>

      <section className="project-github-connection" aria-label="GitHub connection">
        <div className="project-github-connection-copy">
          <span className="project-github-connection-icon" aria-hidden="true">
            {githubStatus?.connected ? <Check /> : <GitBranch />}
          </span>
          <div>
            <div className="project-github-connection-heading">
              <h2>GitHub account</h2>
              <Badge variant={githubStatus?.connected ? "default" : "outline"}>
                {isLoadingGitHubStatus
                  ? "Checking"
                  : githubStatus?.connected
                    ? "Connected"
                    : githubStatus === null
                      ? "Status unavailable"
                      : "Not connected"}
              </Badge>
            </div>
            <p>
              {isLoadingGitHubStatus
                ? "Checking your account connection."
                : githubStatus?.connected
                  ? `Connected as @${githubStatus.username}. Your GitHub access stays on the server.`
                  : githubStatus === null
                    ? "Could not check GitHub right now. Refresh status or try connecting again."
                    : "Connect GitHub to link your account for project practice."}
            </p>
          </div>
        </div>
        <div className="project-github-connection-actions">
          {githubStatus?.connected ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => void disconnectGitHub()}
              disabled={isDisconnectingGitHub || isLoadingGitHubStatus}
            >
              {isDisconnectingGitHub && <LoaderCircle className="animate-spin" />}
              Disconnect GitHub
            </Button>
          ) : (
            <Button
              type="button"
              onClick={connectGitHub}
              disabled={isConnectingGitHub || isLoadingGitHubStatus}
            >
              {isConnectingGitHub ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <GitBranch />
              )}
              Connect GitHub <ArrowRight />
            </Button>
          )}
        </div>
        {githubNotice && (
          <p className="project-github-connection-notice" role="status" aria-live="polite">
            {githubNotice}
          </p>
        )}
      </section>

      <div className="project-interview-layout">
        <Card className="project-interview-card">
          <CardHeader>
            <div className="project-interview-card-icon">
              <GitBranch />
            </div>
            <CardTitle>Choose a repository</CardTitle>
            <CardDescription>
              {githubStatus?.connected
                ? "Choose a repository connected to your GitHub account."
                : "Connect a GitHub account to prepare a project interview. Other interview modes remain available."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="project-interview-form" onSubmit={prepareContext}>
              <GitHubRepositoryPicker
                selectedRepository={selectedRepository}
                enabled={Boolean(githubStatus?.connected) && !isLoadingGitHubStatus}
                disabled={isPreparing || isLoadingGitHubStatus || !githubStatus?.connected}
                onSelect={(repository) => {
                  setSelectedRepository(repository);
                  clearPreparedProject();
                }}
              />
              <div className="project-interview-choice-group">
                <span>Interview duration</span>
                <div className="project-interview-choice-row">
                  {[10, 15, 20].map((minutes) => (
                    <Button
                      key={minutes}
                      type="button"
                      size="sm"
                      variant={duration === minutes ? "default" : "outline"}
                      aria-pressed={duration === minutes}
                      onClick={() => setDuration(minutes)}
                    >
                      {minutes} min
                    </Button>
                  ))}
                </div>
              </div>
              <div className="project-interview-choice-group">
                <span>Question depth</span>
                <div className="project-interview-choice-row">
                  {(["intern", "junior", "mid", "senior"] as const).map(
                    (level) => (
                      <Button
                        key={level}
                        type="button"
                        size="sm"
                        variant={difficulty === level ? "default" : "outline"}
                        aria-pressed={difficulty === level}
                        onClick={() => setDifficulty(level)}
                      >
                        {level === "mid"
                          ? "Mid-level"
                          : level[0].toUpperCase() + level.slice(1)}
                      </Button>
                    ),
                  )}
                </div>
              </div>
              {errorMessage && (
                <Alert
                  variant="destructive"
                  className="project-interview-alert"
                >
                  <AlertTitle>Project context not ready</AlertTitle>
                  <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
              )}
              <Button
                type="submit"
                size="lg"
                className="project-interview-submit"
                disabled={isPreparing || isStarting || isLoadingGitHubStatus || !githubStatus?.connected || !selectedRepository}
              >
                {isPreparing ? (
                  <>
                    <LoaderCircle className="animate-spin" /> Preparing project
                  </>
                ) : (
                  <>
                    Prepare project context <ArrowRight />
                  </>
                )}
              </Button>
            </form>
            <p className="project-interview-privacy">
                  <Sparkles /> Repository information is used only to prepare
              the project context.
            </p>
          </CardContent>
        </Card>

        <Card className="project-interview-card project-interview-preview-card">
          <CardHeader>
            <div className="project-interview-card-icon project-interview-card-icon--lavender">
              <BookOpenText />
            </div>
            <CardTitle>Project context</CardTitle>
            <CardDescription>
              The repository details used for your project questions appear
              here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isPreparing ? (
              <div className="project-interview-empty" role="status" aria-live="polite">
                <LoaderCircle className="animate-spin" />
                <strong>Preparing your project context</strong>
                <span>Loading repository details, README content, and recent commit summaries.</span>
              </div>
            ) : !project ? (
              <div className="project-interview-empty">
                <GitBranch />
                <strong>Choose a project to begin</strong>
                <span>
                  Its description, technologies, topics, and README will be
                  prepared for review.
                </span>
              </div>
            ) : (
              <div className="project-interview-result">
                <div className="project-interview-result-heading">
                  <div>
                    <Badge className="project-interview-ready-badge">
                      Context ready
                    </Badge>
                    <h2>
                      {project.owner}/{project.name}
                    </h2>
                    <p>
                      {project.description ||
                        "No repository description provided."}
                    </p>
                  </div>
                  <a
                    href={project.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${project.name} on GitHub`}
                  >
                    <ExternalLink />
                  </a>
                </div>
                <div className="project-interview-project-meta">
                  <span>
                    <Code2 /> {project.language || "Language not specified"}
                  </span>
                  {project.topics.map((topic) => (
                    <Badge key={topic} variant="outline">
                      {topic}
                    </Badge>
                  ))}
                </div>
                <div className="project-interview-readme">
                  <h3>
                    <BookOpenText /> README preview
                  </h3>
                  {project.readme ? (
                    <div className="project-interview-readme-content">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        rehypePlugins={[rehypeRaw, rehypeSanitize]}
                        components={{
                          a: ({ href, children, ...props }) => (
                            <a
                              {...props}
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {children}
                            </a>
                          ),
                        }}
                      >
                        {project.readme}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    <p>This repository does not have a readable README.</p>
                  )}
                </div>
                <div className="project-interview-commits">
                  <h3>
                    <GitBranch /> Recent repository changes
                  </h3>
                  {project.recent_commits.length ? (
                    <ul>
                      {project.recent_commits.map((commit) => (
                        <li key={commit.sha}>
                          <a href={commit.url} target="_blank" rel="noreferrer">
                            <span>{commit.message || "Commit"}</span>
                            <code>{commit.sha}</code>
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No recent commit summaries were available.</p>
                  )}
                </div>
                <p className="project-interview-next-step">
                  The interviewer uses these details to ask project-specific
                  questions. Commit history is context, not proof of individual
                  authorship.
                </p>
                <Button
                  type="button"
                  className="project-interview-start"
                  onClick={startProjectInterview}
                  disabled={!contextId || isStarting}
                >
                  {isStarting ? (
                    <>
                      <LoaderCircle className="animate-spin" /> Starting
                      interview
                    </>
                  ) : (
                    <>
                      Start project interview <ArrowRight />
                    </>
                  )}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </motion.main>
  );
}
