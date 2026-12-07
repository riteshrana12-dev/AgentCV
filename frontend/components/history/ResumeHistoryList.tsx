"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock3, FileText, LoaderCircle, Sparkles, Trash2 } from "lucide-react";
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
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { normalizeResumeResult } from "@/features/resume/types";

type HistoryEntry = ReturnType<typeof normalizeResumeResult>;

function formatDate(value?: string) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function ResumeHistoryList({ showHeader = true }: { showHeader?: boolean }) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [resumeToDelete, setResumeToDelete] = useState<HistoryEntry | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.get("/resume/history")
      .then((response) => {
        const rows: unknown[] = response.data?.data ?? [];
        if (active) setEntries(rows.map(normalizeResumeResult));
      })
      .catch((cause) => {
        if (active) setError((cause as { response?: { data?: { message?: string } } }).response?.data?.message ?? "Sign in to view your saved resume analyses.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function deleteHistoryEntry() {
    if (!resumeToDelete?.id) return;
    const id = resumeToDelete.id;
    setDeletingId(id);
    try {
      await api.delete(`/resume/history/${encodeURIComponent(id)}`);
      setEntries((current) => current.filter((entry) => entry.id !== id));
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
          <div className="space-y-3">
            <Badge variant="secondary" className="rounded-full px-3 py-1"><Clock3 className="mr-1 size-3.5" /> Your workspace</Badge>
            <div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Resume history</h1><p className="mt-2 text-muted-foreground">Open any previous tailoring session to review its ATS scores, resume files, recommendations, and outreach drafts.</p></div>
          </div>
          <Button render={<Link href="/resume" />}><Sparkles /> Tailor a resume</Button>
        </div>
      )}

      {error && <Alert variant="destructive"><AlertTitle>History could not be loaded</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-32 w-full rounded-xl" />)}</div>
      ) : entries.length > 0 ? (
        <div className="space-y-3">
          {entries.map((entry) => {
            const score = entry.tailoredAtsScore ?? entry.atsScore;
            const summary = entry.jd?.trim() ?? "";
            const historyUrl = `/resume/history/${encodeURIComponent(entry.id ?? "")}`;
            return (
              <Card key={entry.id} className="transition-colors hover:bg-muted/30">
                <CardContent className="flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
                  <Link href={historyUrl} className="flex min-w-0 flex-1 items-start gap-4 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><FileText className="size-5" /></div>
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{entry.fileName || "Resume tailoring session"}</h2><Badge variant={entry.status === "finished" ? "default" : "secondary"}>{entry.status || "Saved"}</Badge></div>
                      <p className="line-clamp-2 text-sm text-muted-foreground">{summary || "No job description was saved for this session."}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(entry.createdAt)}</p>
                    </div>
                  </Link>
                  <div className="flex shrink-0 items-center justify-between gap-4 border-t pt-4 sm:justify-end sm:border-0 sm:pt-0">
                    <div className="text-right"><p className="text-xs text-muted-foreground">Tailored ATS</p><p className="text-xl font-semibold tabular-nums">{typeof score === "number" ? `${score}%` : "—"}</p></div>
                    <Link href={historyUrl} className="flex items-center gap-1 text-sm font-medium text-primary">Review <ArrowRight className="size-4" /></Link>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${entry.fileName || "resume history item"}`}
                      title="Delete history item"
                      disabled={!entry.id || deletingId === entry.id}
                      onClick={() => setResumeToDelete(entry)}
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      {deletingId === entry.id ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : !error ? (
        <Card><CardContent className="py-14"><Empty><EmptyHeader><EmptyMedia variant="icon"><FileText /></EmptyMedia><EmptyTitle>No resume analyses yet</EmptyTitle><EmptyDescription>Your completed tailoring sessions will be saved here so you can review the generated resume and recommendations later.</EmptyDescription></EmptyHeader><Button render={<Link href="/resume" />}>Start your first analysis <ArrowRight /></Button></Empty></CardContent></Card>
      ) : null}

      <AlertDialog open={!!resumeToDelete} onOpenChange={(open) => { if (!open && !deletingId) setResumeToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this resume analysis?</AlertDialogTitle>
            <AlertDialogDescription>
              “{resumeToDelete?.fileName || "Resume tailoring session"}” and its saved tailoring report will be permanently removed from your history. Any interview session linked to it will remain available.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!deletingId}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => { event.preventDefault(); void deleteHistoryEntry(); }}
              disabled={!!deletingId}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deletingId && <LoaderCircle className="animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
