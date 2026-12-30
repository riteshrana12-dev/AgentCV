"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Minus, Scale } from "lucide-react";
import api from "@/config/api";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Evaluation = {
  status?: string;
  overallScore: number | null;
  performanceLevel: string | null;
  assessmentCoverage: number | null;
  dimensionScores?: Record<string, number | null> | null;
};

type HistoryOption = {
  id: string;
  position: string;
  companyName: string | null;
  interviewType: string;
  difficulty: string;
  startedAt: string;
  evaluation: Evaluation | null;
};

type ComparisonRecord = HistoryOption & { evaluation: Evaluation };

function score(value: number | null | undefined) {
  return value == null || !Number.isFinite(value) ? "—" : `${Math.round(value)}`;
}

function Difference({ current, previous }: { current: number | null | undefined; previous: number | null | undefined }) {
  if (current == null || previous == null) return <span className="text-xs text-muted-foreground">Not comparable</span>;
  const delta = Math.round((current - previous) * 10) / 10;
  if (delta === 0) return <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Minus className="size-3" />No change</span>;
  return <span className="inline-flex items-center gap-1 text-xs font-medium">{delta > 0 ? <ArrowUp className="size-3 text-emerald-600" /> : <ArrowDown className="size-3 text-amber-600" />}{delta > 0 ? "+" : ""}{delta} pts</span>;
}

export function InterviewComparison({
  sessionId,
  interviewMode,
  evaluation,
}: {
  sessionId: string;
  interviewMode: "standard" | "adaptive" | "project";
  evaluation: Evaluation;
}) {
  const [options, setOptions] = useState<HistoryOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [comparison, setComparison] = useState<ComparisonRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get(
      `/interview/history?limit=50&status=completed&mode=${encodeURIComponent(interviewMode)}`,
    )
      .then((response) => {
        const rows = Array.isArray(response.data?.data) ? response.data.data as HistoryOption[] : [];
        if (active) setOptions(rows.filter((row) => row.id !== sessionId && row.evaluation?.status === "completed"));
      })
      .catch(() => { if (active) setError("Past evaluation comparisons are temporarily unavailable."); });
    return () => { active = false; };
  }, [interviewMode, sessionId]);

  async function loadComparison(id: string) {
    setSelectedId(id);
    setComparison(null);
    setError("");
    if (!id) return;
    setLoading(true);
    try {
      const response = await api.get(`/interview/history/${encodeURIComponent(id)}`);
      const session = response.data?.data as (HistoryOption & { evaluation?: Evaluation | null }) | undefined;
      if (!session?.evaluation || session.evaluation.status !== "completed") throw new Error("This interview has no completed evaluation to compare.");
      setComparison({ ...session, evaluation: session.evaluation });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this evaluation.");
    } finally {
      setLoading(false);
    }
  }

  const dimensionNames = useMemo(() => Object.keys(evaluation.dimensionScores ?? {}), [evaluation.dimensionScores]);
  const selected = options.find((option) => option.id === selectedId);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Scale className="size-4 text-primary" />Compare with a past interview</CardTitle>
        <CardDescription>Compare this report with another completed {interviewMode} interview. Role, project, difficulty, and interview type can differ.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {options.length ? <Select value={selectedId} onValueChange={(value) => void loadComparison(value ?? "")}>
          <SelectTrigger aria-label="Choose a completed interview to compare"><SelectValue placeholder="Select another completed evaluation" /></SelectTrigger>
          <SelectContent>{options.map((option) => <SelectItem key={option.id} value={option.id}>{option.position} · {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(option.startedAt))}</SelectItem>)}</SelectContent>
        </Select> : <p className="text-sm text-muted-foreground">Complete another evaluated interview to compare performance over time.</p>}
        {error && <p role="status" className="text-sm text-destructive">{error}</p>}
        {loading && <p role="status" className="text-sm text-muted-foreground">Loading the selected report…</p>}
        {comparison && selected && <>
          <div className="grid gap-3 sm:grid-cols-2">
            {[{ title: "This interview", role: "Current", position: "Current", company: null, type: null, difficulty: null, value: evaluation }, { title: comparison.position, role: "Previous", position: comparison.position, company: comparison.companyName, type: comparison.interviewType, difficulty: comparison.difficulty, value: comparison.evaluation }].map((item) => <div key={item.role} className="rounded-xl border p-4">
              <Badge variant="outline">{item.role}</Badge><h3 className="mt-2 font-semibold">{item.position}</h3>
              {item.company && <p className="text-sm text-muted-foreground">{item.company}</p>}
              {item.type && <p className="mt-1 text-xs capitalize text-muted-foreground">{item.type} · {item.difficulty} level</p>}
              <p className="mt-3 text-3xl font-semibold tabular-nums">{score(item.value.overallScore)}<span className="text-sm font-normal text-muted-foreground"> / 100</span></p>
              <p className="mt-1 text-sm capitalize text-muted-foreground">{item.value.performanceLevel?.replaceAll("_", " ") ?? "Not rated"} · {item.value.assessmentCoverage == null ? "coverage unavailable" : `${Math.round(item.value.assessmentCoverage)}% coverage`}</p>
            </div>)}
          </div>
          <div className="interview-comparison-scroll overflow-x-auto rounded-xl border">
            <div className="min-w-[560px] divide-y">
              <div className="interview-comparison-row grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_7rem] gap-3 p-3 text-xs font-semibold text-muted-foreground"><span>Dimension</span><span className="text-center">Current</span><span className="text-center">Previous</span><span className="text-center">Change</span></div>
              {dimensionNames.map((name) => <div key={name} className="interview-comparison-row grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_7rem] items-center gap-3 p-3 text-sm"><span className="min-w-0 break-words capitalize [overflow-wrap:anywhere]">{name.replaceAll(/([a-z])([A-Z])/g, "$1 $2")}</span><span className="text-center tabular-nums">{score(evaluation.dimensionScores?.[name])}</span><span className="text-center tabular-nums">{score(comparison.evaluation.dimensionScores?.[name])}</span><span className="justify-self-center text-center"><Difference current={evaluation.dimensionScores?.[name]} previous={comparison.evaluation.dimensionScores?.[name]} /></span></div>)}
            </div>
          </div>
        </>}
      </CardContent>
    </Card>
  );
}
