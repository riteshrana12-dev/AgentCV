"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  Code2,
  ExternalLink,
  GitBranch,
  LoaderCircle,
  Sparkles,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type PreparedProject = {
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
  const [githubUsername, setGithubUsername] = useState("");
  const [repositoryName, setRepositoryName] = useState("");
  const [project, setProject] = useState<PreparedProject | null>(null);
  const [contextId, setContextId] = useState<string | null>(null);
  const [duration, setDuration] = useState(15);
  const [difficulty, setDifficulty] = useState("mid");
  const [isPreparing, setIsPreparing] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function prepareContext(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setProject(null);
    setContextId(null);
    setIsPreparing(true);

    try {
      const response = await api.post("/project-interview/context", {
        githubUsername: githubUsername.trim().replace(/^@/, ""),
        repositoryName: repositoryName.trim(),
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
    if (!contextId || isStarting) return;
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
          Choose one public GitHub repository. The interviewer will use its
          project details to ask focused questions and follow up on your
          explanations.
        </p>
      </header>

      <div className="project-interview-layout">
        <Card className="project-interview-card">
          <CardHeader>
            <div className="project-interview-card-icon">
              <GitBranch />
            </div>
            <CardTitle>Choose a repository</CardTitle>
            <CardDescription>
              Enter the GitHub username and the exact repository name you want
              to discuss.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="project-interview-form" onSubmit={prepareContext}>
              <div className="project-interview-field">
                <Label htmlFor="project-github-username">GitHub username</Label>
                <Input
                  id="project-github-username"
                  value={githubUsername}
                  onChange={(event) => {
                    setGithubUsername(event.target.value);
                    clearPreparedProject();
                  }}
                  placeholder="e.g. riteshrana12-dev"
                  autoComplete="off"
                  maxLength={39}
                  required
                  disabled={isPreparing}
                />
              </div>
              <div className="project-interview-field">
                <Label htmlFor="project-repository-name">Repository name</Label>
                <Input
                  id="project-repository-name"
                  value={repositoryName}
                  onChange={(event) => {
                    setRepositoryName(event.target.value);
                    clearPreparedProject();
                  }}
                  placeholder="e.g. AgentCV"
                  autoComplete="off"
                  maxLength={100}
                  required
                  disabled={isPreparing}
                />
              </div>
              <div className="project-interview-choice-group">
                <span>Interview duration</span>
                <div className="project-interview-choice-row">
                  {[10, 15, 20, 25].map((minutes) => (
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
                disabled={isPreparing}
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
              <Sparkles /> Only public repository information is used to prepare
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
                    <pre>{project.readme}</pre>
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
