import {
  AlertCircle,
  Check,
  Target,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import type { ChartConfig } from "@/components/ui/chart";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { asRecord, asString, asStringList, type JsonRecord, type ResumeResult } from "@/types/resume";
import { stringEntries, titleCase } from "./utils";

const chartConfig = {
  original: { label: "Original", color: "var(--chart-2)" },
  tailored: { label: "Tailored", color: "var(--chart-1)" },
} satisfies ChartConfig;

export function ScoreCard({
  label,
  score,
  tone,
}: {
  label: string;
  score: number | undefined;
  tone: "muted" | "primary";
}) {
  return (
    <Card className="gap-3 py-5">
      <CardHeader className="px-5">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-4xl tabular-nums">
          {score === undefined ? "—" : `${Math.round(score)}%`}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5">
        <Progress value={score === undefined ? 0 : Math.max(0, Math.min(100, score))} className={tone === "primary" ? "[&_[data-slot=progress-indicator]]:bg-primary" : "[&_[data-slot=progress-indicator]]:bg-muted-foreground/50"} aria-label={`${label} ATS score`} />
      </CardContent>
    </Card>
  );
}

export function ScoreBreakdown({ analysis }: { analysis: JsonRecord }) {
  const before = stringEntries(analysis.score_breakdown);
  const after = asRecord(analysis.tailored_score_breakdown);
  const data = before.map(([key, score]) => ({
    category: titleCase(key),
    original: score,
    tailored: typeof after[key] === "number" ? (after[key] as number) : score,
  }));

  if (!data.length) {
    return (
      <Empty className="min-h-56 border-0">
        <EmptyHeader>
          <EmptyMedia variant="icon"><Target /></EmptyMedia>
          <EmptyTitle>Score breakdown is not available</EmptyTitle>
          <EmptyDescription>This report did not include category-level ATS scores.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <ChartContainer config={chartConfig} className="h-[280px] w-full">
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" domain={[0, 100]} hide />
        <YAxis type="category" dataKey="category" width={140} tickLine={false} axisLine={false} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <Bar dataKey="original" fill="var(--color-original)" radius={4} />
        <Bar dataKey="tailored" fill="var(--color-tailored)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}

export function SkillsPanel({ result }: { result: ResumeResult }) {
  const analysis = result.analysis;
  const suggestion = result.suggestion;
  const matched = asStringList(analysis.matched_skills ?? suggestion.matchedSkills);
  const missing = asRecord(analysis.missing_skills ?? suggestion.missingSkills);
  const missingSkills = asStringList(missing.truly_missing);
  const partial = Array.isArray(missing.partially_supported) ? missing.partially_supported.map(asRecord) : [];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Check className="size-4 text-emerald-600" />Matched skills</CardTitle>
          <CardDescription>Skills found in your experience that align with this role.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {matched.length ? matched.map((skill) => <Badge key={skill} variant="secondary" className="rounded-full px-3 py-1">{skill}</Badge>) : <p className="text-sm text-muted-foreground">No matched skills were returned.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><AlertCircle className="size-4 text-amber-600" />Skills to strengthen</CardTitle>
          <CardDescription>Gaps in the resume evidence compared with the job description.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {missingSkills.length ? <div className="flex flex-wrap gap-2">{missingSkills.map((skill) => <Badge key={skill} variant="outline">{skill}</Badge>)}</div> : null}
          {partial.map((item, index) => (
            <div key={`${asString(item.skill)}-${index}`} className="rounded-lg border p-3 text-sm">
              <p className="font-medium">{asString(item.skill)}</p>
              <p className="mt-1 text-muted-foreground">{asString(item.related_experience)}</p>
              {asString(item.gap) && <p className="mt-1 text-amber-700">Gap: {asString(item.gap)}</p>}
            </div>
          ))}
          {!missingSkills.length && !partial.length && <p className="text-sm text-muted-foreground">No skill gaps were returned.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
