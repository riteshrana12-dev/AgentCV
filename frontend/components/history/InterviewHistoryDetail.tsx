"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Building2, CalendarDays, Clock3, Mic2, UserRound } from "lucide-react";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";

type Turn = { idx: number; role: "agent" | "user"; text: string; wasInterrupted: boolean; createdAt: string };
type InterviewDetails = {
  id: string;
  companyName: string | null;
  position: string;
  difficulty: string;
  jd: string;
  interviewType: string;
  focusAreas: string | null;
  status: string;
  duration: number;
  startedAt: string;
  endedAt: string;
  turns: Turn[];
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Date unavailable"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(date);
}

export function InterviewHistoryDetail() {
  const params = useParams();
  const sessionId = params.sessionId as string;
  const [interview, setInterview] = useState<InterviewDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get(`/interview/history/${encodeURIComponent(sessionId)}`)
      .then((response) => { if (active) setInterview(response.data?.data ?? null); })
      .catch((cause) => {
        if (active) {
          setError((cause as { response?: { data?: { message?: string } } }).response?.data?.message ?? "This interview could not be loaded.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [sessionId]);

  if (loading) {
    return <div className="mx-auto max-w-5xl space-y-4"><Skeleton className="h-10 w-40" /><Skeleton className="h-36 w-full rounded-2xl" /><Skeleton className="h-[28rem] w-full rounded-2xl" /></div>;
  }

  if (error || !interview) {
    return (
      <div className="mx-auto max-w-5xl space-y-5">
        <Button variant="ghost" render={<Link href="/history" />}><ArrowLeft /> History</Button>
        <Alert variant="destructive"><AlertTitle>Interview unavailable</AlertTitle><AlertDescription>{error || "This interview session could not be found."}</AlertDescription></Alert>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Button variant="ghost" render={<Link href="/history" />}><ArrowLeft /> Back to history</Button>
      <Card>
        <CardHeader className="border-b bg-gradient-to-br from-primary/[0.06] to-card">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="space-y-2">
              <Badge variant="secondary" className="rounded-full"><Mic2 className="mr-1 size-3.5" /> Interview session</Badge>
              <CardTitle className="text-2xl">{interview.position}</CardTitle>
              <CardDescription className="flex flex-wrap gap-x-4 gap-y-1">
                {interview.companyName && <span className="inline-flex items-center gap-1.5"><Building2 className="size-3.5" />{interview.companyName}</span>}
                <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-3.5" />{formatDate(interview.startedAt)}</span>
              </CardDescription>
            </div>
            <Badge variant={interview.status === "completed" ? "default" : "outline"}>{interview.status.replaceAll("_", " ")}</Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-3">
          <div className="rounded-xl border bg-muted/20 p-4"><p className="text-xs text-muted-foreground">Interview style</p><p className="mt-1 font-medium capitalize">{interview.interviewType}</p></div>
          <div className="rounded-xl border bg-muted/20 p-4"><p className="text-xs text-muted-foreground">Level</p><p className="mt-1 font-medium capitalize">{interview.difficulty}</p></div>
          <div className="rounded-xl border bg-muted/20 p-4"><p className="text-xs text-muted-foreground">Selected duration</p><p className="mt-1 inline-flex items-center gap-1.5 font-medium"><Clock3 className="size-4 text-muted-foreground" />{interview.duration} minutes</p></div>
          {interview.focusAreas && <div className="sm:col-span-3"><p className="text-xs text-muted-foreground">Focus areas</p><p className="mt-1 text-sm leading-6">{interview.focusAreas}</p></div>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Conversation transcript</CardTitle><CardDescription>{interview.turns.length} saved turns from this session.</CardDescription></CardHeader>
        <CardContent>
          {interview.turns.length ? (
            <ScrollArea className="h-[min(65vh,700px)] rounded-xl border bg-muted/10 p-4 sm:p-5">
              <div className="space-y-5">
                {interview.turns.map((turn) => {
                  const isCandidate = turn.role === "user";
                  return (
                    <div key={turn.idx} className="flex items-start gap-3">
                      <Avatar className="mt-0.5"><AvatarFallback>{isCandidate ? <UserRound className="size-4" /> : <Mic2 className="size-4" />}</AvatarFallback></Avatar>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium">{isCandidate ? "You" : "AI interviewer"}</p>{turn.wasInterrupted && <Badge variant="outline">Interrupted</Badge>}</div>
                        <div className="rounded-2xl rounded-tl-sm border bg-background p-4 text-sm leading-6 shadow-sm">{turn.text}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          ) : (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No transcript turns were saved for this interview.</div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
