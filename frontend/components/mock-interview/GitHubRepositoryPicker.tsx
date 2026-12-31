"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, GitBranch, LoaderCircle, Search } from "lucide-react";
import api from "@/config/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Repository = {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  description: string | null;
  language: string | null;
  url: string;
  updatedAt: string;
  stars: number;
  isPrivate: boolean;
};

type RepositoryPage = {
  repositories: Repository[];
  page: number;
  total: number;
  totalPages: number;
};

type GitHubRepositoryPickerProps = {
  selectedRepository: string;
  enabled?: boolean;
  disabled?: boolean;
  onSelect: (repository: string) => void;
};

const PAGE_SIZE = 12;

function normalizeRepositoryName(value: string) {
  return value
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\/$/, "");
}

export default function GitHubRepositoryPicker({
  selectedRepository,
  enabled = true,
  disabled = false,
  onSelect,
}: GitHubRepositoryPickerProps) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<RepositoryPage | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [isTypedEntryOpen, setIsTypedEntryOpen] = useState(false);
  const [typedRepository, setTypedRepository] = useState("");

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsLoading(true);
      setErrorMessage("");
      api
        .get<{ data: RepositoryPage }>("/project-interview/repositories", {
          params: { search, page, pageSize: PAGE_SIZE },
          signal: controller.signal,
        })
        .then((response) => setResult(response.data.data))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const responseError = error as {
            response?: { data?: { message?: string } };
          };
          setErrorMessage(
            responseError.response?.data?.message ??
              "Could not load your GitHub repositories. Try again.",
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsLoading(false);
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, page, search]);

  function updateSearch(value: string) {
    setSearch(value);
    setPage(1);
    setErrorMessage("");
  }

  function submitTypedRepository(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeRepositoryName(typedRepository);
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9_.-]{1,100}$/.test(normalized)) {
      setErrorMessage("Enter a repository as owner/name or a GitHub repository URL.");
      return;
    }
    setErrorMessage("");
    onSelect(normalized);
    setIsTypedEntryOpen(false);
  }

  return (
    <section className="project-repository-picker" aria-label="GitHub repositories">
      <div className="project-repository-picker-search">
        <Search aria-hidden="true" />
        <Input
          aria-label="Search repositories"
          placeholder="Search your repositories"
          value={search}
          onChange={(event) => updateSearch(event.target.value)}
          disabled={disabled}
          autoComplete="off"
        />
      </div>

      {selectedRepository && (
        <p className="project-repository-picker-selected" role="status">
          <GitBranch /> Selected: <strong>{selectedRepository}</strong>
          <Button type="button" variant="ghost" size="sm" onClick={() => onSelect("")} disabled={disabled}>
            Clear
          </Button>
        </p>
      )}

      {errorMessage && (
        <Alert variant="destructive" className="project-repository-picker-alert">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {!enabled ? (
        <div className="project-repository-picker-state">
          Connect GitHub to view and select your repositories.
        </div>
      ) : isLoading ? (
        <div className="project-repository-picker-state" role="status" aria-live="polite">
          <LoaderCircle className="animate-spin" /> Loading your repositories…
        </div>
      ) : result?.repositories.length ? (
        <div className="project-repository-picker-list">
          {result.repositories.map((repository) => {
            const selected = repository.fullName === selectedRepository;
            return (
              <button
                className="project-repository-option"
                type="button"
                key={repository.id}
                aria-pressed={selected}
                data-selected={selected}
                onClick={() => onSelect(repository.fullName)}
                disabled={disabled}
              >
                <span className="project-repository-option-copy">
                  <strong>{repository.fullName}</strong>
                  <span>{repository.description || "No description provided."}</span>
                  <small>
                    {repository.language || "Language not specified"} · {repository.isPrivate ? "Private" : "Public"} · Updated {new Date(repository.updatedAt).toLocaleDateString()}
                  </small>
                </span>
                <span className="project-repository-option-action">
                  {selected ? <Badge>Selected</Badge> : "Select"}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="project-repository-picker-state">
          {search ? "No repositories match this search." : "No repositories were found."}
        </div>
      )}

      {result && result.totalPages > 1 && (
        <nav className="project-repository-picker-pagination" aria-label="Repository pages">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={disabled || isLoading || page <= 1}
          >
            <ArrowLeft /> Previous
          </Button>
          <span>Page {result.page} of {result.totalPages} · {result.total} repositories</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPage((current) => Math.min(result.totalPages, current + 1))}
            disabled={disabled || isLoading || page >= result.totalPages}
          >
            Next <ArrowRight />
          </Button>
        </nav>
      )}

      <div className="project-repository-picker-manual">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={isTypedEntryOpen}
          onClick={() => setIsTypedEntryOpen((open) => !open)}
          disabled={disabled || !enabled}
        >
          {isTypedEntryOpen ? "Hide repository entry" : "Enter a repository manually"}
        </Button>
        {isTypedEntryOpen && (
          <form onSubmit={submitTypedRepository}>
            <Input
              value={typedRepository}
              onChange={(event) => setTypedRepository(event.target.value)}
              placeholder="owner/repository or GitHub URL"
              autoComplete="off"
              disabled={disabled || !enabled}
            />
            <Button type="submit" variant="outline" disabled={disabled || !enabled || !typedRepository.trim()}>
              Use repository
            </Button>
          </form>
        )}
        <small>The server verifies every repository through your connected GitHub account.</small>
      </div>

    </section>
  );
}
