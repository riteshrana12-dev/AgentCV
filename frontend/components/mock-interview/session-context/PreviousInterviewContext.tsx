"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  History,
  LoaderCircle,
} from "lucide-react";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useInterviewContextStore } from "@/stores/interviewContextStore";

type InterviewContextChoice = {
  id: string;
  companyName: string | null;
  position: string;
  difficulty: string;
  interviewType: string;
  duration: number;
  startedAt: string;
};

type ReusableInterviewContext = InterviewContextChoice & {
  resumeText: string;
  jd: string;
  focusAreas: string | null;
  githubUsername: string | null;
};

type PreviousInterviewContextProps = {
  disabled?: boolean;
};

type InterviewHistoryPagination = {
  page: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

const PAGE_SIZE = 10;

function formatInterviewDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Date unavailable"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

export default function PreviousInterviewContext({
  disabled = false,
}: PreviousInterviewContextProps) {
  const store = useInterviewContextStore();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [interviews, setInterviews] = useState<InterviewContextChoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loadingContextId, setLoadingContextId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<InterviewHistoryPagination>({
    page: 1,
    totalPages: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  });

  useEffect(() => {
    if (!dialogOpen) return;
    let active = true;
    const query = new URLSearchParams({
      page: String(page),
      limit: String(PAGE_SIZE),
      search: search.trim(),
      mode: "standard",
    });
    const timer = window.setTimeout(() => {
      if (!active) return;
      setLoading(true);
      setError("");
      api
        .get(`/interview/history?${query.toString()}`)
        .then((response) => {
          const rows = response.data?.data;
          if (active) {
            setInterviews(Array.isArray(rows) ? rows : []);
            const result = response.data?.pagination;
            setPagination({
              page: result?.page ?? page,
              totalPages: result?.totalPages ?? 0,
              hasNextPage: result?.hasNextPage ?? false,
              hasPreviousPage: result?.hasPreviousPage ?? false,
            });
          }
        })
        .catch((cause) => {
          if (!active) return;
          const message = (
            cause as { response?: { data?: { message?: string } } }
          ).response?.data?.message;
          setError(message ?? "Could not load your past interviews.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [dialogOpen, page, search]);

  async function applyInterviewContext(interview: InterviewContextChoice) {
    setLoadingContextId(interview.id);
    setError("");
    try {
      const response = await api.get(
        `/interview/history/${encodeURIComponent(interview.id)}/reuse-context`,
      );
      const context = (response.data?.data ??
        response.data) as ReusableInterviewContext;
      if (!context.resumeText?.trim() || !context.jd?.trim()) {
        throw new Error(
          "This interview does not have reusable resume and job context.",
        );
      }

      store.setReusedContext({
        id: context.id,
        label: `${context.position}${context.companyName ? ` at ${context.companyName}` : ""}`,
        resumeText: context.resumeText,
        companyName: context.companyName ?? "",
        jd: context.jd,
        position: context.position,
        interviewType: context.interviewType,
        difficulty: context.difficulty,
        duration: context.duration,
        focusAreas: context.focusAreas ?? "",
        githubUsername: context.githubUsername ?? "",
      });
      setDialogOpen(false);
    } catch (cause) {
      const message = (
        cause as { response?: { data?: { message?: string } } }
      ).response?.data?.message;
      setError(
        message ??
          (cause instanceof Error
            ? cause.message
            : "Could not use this interview context."),
      );
    } finally {
      setLoadingContextId(null);
    }
  }

  return (
    <div className="previous-interview-context">
      <div className="interview-reuse-heading">
        <label htmlFor={store.reusedInterviewId ? "reused-resume-text" : "interview-resume"}>
          {store.reusedInterviewId
            ? "Resume text used in this interview"
            : "Resume"}
        </label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="interview-reuse-trigger"
          onClick={() => {
            setLoading(true);
            setError("");
            setDialogOpen(true);
          }}
          disabled={disabled}
        >
          <History />
          {store.reusedInterviewId
            ? "Change previous interview"
            : "Use a previous interview"}
        </Button>
      </div>

      {store.reusedInterviewId ? (
        <div className="interview-reused-resume">
          <div className="interview-reused-context-meta">
            <span className="interview-file-icon">
              <FileText />
            </span>
            <div>
              <strong>Using saved context</strong>
              <small>{store.reusedInterviewLabel}</small>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={store.clearReusedContext}
              disabled={disabled}
            >
              Clear
            </Button>
          </div>
          <Textarea
            id="reused-resume-text"
            value={store.reusedResumeText}
            readOnly
            aria-label="Resume text used in the selected previous interview"
            className="interview-reused-resume-text"
          />
          <small className="interview-help">
            This parsed text will be reused for the new interview; no file upload
            is needed.
          </small>
        </div>
      ) : null}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="interview-reuse-dialog">
          <DialogHeader>
            <DialogTitle>Choose interview context</DialogTitle>
            <DialogDescription>
              Choose a past standard interview to reuse its context.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search by role or company"
            aria-label="Search previous interviews by role or company"
          />
          {error && (
            <Alert variant="destructive">
              <AlertTitle>Could not load interview context</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="interview-reuse-list" aria-live="polite">
            {loading ? (
              <div className="interview-reuse-state">
                <LoaderCircle className="animate-spin" />
                <span>Loading your past interviews...</span>
              </div>
            ) : interviews.length ? (
              interviews.map((interview) => (
                <div className="interview-reuse-option" key={interview.id}>
                  <div className="interview-reuse-option-copy">
                    <strong>{interview.position}</strong>
                    <span>{interview.companyName || "Company not specified"}</span>
                    <small>
                      {interview.interviewType} · {interview.difficulty} ·{" "}
                      {interview.duration} min · {formatInterviewDate(interview.startedAt)}
                    </small>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void applyInterviewContext(interview)}
                    disabled={loadingContextId !== null}
                  >
                    {loadingContextId === interview.id ? (
                      <>
                        <LoaderCircle className="animate-spin" /> Loading
                      </>
                    ) : (
                      <>Use context <ArrowRight /></>
                    )}
                  </Button>
                </div>
              ))
            ) : (
              <div className="interview-reuse-state">
                <History />
                <span>
                  {search.trim()
                    ? "No interviews match that search."
                    : "No previous interviews are available yet."}
                </span>
              </div>
            )}
          </div>
          {!loading && pagination.totalPages > 1 && (
            <div className="interview-reuse-pagination">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={!pagination.hasPreviousPage || loadingContextId !== null}
                aria-label="Previous interview history page"
              >
                <ArrowLeft /> Previous
              </Button>
              <span aria-live="polite">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => current + 1)}
                disabled={!pagination.hasNextPage || loadingContextId !== null}
                aria-label="Next interview history page"
              >
                Next <ArrowRight />
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
