"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock3, FileText, LoaderCircle, Search, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { normalizeResumeResult } from "@/types/resume";

type HistoryEntry = ReturnType<typeof normalizeResumeResult>;

function formatDate(value?: string) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatExpiry(value?: string) {
  if (!value) return "Retention date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Retention date unavailable"
    : `Saved until ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date)}`;
}

export function ResumeHistoryList({ showHeader = true }: { showHeader?: boolean }) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loadedQueryKey, setLoadedQueryKey] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [resumeToDelete, setResumeToDelete] = useState<HistoryEntry | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const query = new URLSearchParams({ limit: "10" });
    if (search.trim()) query.set("q", search.trim());
    if (statusFilter !== "all") query.set("status", statusFilter);
    const queryKey = query.toString();
    api.get(`/resume/history?${query}`, { signal: controller.signal })
      .then((response) => {
        if (!active) return;
        setEntries((response.data?.data ?? []).map(normalizeResumeResult));
        setNextCursor(response.data?.pagination?.nextCursor ?? null);
        setError("");
        setLoadedQueryKey(queryKey);
      })
      .catch((cause) => {
        if (!active || controller.signal.aborted) return;
        setError((cause as { response?: { data?: { message?: string } } }).response?.data?.message ?? "Sign in to view your saved resume analyses.");
        setLoadedQueryKey(queryKey);
      });
    return () => { active = false; controller.abort(); };
  }, [search, statusFilter]);

  const activeQuery = new URLSearchParams({ limit: "10", ...(search.trim() ? { q: search.trim() } : {}), ...(statusFilter !== "all" ? { status: statusFilter } : {}) }).toString();
  const loading = loadedQueryKey !== activeQuery;

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const query = new URLSearchParams({ limit: "10", cursor: nextCursor });
      if (search.trim()) query.set("q", search.trim());
      if (statusFilter !== "all") query.set("status", statusFilter);
      const response = await api.get(`/resume/history?${query}`);
      setEntries((current) => [...current, ...(response.data?.data ?? []).map(normalizeResumeResult)]);
      setNextCursor(response.data?.pagination?.nextCursor ?? null);
    } catch (cause) {
      const message = (cause as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(message ?? "Could not load more resume analyses");
    } finally {
      setLoadingMore(false);
    }
  }

  async function deleteHistoryEntry() {
    if (!resumeToDelete?.id) return;
    const id = resumeToDelete.id;
    setDeletingId(id);
    try {
      await api.delete(`/resume/history/${encodeURIComponent(id)}`);
      setEntries((current) => current.filter((entry) => entry.id !== id));
      window.dispatchEvent(new Event("agentcv:resume-analysis-updated"));
      setResumeToDelete(null);
      toast.success("Resume history item deleted");
    } catch (cause) {
      const message = (cause as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(message ?? "Could not delete this resume analysis");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      {showHeader && (
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-3"><Badge variant="secondary" className="rounded-full px-3 py-1"><Clock3 className="mr-1 size-3.5" /> Your workspace</Badge><div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Resume history</h1><p className="mt-2 text-muted-foreground">Open a previous analysis to review its ATS scores, documents, evidence, and outreach drafts.</p></div></div>
          <Button render={<Link href="/resume" />}><Sparkles /> Tailor a resume</Button>
        </div>
      )}

      <div className="resume-history-controls" role="search">
        <label className="resume-history-search"><Search aria-hidden="true" /><Input aria-label="Search resume history" placeholder="Search file name or job description" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <div className="resume-history-status"><span>Status</span><Select value={statusFilter} onValueChange={(value) => { if (value) setStatusFilter(value); }}><SelectTrigger aria-label="Filter resume history by status" className="resume-history-select-trigger"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All analyses</SelectItem><SelectItem value="pending">Processing</SelectItem><SelectItem value="finished">Completed</SelectItem><SelectItem value="failed">Failed</SelectItem></SelectContent></Select></div>
      </div>

      {error && <Alert variant="destructive"><AlertTitle>History could not be loaded</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-32 w-full rounded-xl" />)}</div>
      ) : entries.length ? (
        <div className="space-y-3">
          {entries.map((entry) => {
            const score = entry.tailoredAtsScore;
            const original = entry.atsScore;
            const delta = typeof score === "number" && typeof original === "number" ? score - original : undefined;
            const historyUrl = `/history/resume/${encodeURIComponent(entry.id ?? "")}`;
            return (
              <Card key={entry.id} className="resume-history-card">
                <CardContent className="flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
                  <Link href={historyUrl} className="flex min-w-0 flex-1 items-start gap-4 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <div className="resume-history-file-icon"><FileText /></div>
                    <div className="min-w-0 space-y-2"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{entry.fileName || "Resume tailoring session"}</h2><Badge data-status={entry.status} variant={entry.status === "finished" ? "default" : "secondary"}>{entry.status === "finished" ? "Completed" : entry.status === "failed" ? "Needs attention" : "Processing"}</Badge></div><p className="line-clamp-2 text-sm text-muted-foreground">{entry.jd?.trim() || "No job description was saved for this session."}</p><p className="text-xs text-muted-foreground">{formatDate(entry.createdAt)} · {formatExpiry(entry.expiresAt)}</p></div>
                  </Link>
                  <div className="flex shrink-0 items-center justify-between gap-4 border-t pt-4 sm:justify-end sm:border-0 sm:pt-0">
                    <div className="text-right"><p className="text-xs text-muted-foreground">Tailored ATS estimate</p><p className="text-xl font-semibold tabular-nums">{entry.status === "finished" && typeof score === "number" ? `${score}%` : "—"}</p><small className="text-xs text-muted-foreground">{entry.status === "finished" && delta !== undefined ? `Original ${original}% · ${delta > 0 ? "+" : ""}${delta} pts` : ""}</small></div>
                    <Link href={historyUrl} className="history-review-link flex items-center gap-1 text-sm font-semibold">Review <ArrowRight className="size-4" /></Link>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Delete ${entry.fileName || "resume history item"}`} title="Delete history item" disabled={!entry.id || deletingId === entry.id} onClick={() => setResumeToDelete(entry)} className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive">{deletingId === entry.id ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}</Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {nextCursor && <div className="flex justify-center"><Button type="button" variant="outline" onClick={() => void loadMore()} disabled={loadingMore}>{loadingMore && <LoaderCircle className="animate-spin" />}Load more analyses</Button></div>}
        </div>
      ) : !error ? (
        <Card><CardContent className="py-14"><Empty><EmptyHeader><EmptyMedia variant="icon"><FileText /></EmptyMedia><EmptyTitle>{search || statusFilter !== "all" ? "No matching analyses" : "No resume analyses yet"}</EmptyTitle><EmptyDescription>{search || statusFilter !== "all" ? "Try a different search or status filter." : "Your completed tailoring sessions will be saved here so you can review the generated resume and recommendations later."}</EmptyDescription></EmptyHeader>{!search && statusFilter === "all" && <Button render={<Link href="/resume" />}>Start your first analysis <ArrowRight /></Button>}</Empty></CardContent></Card>
      ) : null}

      <AlertDialog open={!!resumeToDelete} onOpenChange={(open) => { if (!open && !deletingId) setResumeToDelete(null); }}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this resume analysis?</AlertDialogTitle><AlertDialogDescription>“{resumeToDelete?.fileName || "Resume tailoring session"}” and its saved tailoring report will be permanently removed from your history. Any linked interview session will remain available.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={!!deletingId}>Cancel</AlertDialogCancel><AlertDialogAction onClick={(event) => { event.preventDefault(); void deleteHistoryEntry(); }} disabled={!!deletingId} className="bg-destructive text-white hover:bg-destructive/90">{deletingId && <LoaderCircle className="animate-spin" />}Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
