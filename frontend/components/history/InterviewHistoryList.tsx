"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Clock3,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Mic2,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

type InterviewHistoryEntry = {
  id: string;
  companyName: string | null;
  position: string;
  difficulty: string;
  interviewType: string;
  interviewMode: "standard" | "adaptive" | "project";
  status: "created" | "in_progress" | "completed" | "abandoned" | string;
  duration: number;
  startedAt: string;
  endedAt: string;
  expiresAt: string;
  evaluation?: { expiresAt?: string } | null;
  _count?: { turns: number };
};

type DateRange = "all" | "7" | "30" | "90";
type HistoryPage = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Date unavailable"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function formatExpiry(value?: string) {
  if (!value) return "Retention date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Retention date unavailable"
    : `Saved until ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date)}`;
}

function statusLabel(status: string) {
  return status
    .replaceAll("_", " ")
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

function statusVariant(
  status: string,
): "default" | "secondary" | "outline" | "destructive" {
  if (status === "completed") return "default";
  if (status === "abandoned") return "destructive";
  if (status === "in_progress") return "secondary";
  return "outline";
}

export function InterviewHistoryList() {
  const [entries, setEntries] = useState<InterviewHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");
  const [dateRange, setDateRange] = useState<DateRange>("all");
  const [sessionToDelete, setSessionToDelete] =
    useState<InterviewHistoryEntry | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<HistoryPage>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  });

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      page: String(page),
      limit: "20",
      search,
      status: statusFilter,
      type: typeFilter,
      mode: modeFilter,
      range: dateRange,
    });
    const timer = window.setTimeout(() => {
      void api
        .get(`/interview/history?${query.toString()}`)
        .then((response) => {
          const rows = response.data?.data;
          if (active) setEntries(Array.isArray(rows) ? rows : []);
          if (active && response.data?.pagination)
            setPagination(response.data.pagination as HistoryPage);
        })
        .catch((cause) => {
          if (active) {
            setError(
              (cause as { response?: { data?: { message?: string } } }).response
                ?.data?.message ?? "Sign in to view your interview history.",
            );
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [dateRange, modeFilter, page, search, statusFilter, typeFilter]);

  const filteredEntries = entries;

  async function deleteSession() {
    if (!sessionToDelete?.id) return;
    const id = sessionToDelete.id;
    setDeletingId(id);
    try {
      await api.delete(`/interview/history/${encodeURIComponent(id)}`);
      setEntries((current) => current.filter((entry) => entry.id !== id));
      const total = Math.max(0, pagination.total - 1);
      const totalPages = Math.ceil(total / pagination.limit);
      setPagination((current) => ({ ...current, total, totalPages }));
      if (pagination.page > Math.max(1, totalPages))
        setPage(Math.max(1, totalPages));
      setSessionToDelete(null);
      toast.success("Interview removed from your history");
    } catch (cause) {
      const message = (cause as { response?: { data?: { message?: string } } })
        .response?.data?.message;
      toast.error(message ?? "Could not delete this interview");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_150px_150px_150px_150px]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
              setLoading(true);
              setError("");
            }}
            placeholder="Search role or company"
            aria-label="Search interviews by role or company"
            className="pl-9"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(value) => {
            setStatusFilter(value ?? "all");
            setPage(1);
            setLoading(true);
            setError("");
          }}
        >
          <SelectTrigger
            aria-label="Filter interviews by status"
            className="w-full"
          >
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="in_progress">In progress</SelectItem>
            <SelectItem value="created">Not started</SelectItem>
            <SelectItem value="abandoned">Abandoned</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={typeFilter}
          onValueChange={(value) => {
            setTypeFilter(value ?? "all");
            setPage(1);
            setLoading(true);
            setError("");
          }}
        >
          <SelectTrigger
            aria-label="Filter interviews by type"
            className="w-full"
          >
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="technical">Technical</SelectItem>
            <SelectItem value="behavioral">Behavioral</SelectItem>
            <SelectItem value="mixed">Mixed</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={modeFilter}
          onValueChange={(value) => {
            setModeFilter(value ?? "all");
            setPage(1);
            setLoading(true);
            setError("");
          }}
        >
          <SelectTrigger
            aria-label="Filter interviews by mode"
            className="w-full"
          >
            <SelectValue placeholder="All modes" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All modes</SelectItem>
            <SelectItem value="standard">Standard</SelectItem>
            <SelectItem value="adaptive">Adaptive</SelectItem>
            <SelectItem value="project">Project</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={dateRange}
          onValueChange={(value) => {
            setDateRange((value ?? "all") as DateRange);
            setPage(1);
            setLoading(true);
            setError("");
          }}
        >
          <SelectTrigger
            aria-label="Filter interviews by date"
            className="w-full"
          >
            <SelectValue placeholder="Any time" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any time</SelectItem>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {!loading && pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
          <p className="text-sm text-muted-foreground">
            Page {pagination.page} of {pagination.totalPages} ·{" "}
            {pagination.total} interviews
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!pagination.hasPreviousPage}
              onClick={() => {
                setLoading(true);
                setPage((current) => Math.max(1, current - 1));
              }}
            >
              <ChevronLeft />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!pagination.hasNextPage}
              onClick={() => {
                setLoading(true);
                setPage((current) => current + 1);
              }}
            >
              Next
              <ChevronRight />
            </Button>
          </div>
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Interview history could not be loaded</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-32 w-full rounded-xl" />
          ))}
        </div>
      ) : filteredEntries.length > 0 ? (
        <div className="space-y-3">
          {filteredEntries.map((entry) => {
            const detailsHref = `/history/interview/${encodeURIComponent(entry.id)}`;
            return (
              <Card key={entry.id} className="interview-history-card">
                <CardContent className="flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
                  <Link
                    href={detailsHref}
                    className="flex min-w-0 flex-1 items-start gap-4 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Mic2 className="size-5" />
                    </div>
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold">{entry.position}</h2>
                        <Badge variant={statusVariant(entry.status)}>
                          {statusLabel(entry.status)}
                        </Badge>
                        <Badge variant="secondary" className="capitalize">
                          {entry.interviewMode}
                        </Badge>
                        <Badge variant="outline">{entry.interviewType}</Badge>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                        {entry.companyName && (
                          <span className="inline-flex items-center gap-1.5">
                            <Building2 className="size-3.5" />
                            {entry.companyName}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                          <Clock3 className="size-3.5" />
                          {entry.duration} min
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays className="size-3.5" />
                          {formatDate(entry.startedAt)}
                        </span>
                        <span>
                          {entry._count?.turns ?? 0} conversation turns
                        </span>
                        <span className="basis-full text-xs font-medium text-muted-foreground">
                          {entry.evaluation?.expiresAt
                            ? `Interview and evaluation · ${formatExpiry(entry.evaluation.expiresAt)}`
                            : `Interview · ${formatExpiry(entry.expiresAt)}`}
                        </span>
                      </div>
                    </div>
                  </Link>
                  <div className="flex shrink-0 items-center justify-between gap-4 border-t pt-4 sm:justify-end sm:border-0 sm:pt-0">
                    <Link
                      href={detailsHref}
                      className="history-review-link flex items-center gap-1 text-sm font-semibold"
                    >
                      Review <ArrowRight className="size-4" />
                    </Link>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${entry.position} interview`}
                      title="Delete interview"
                      disabled={deletingId === entry.id}
                      onClick={() => setSessionToDelete(entry)}
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      {deletingId === entry.id ? (
                        <LoaderCircle className="size-4 animate-spin" />
                      ) : (
                        <Trash2 className="size-4" />
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : !error ? (
        <Card>
          <CardContent className="py-14">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Mic2 />
                </EmptyMedia>
                <EmptyTitle>
                  {entries.length
                    ? "No interviews match these filters"
                    : "No interviews yet"}
                </EmptyTitle>
                <EmptyDescription>
                  {entries.length
                    ? "Try changing or clearing your search and filters."
                    : "Your interview sessions will appear here so you can review them later."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : null}

      <AlertDialog
        open={!!sessionToDelete}
        onOpenChange={(open) => {
          if (!open && !deletingId) setSessionToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this interview?</AlertDialogTitle>
            <AlertDialogDescription>
              The interview session and its saved transcript will be permanently
              removed from your history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!deletingId}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void deleteSession();
              }}
              disabled={!!deletingId}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deletingId && <LoaderCircle className="animate-spin" />}
              Delete interview
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
