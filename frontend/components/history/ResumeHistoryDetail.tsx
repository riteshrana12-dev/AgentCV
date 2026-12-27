"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ResumeReport } from "@/components/resume/ResumeReport";
import { normalizeResumeResult, type ResumeResult } from "@/types/resume";

export function ResumeHistoryDetail() {
  const params = useParams<{ resumeId: string }>();
  const router = useRouter();
  const [result, setResult] = useState<ResumeResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get(`/resume/history/${encodeURIComponent(params.resumeId)}`)
      .then((response) => { if (active) setResult(normalizeResumeResult(response.data?.data)); })
      .catch((cause) => {
        if (active) setError((cause as { response?: { data?: { message?: string } } }).response?.data?.message ?? "Could not load this saved analysis.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [params.resumeId]);

  if (loading) return <div className="mx-auto max-w-7xl space-y-5"><Skeleton className="h-10 w-64" /><Skeleton className="h-48 w-full" /><Skeleton className="h-[32rem] w-full" /></div>;
  if (error || !result) {
    const unavailableMessage = /not found|could not be found/i.test(error)
      ? "This saved analysis is no longer available. It may have expired under the 15-day retention policy or been deleted."
      : error || "This saved resume analysis could not be found.";
    return <div className="mx-auto max-w-3xl space-y-5"><Button variant="ghost" render={<Link href="/history" />}><ArrowLeft /> History</Button><Alert><AlertTitle>Analysis unavailable</AlertTitle><AlertDescription>{unavailableMessage}</AlertDescription></Alert></div>;
  }

  if (result.status !== "finished") {
    return <div className="mx-auto max-w-3xl space-y-5"><Button variant="ghost" render={<Link href="/history" />}><ArrowLeft /> History</Button><Card><CardContent className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center"><LoaderCircle className="size-5 animate-spin text-primary" /><div className="flex-1"><p className="font-medium">This analysis is still processing</p><p className="text-sm text-muted-foreground">Follow its live worker stages and reconnect after a refresh in the resume workspace.</p></div><Button render={<Link href={`/resume?analysisId=${encodeURIComponent(result.id ?? params.resumeId)}`} />}>Track analysis <ArrowLeft className="rotate-180" /></Button></CardContent></Card></div>;
  }

  return <ResumeReport result={result} mode="history" onStartOver={() => router.push("/history")} />;
}
