"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock3, FileText, Sparkles } from "lucide-react";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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

export function ResumeHistoryList() {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-3">
          <Badge variant="secondary" className="rounded-full px-3 py-1"><Clock3 className="mr-1 size-3.5" /> Your workspace</Badge>
          <div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Resume history</h1><p className="mt-2 text-muted-foreground">Open any previous tailoring session to review its ATS scores, resume files, recommendations, and outreach drafts.</p></div>
        </div>
        <Button render={<Link href="/resume" />}><Sparkles /> Tailor a resume</Button>
      </div>

      {error && <Alert variant="destructive"><AlertTitle>History could not be loaded</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-32 w-full rounded-xl" />)}</div>
      ) : entries.length > 0 ? (
        <div className="space-y-3">
          {entries.map((entry) => {
            const score = entry.tailoredAtsScore ?? entry.atsScore;
            const summary = entry.jd?.trim() ?? "";
            return (
              <Link key={entry.id} href={`/resume/history/${encodeURIComponent(entry.id ?? "")}`} className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Card className="transition-colors hover:bg-muted/30">
                  <CardContent className="flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
                    <div className="flex min-w-0 items-start gap-4">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><FileText className="size-5" /></div>
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{entry.fileName || "Resume tailoring session"}</h2><Badge variant={entry.status === "finished" ? "default" : "secondary"}>{entry.status || "Saved"}</Badge></div>
                        <p className="line-clamp-2 text-sm text-muted-foreground">{summary || "No job description was saved for this session."}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(entry.createdAt)}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center justify-between gap-5 border-t pt-4 sm:border-0 sm:pt-0">
                      <div className="text-right"><p className="text-xs text-muted-foreground">Tailored ATS</p><p className="text-xl font-semibold tabular-nums">{typeof score === "number" ? `${score}%` : "—"}</p></div>
                      <span className="flex items-center gap-1 text-sm font-medium text-primary">Review <ArrowRight className="size-4" /></span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      ) : !error ? (
        <Card><CardContent className="py-14"><Empty><EmptyHeader><EmptyMedia variant="icon"><FileText /></EmptyMedia><EmptyTitle>No resume analyses yet</EmptyTitle><EmptyDescription>Your completed tailoring sessions will be saved here so you can review the generated resume and recommendations later.</EmptyDescription></EmptyHeader><Button render={<Link href="/resume" />}>Start your first analysis <ArrowRight /></Button></Empty></CardContent></Card>
      ) : null}
    </div>
  );
}
