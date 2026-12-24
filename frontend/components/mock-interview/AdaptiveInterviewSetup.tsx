"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BrainCircuit, Check, Clock3, LoaderCircle, Sparkles } from "lucide-react";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AdaptiveContext = {
  mode: "adaptive";
  durationMinutes: number;
  learningTrack: string | null;
  sourceInterviewCount: number;
  interviews: Array<{
    interviewId: string;
    position: string;
    interviewType: string;
    difficulty: string;
    overallScore: number | null;
    weaknesses: Array<{ title: string | null; detail: string | null; severity: string | null }>;
    questionEvidence: Array<{ question: string | null; candidateAnswer: string | null; score: number | null; feedback: string | null }>;
  }>;
  roadmaps: Array<{
    id: string;
    title: string;
    status: string;
    goals: Array<{ skill: string; title: string; status: string; steps: Array<{ title: string; status: string }> }>;
  }>;
};

const durations = [10, 15, 20, 25] as const;

export default function AdaptiveInterviewSetup() {
  const router = useRouter();
  const [eligibility, setEligibility] = useState<{
    eligible: boolean;
    eligibleEvaluations: number;
    requiredEvaluations: number;
  } | null>(null);
  const [eligibilityLoading, setEligibilityLoading] = useState(true);
  const [eligibilityError, setEligibilityError] = useState(false);
  const [duration, setDuration] = useState<number>(15);
  const [track, setTrack] = useState("");
  const [context, setContext] = useState<AdaptiveContext | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    api.get("/adaptive-interview/eligibility")
      .then((response) => {
        if (active) setEligibility(response.data?.eligibility ?? null);
      })
      .catch(() => {
        if (active) setEligibilityError(true);
      })
      .finally(() => {
        if (active) setEligibilityLoading(false);
      });

    return () => { active = false; };
  }, []);

  async function prepareContext() {
    if (!eligibility?.eligible) return;
    setLoading(true);
    setError("");
    setContext(null);
    try {
      const response = await api.post("/adaptive-interview/session", {
        durationMinutes: duration,
        ...(track.trim() ? { learningTrack: track.trim() } : {}),
      });
      const nextSessionId = response.data?.sessionId;
      if (typeof nextSessionId !== "string") throw new Error("The server did not create an adaptive interview session.");
      setSessionId(nextSessionId);
      setContext(response.data?.data as AdaptiveContext);
    } catch (cause) {
      const error = cause as { response?: { data?: { message?: string } } };
      setError(error.response?.data?.message ?? "Could not prepare your adaptive practice context.");
    } finally {
      setLoading(false);
    }
  }

  if (eligibilityLoading || eligibilityError || !eligibility?.eligible) {
    const remaining = eligibility
      ? Math.max(0, eligibility.requiredEvaluations - eligibility.eligibleEvaluations)
      : null;

    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <Button variant="ghost" className="mb-5 max-w-full" onClick={() => router.push("/mock-interview")}>
          <ArrowLeft /> Choose interview mode
        </Button>
        <Card className="min-w-0 overflow-hidden border-foreground/20">
          <CardHeader>
            <Badge className="w-fit"><BrainCircuit /> ADAPTIVE PRACTICE</Badge>
            <CardTitle className="text-2xl sm:text-3xl">
              {eligibilityLoading
                ? "Checking your interview history…"
                : eligibilityError
                  ? "We couldn’t check eligibility."
                  : "Adaptive practice is locked for now."}
            </CardTitle>
            <CardDescription className="text-base leading-relaxed">
              {eligibilityLoading
                ? "Checking whether you have enough completed evaluations to unlock adaptive practice."
                : eligibilityError
                ? "Refresh this page to check your evaluated interview history again."
                : remaining === 0
                  ? "Adaptive practice unlocks after three eligible evaluated interviews."
                  : `Complete ${remaining ?? 3} more eligible evaluated interview${remaining === 1 ? "" : "s"} to unlock adaptive practice.`}
            </CardDescription>
          </CardHeader>
          {!eligibilityError && eligibility && (
            <CardContent>
              <Alert>
                <AlertTitle>{eligibility.eligibleEvaluations} of {eligibility.requiredEvaluations} eligible evaluations</AlertTitle>
                <AlertDescription>Only completed interviews with enough answered questions and assessment coverage count toward adaptive practice.</AlertDescription>
              </Alert>
            </CardContent>
          )}
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Button variant="ghost" className="mb-5 max-w-full" onClick={() => router.push("/mock-interview")}>
        <ArrowLeft /> Choose interview mode
      </Button>

      <section className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(280px,.95fr)]">
        <Card className="min-w-0 overflow-hidden border-foreground/20">
          <CardHeader>
            <Badge className="w-fit"><BrainCircuit /> ADAPTIVE PRACTICE</Badge>
            <CardTitle className="text-3xl sm:text-4xl">Practice what you’re still learning.</CardTitle>
            <CardDescription className="max-w-2xl text-base leading-relaxed">
              AgentCV will use your evaluated interviews and roadmap progress to prepare a focused practice context. No resume or job description needed.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid min-w-0 gap-6">
            <fieldset className="min-w-0">
              <legend className="mb-3 flex items-center gap-2 text-sm font-semibold"><Clock3 className="size-4" /> Session length</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {durations.map((value) => (
                  <Button key={value} type="button" variant={duration === value ? "default" : "outline"} className="min-w-0" onClick={() => setDuration(value)}>
                    {value} min {duration === value && <Check />}
                  </Button>
                ))}
              </div>
            </fieldset>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="adaptive-track">Learning track <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Input id="adaptive-track" value={track} onChange={(event) => setTrack(event.target.value)} maxLength={100} placeholder="e.g. Frontend fundamentals" />
              <p className="text-sm text-muted-foreground">Add a track if your past interviews covered unrelated topics. Leave it blank to use your recent history.</p>
            </div>
            {error && <Alert variant="destructive"><AlertTitle>Adaptive practice isn’t ready</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
            <Button size="lg" onClick={prepareContext} disabled={loading} className="w-full sm:w-fit">
              {loading ? <><LoaderCircle className="animate-spin" /> Preparing context…</> : <>Prepare my practice <Sparkles /></>}
            </Button>
          </CardContent>
        </Card>

        <Card className="min-w-0 overflow-hidden bg-muted/40">
          <CardHeader>
            <p className="text-xs font-semibold tracking-[.18em] text-muted-foreground">HOW THIS SESSION IS BUILT</p>
            <CardTitle className="text-2xl">A focused learning check</CardTitle>
            <CardDescription>Past evidence guides the topics. Your answers decide what comes next.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {["Recurring gaps and strengths from evaluated interviews", "Past answers and evaluator feedback for context", "Roadmap topics and progress, checked through questions"].map((item, index) => (
              <div key={item} className="flex min-w-0 gap-3 rounded-xl border bg-background p-3 sm:p-4">
                <Badge variant="outline" className="h-7 min-w-7 justify-center">0{index + 1}</Badge>
                <p className="min-w-0 break-words text-sm leading-relaxed">{item}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      {context && (
        <section className="mt-6 grid min-w-0 gap-4" aria-live="polite">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <Badge className="w-fit">Context ready</Badge>
              <CardTitle className="text-2xl">Your practice focus</CardTitle>
              <CardDescription>
                Built from {context.sourceInterviewCount} evaluated interviews · {context.durationMinutes} minutes
                {context.learningTrack ? ` · ${context.learningTrack}` : " · recent history"}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid min-w-0 gap-4 md:grid-cols-2">
              {context.interviews.map((interview) => (
                <article key={interview.interviewId} className="min-w-0 rounded-xl border bg-card p-4">
                  <h3 className="break-words font-semibold">{interview.position}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{interview.interviewType} · {interview.difficulty}{interview.overallScore !== null ? ` · score ${Math.round(interview.overallScore)}` : ""}</p>
                  {interview.weaknesses.length > 0 && <div className="mt-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Areas to revisit</p><ul className="mt-1 list-inside list-disc space-y-1 text-sm">{interview.weaknesses.slice(0, 3).map((weakness, index) => <li key={`${weakness.title}-${index}`} className="break-words">{weakness.title ?? weakness.detail ?? "Previous learning gap"}</li>)}</ul></div>}
                  {interview.questionEvidence.length > 0 && <p className="mt-3 line-clamp-3 break-words text-sm text-muted-foreground">Previous answer evidence: {interview.questionEvidence[0]?.feedback ?? interview.questionEvidence[0]?.question}</p>}
                </article>
              ))}
            </CardContent>
          </Card>
          {context.roadmaps.length > 0 && <Card className="min-w-0 overflow-hidden"><CardHeader><CardTitle className="text-xl">Roadmap progress included</CardTitle><CardDescription>Completed steps are treated as topics to reassess, not proof of mastery.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">{context.roadmaps.map((roadmap) => <div key={roadmap.id} className="min-w-0 rounded-xl border p-4"><p className="break-words font-semibold">{roadmap.title}</p><p className="mt-2 text-sm text-muted-foreground">{roadmap.goals.length} learning goals · {roadmap.goals.reduce((sum, goal) => sum + goal.steps.length, 0)} steps</p></div>)}</CardContent></Card>}
          <Alert><AlertTitle>Your adaptive practice is ready</AlertTitle><AlertDescription>The session is prepared from your saved interview evidence and roadmap progress. Start when you’re ready.</AlertDescription></Alert>
          {sessionId && <Button size="lg" className="w-full sm:w-fit" onClick={() => { sessionStorage.setItem("agentcv:interview-ready-session", sessionId); router.push(`/mock-interview/interview/${sessionId}`); }}>Start adaptive interview <Sparkles /></Button>}
        </section>
      )}
    </main>
  );
}
