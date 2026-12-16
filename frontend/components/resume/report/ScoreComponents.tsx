import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AlertCircle, Check, Search, Target } from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { ChartConfig } from "@/components/ui/chart";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { asRecord, asString, asStringList, type JsonRecord, type ResumeResult } from "@/types/resume";
import { stringEntries, titleCase } from "./utils";

const chartConfig = {
  original: { label: "Original", color: "var(--chart-2)" },
  tailored: { label: "Tailored", color: "var(--chart-1)" },
} satisfies ChartConfig;

export function ScoreCard({ label, score, tone }: { label: string; score: number | undefined; tone: "muted" | "primary" }) {
  const reduceMotion = useReducedMotion();
  const normalizedScore = score === undefined ? undefined : Math.max(0, Math.min(100, score));
  const circumference = 2 * Math.PI * 40;
  return (
    <Card className={`resume-studio-score-card gap-3 py-5 ${tone === "primary" ? "is-tailored" : "is-original"}`}>
      <CardHeader className="flex-row items-center justify-between gap-4 px-5">
        <div><CardDescription>{label}</CardDescription><CardTitle className="mt-2 font-mono text-4xl tabular-nums">{score === undefined ? "—" : `${Math.round(score)}%`}</CardTitle></div>
        <svg className="resume-studio-score-ring" viewBox="0 0 100 100" role="img" aria-label={score === undefined ? `${label} unavailable` : `${label}: ${Math.round(score)} percent`}>
          <circle className="resume-studio-score-track" cx="50" cy="50" r="40" fill="none" strokeWidth="8" />
          <motion.circle className="resume-studio-score-value" cx="50" cy="50" r="40" fill="none" strokeWidth="8" strokeLinecap="round" transform="rotate(-90 50 50)" strokeDasharray={circumference} initial={reduceMotion ? false : { strokeDashoffset: circumference }} animate={{ strokeDashoffset: normalizedScore === undefined ? circumference : circumference * (1 - normalizedScore / 100) }} transition={{ duration: reduceMotion ? 0 : 0.8, ease: "easeOut" }} />
        </svg>
      </CardHeader>
      <CardContent className="px-5"><p className="resume-studio-score-caption">AgentCV estimate · out of 100</p></CardContent>
    </Card>
  );
}

export function ScoreBreakdown({ analysis }: { analysis: JsonRecord }) {
  const before = stringEntries(analysis.score_breakdown);
  const after = asRecord(analysis.tailored_score_breakdown);
  const data = before.map(([key, score]) => ({ category: titleCase(key), original: score, tailored: typeof after[key] === "number" ? after[key] as number : undefined }));
  if (!data.length) return <Empty className="min-h-56 border-0"><EmptyHeader><EmptyMedia variant="icon"><Target /></EmptyMedia><EmptyTitle>Score breakdown is not available</EmptyTitle><EmptyDescription>This report did not include category-level ATS scores.</EmptyDescription></EmptyHeader></Empty>;
  return <ChartContainer config={chartConfig} className="h-[280px] w-full"><BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}><CartesianGrid horizontal={false} /><XAxis type="number" domain={[0, 100]} hide /><YAxis type="category" dataKey="category" width={140} tickLine={false} axisLine={false} /><ChartTooltip cursor={false} content={<ChartTooltipContent />} /><Bar dataKey="original" fill="var(--color-original)" radius={4} /><Bar dataKey="tailored" fill="var(--color-tailored)" radius={4} /></BarChart></ChartContainer>;
}

export function SkillsPanel({ result }: { result: ResumeResult }) {
  const [filter, setFilter] = useState("");
  const analysis = result.analysis;
  const suggestion = result.suggestion;
  const matched = asStringList(analysis.matched_skills ?? suggestion.matchedSkills);
  const missing = asRecord(analysis.missing_skills ?? suggestion.missingSkills);
  const missingSkills = asStringList(missing.truly_missing);
  const partial = Array.isArray(missing.partially_supported) ? missing.partially_supported.map(asRecord) : [];
  const term = filter.trim().toLowerCase();
  const matchedFiltered = matched.filter((skill) => skill.toLowerCase().includes(term));
  const missingFiltered = missingSkills.filter((skill) => skill.toLowerCase().includes(term));
  const partialFiltered = partial.filter((item) => [asString(item.skill), asString(item.related_experience), asString(item.gap)].some((value) => value.toLowerCase().includes(term)));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="col-span-full flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"><div><p className="resume-studio-eyebrow">RELATIVE TO THIS JOB DESCRIPTION</p><h3 className="text-lg font-semibold">Skills and evidence</h3></div><label className="resume-studio-skill-search"><Search aria-hidden="true" /><Input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter skills" aria-label="Filter skills" /></label></div>
      <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Check className="size-4 text-emerald-600" />Matched skills</CardTitle><CardDescription>Skills found in your resume evidence that align with this role.</CardDescription></CardHeader><CardContent className="flex flex-wrap gap-2">{matchedFiltered.length ? matchedFiltered.map((skill) => <Badge key={skill} variant="secondary" className="resume-studio-skill-chip rounded-full px-3 py-1">{skill}</Badge>) : <p className="text-sm text-muted-foreground">{matched.length ? "No matched skills match this filter." : "No matched skills were returned."}</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><AlertCircle className="size-4 text-amber-600" />Skills to strengthen</CardTitle><CardDescription>Gaps in the resume evidence compared with this job description.</CardDescription></CardHeader><CardContent className="space-y-4">
        {missingFiltered.length ? <div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Not found in resume evidence</p><div className="flex flex-wrap gap-2">{missingFiltered.map((skill) => <Badge key={skill} variant="outline" className="resume-studio-missing-chip">{skill}</Badge>)}</div></div> : null}
        {partialFiltered.map((item, index) => <div key={`${asString(item.skill)}-${index}`} className="rounded-lg border p-3 text-sm"><p className="font-medium">{asString(item.skill)}</p><p className="mt-1 text-muted-foreground">Related experience: {asString(item.related_experience)}</p>{asString(item.gap) && <p className="mt-1 text-amber-700 dark:text-[#ffad85]">Remaining gap: {asString(item.gap)}</p>}</div>)}
        {!missingFiltered.length && !partialFiltered.length && <p className="text-sm text-muted-foreground">{missingSkills.length || partial.length ? "No gaps match this filter." : "No skill gaps were returned."}</p>}
      </CardContent></Card>
    </div>
  );
}
