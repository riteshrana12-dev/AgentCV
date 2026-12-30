"use client";

import { useMemo, useState } from "react";
import { ExternalLink, LoaderCircle, Map as MapIcon, Search } from "lucide-react";
import {
  Award,
  BookOpenCheck,
  BriefcaseBusiness,
  Check,
  MessageSquareText,
  Mic2,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Tooltip } from "recharts";
import { motion, useReducedMotion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Score = number | null;
type TurnReferences = number[];
export type InterviewTurnSummary = { idx: number; role: "agent" | "user"; text: string; wasInterrupted?: boolean };

export type EvaluationQuestion = {
  turnIndex?: number;
  answerTurnIndex?: number | null;
  question: string;
  questionType: string;
  answered: boolean;
  score: Score;
  evidence?: string | null;
  feedback: string;
  idealAnswerPoints: string[];
};

type CompetencyEvaluation = {
  competency: string;
  score: Score;
  evidenceTurns: TurnReferences;
  summary: string;
};

type CommunicationAnalysis = {
  clarity: Score;
  structure: Score;
  conciseness: Score;
  notes: string;
};

type Strength = { title: string; detail: string; evidenceTurns: TurnReferences };
type Weakness = {
  title: string;
  detail: string;
  evidenceTurns: TurnReferences;
  severity: "low" | "medium" | "high";
};

type SpeechAnalytics = {
  fillerWordCount: number | null;
  averageAnswerWords: number | null;
  hedgingInstances: number | null;
  notes: string;
};

type JobAlignmentAnalysis = {
  coverage: Score;
  matchedRequirements: string[];
  missingRequirements: string[];
  notAssessed: string[];
  summary: string;
};

type ResumeClaimEvaluation = {
  claim: string;
  status: string;
  evidenceTurns: TurnReferences;
  note: string;
};

type TypeSpecificAnalysis = {
  behavioralAnalysis: Record<string, unknown> | null;
  systemDesignAnalysis: Record<string, unknown> | null;
};

type Recommendation = { skill: string; priority: string; action: string };
type Recommendations = {
  roadmap: Recommendation[];
  practiceQuestions: string[];
  nextSteps: string[];
};

type AdaptiveProgressItem = {
  competency: string;
  status: "improved" | "persistent_gap" | "new_gap" | "demonstrated_strength" | "unassessed";
  previousScore: Score;
  currentScore: Score;
  previousEvidence: string[];
  currentEvidenceTurns: TurnReferences;
  rationale: string;
};

type AdaptiveProgressAnalysis = {
  summary: string;
  comparisons: AdaptiveProgressItem[];
  limitations: string[];
};

export type InterviewEvaluation = {
  expiresAt?: string;
  status: "queued" | "processing" | "completed" | "failed" | "cancelled";
  overallScore: Score;
  performanceLevel: string | null;
  executiveSummary: string | null;
  assessmentCoverage: Score;
  dimensionScores?: Record<string, Score> | null;
  totalQuestions?: number | null;
  answeredQuestions?: number | null;
  questionEvaluations?: EvaluationQuestion[] | null;
  competencyEvaluations?: CompetencyEvaluation[] | null;
  communicationAnalysis?: CommunicationAnalysis | null;
  strengths?: Strength[] | null;
  weaknesses?: Weakness[] | null;
  speechAnalytics?: SpeechAnalytics | null;
  jobAlignmentScore?: Score;
  jobAlignmentAnalysis?: JobAlignmentAnalysis | null;
  resumeClaimEvaluations?: ResumeClaimEvaluation[] | null;
  typeSpecificAnalysis?: TypeSpecificAnalysis | null;
  recommendations?: Recommendations | null;
  adaptiveProgress?: AdaptiveProgressAnalysis | null;
  errorMessage?: string | null;
};

type ProjectReportContext = {
  owner: string;
  name: string;
  description: string;
  url: string;
  language: string | null;
  topics: string[];
};

function formatLabel(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

function ScoreValue({ value }: { value: Score }) {
  return <span className="interview-score-value shrink-0 whitespace-nowrap font-semibold tabular-nums">{value == null ? "Not scored" : `${Math.round(value)}/100`}</span>;
}

function ScoreGrid({ title, scores }: { title: string; scores: Record<string, Score> | null | undefined }) {
  const entries = Object.entries(scores ?? {}).filter(([, value]) => value != null);
  if (!entries.length) return null;
  return (
    <section>
      {title && <h3 className="mb-3 font-medium">{title}</h3>}
      <div className="grid min-w-0 gap-2">
        {entries.map(([name, value]) => (
          <div key={name} className="flex min-w-0 flex-col items-start justify-between gap-2 rounded-lg border p-3 sm:flex-row sm:items-center">
            <span className="min-w-0 break-words text-sm [overflow-wrap:anywhere]">{formatLabel(name)}</span>
            <ScoreValue value={value} />
          </div>
        ))}
      </div>
    </section>
  );
}

function TurnEvidence({ turns }: { turns: TurnReferences }) {
  if (!turns?.length) return null;
  return <p className="interview-evidence mt-2 text-xs">Evidence from {turns.map((turn, index) => <span key={turn}>{index > 0 ? ", " : ""}<a className="font-semibold underline underline-offset-2" href={`#transcript-turn-${turn}`}>answer turn {turn}</a></span>)}</p>;
}

function BulletList({ items, emptyLabel }: { items: string[]; emptyLabel: string }) {
  if (!items?.length) return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  return <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6">{items.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul>;
}

function OverallScoreRing({ value }: { value: Score }) {
  const reduceMotion = useReducedMotion();
  const radius = 37;
  const circumference = 2 * Math.PI * radius;
  const normalizedValue = value == null ? 0 : Math.max(0, Math.min(100, value));
  return <div className="relative size-24" role="img" aria-label={value == null ? "Overall score unavailable" : `Overall score ${Math.round(value)} out of 100`}>
    <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
      <circle cx="50" cy="50" r={radius} fill="none" stroke="currentColor" strokeOpacity=".14" strokeWidth="8" />
      <motion.circle cx="50" cy="50" r={radius} fill="none" stroke="var(--primary)" strokeWidth="8" strokeLinecap="round" strokeDasharray={circumference} initial={reduceMotion ? false : { strokeDashoffset: circumference }} animate={{ strokeDashoffset: circumference * (1 - normalizedValue / 100) }} transition={{ duration: reduceMotion ? 0 : 0.8, ease: "easeOut" }} />
    </svg>
    <span className="absolute inset-0 flex items-center justify-center font-mono text-xl font-bold tabular-nums">{value == null ? "—" : Math.round(value)}</span>
  </div>;
}

function TypeAnalysisCard({ title, value }: { title: string; value: Record<string, unknown> | null | undefined }) {
  if (!value) return null;
  const scores = Object.fromEntries(
    Object.entries(value).filter(([, item]) => typeof item === "number"),
  ) as Record<string, number>;
  const notes = typeof value.notes === "string" ? value.notes : "";
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent className="min-w-0 space-y-3">
        {Object.keys(scores).length > 0 && <ScoreGrid title="" scores={scores} />}
        {notes && <p className="text-sm leading-6 text-muted-foreground">{notes}</p>}
      </CardContent>
    </Card>
  );
}

export function InterviewEvaluationReport({
  evaluation,
  turns = [],
  interviewMode = "standard",
  projectContext,
  onBuildRoadmap,
  isBuildingRoadmap = false,
  canBuildRoadmap = true,
}: {
  evaluation: InterviewEvaluation;
  turns?: InterviewTurnSummary[];
  interviewMode?: "standard" | "adaptive" | "project";
  projectContext?: ProjectReportContext | null;
  onBuildRoadmap?: () => void;
  isBuildingRoadmap?: boolean;
  canBuildRoadmap?: boolean;
}) {
  const [questionSearch, setQuestionSearch] = useState("");
  const [activeSection, setActiveSection] = useState("overview");
  const turnsByIndex = useMemo(() => new Map(turns.map((turn) => [turn.idx, turn])), [turns]);
  const communication = evaluation.communicationAnalysis;
  const speech = evaluation.speechAnalytics;
  const alignment = evaluation.jobAlignmentAnalysis;
  const recommendations = evaluation.recommendations;
  const typeAnalysis = evaluation.typeSpecificAnalysis;
  const sections = ["overview", "questions", "competencies", "communication"];
  if (alignment || evaluation.jobAlignmentScore != null) sections.push("alignment");
  sections.push("roadmap");
  if (evaluation.adaptiveProgress) sections.splice(4, 0, "progress");
  const filteredQuestions = (evaluation.questionEvaluations ?? []).filter((item) =>
    `${item.question} ${item.feedback} ${item.questionType}`.toLowerCase().includes(questionSearch.trim().toLowerCase()),
  );
  const radarData = Object.entries(evaluation.dimensionScores ?? {}).filter(([, value]) => value != null).map(([dimension, value]) => ({ dimension: formatLabel(dimension), score: value as number }));

  return (
    <div className="space-y-6">
      <nav aria-label="Evaluation report sections" className="sticky top-2 z-10 flex w-full gap-1 overflow-x-auto rounded-xl border bg-background/95 p-1 backdrop-blur">
        {sections.map((section) => <button key={section} type="button" aria-pressed={activeSection === section} onClick={() => setActiveSection(section)} className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium capitalize transition-colors ${activeSection === section ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{section === "progress" ? "Learning progress" : section}</button>)}
      </nav>
      <div hidden={activeSection !== "overview"} className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex items-center justify-between gap-2 rounded-xl border bg-primary/[0.04] p-4">
          <div><p className="text-xs text-muted-foreground">Overall score</p><p className="mt-1 text-xs text-muted-foreground">out of 100</p></div>
          <OverallScoreRing value={evaluation.overallScore} />
        </div>
        <div className="rounded-xl border p-4">
          <p className="text-xs text-muted-foreground">Performance level</p>
          <p className="mt-2 inline-flex items-center gap-2 font-semibold capitalize"><Award className="size-4 text-primary" />{evaluation.performanceLevel?.replaceAll("_", " ") ?? "Insufficient data"}</p>
        </div>
        <div className="rounded-xl border p-4">
          <p className="text-xs text-muted-foreground">Assessment coverage</p>
          <p className="mt-2 text-xl font-semibold">{evaluation.assessmentCoverage == null ? "—" : `${Math.round(evaluation.assessmentCoverage)}%`}</p>
        </div>
        <div className="rounded-xl border p-4">
          <p className="text-xs text-muted-foreground">Questions answered</p>
          <p className="mt-2 text-xl font-semibold">{evaluation.answeredQuestions ?? 0}<span className="text-sm font-normal text-muted-foreground"> / {evaluation.totalQuestions ?? 0}</span></p>
        </div>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">Assessment coverage shows how many substantive questions had enough saved evidence to score. It is separate from performance; low coverage means the report is based on limited evidence.</p>

      {evaluation.executiveSummary && (
        <div className="rounded-xl border bg-muted/20 p-5">
          <h3 className="font-medium">Executive summary</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{evaluation.executiveSummary}</p>
        </div>
      )}

      {interviewMode === "project" && projectContext && (
        <Card>
          <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="text-base">Project discussed</CardTitle>
              <CardDescription>
                This report assesses your answers about the repository you selected.
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" render={<a href={projectContext.url} target="_blank" rel="noreferrer" />}>
              Open repository <ExternalLink />
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="break-words font-semibold">{projectContext.owner}/{projectContext.name}</p>
            <p className="text-sm leading-6 text-muted-foreground">
              {projectContext.description || "No repository description was provided."}
            </p>
            <div className="flex flex-wrap gap-2">
              {projectContext.language && <Badge variant="secondary">{projectContext.language}</Badge>}
              {projectContext.topics.map((topic) => <Badge key={topic} variant="outline">{topic}</Badge>)}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle className="text-base">Core skill breakdown</CardTitle><CardDescription>Dimension scores use the evaluator&apos;s existing weighted assessment.</CardDescription></CardHeader><CardContent><ScoreGrid title="" scores={evaluation.dimensionScores} /></CardContent></Card>
        {radarData.length >= 3 ? (
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="text-base">Skill profile</CardTitle>
            </CardHeader>
            <CardContent className="h-[22rem] min-w-0 overflow-visible px-2 pb-4 sm:h-[25rem] sm:px-5">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart
                  data={radarData}
                  outerRadius="68%"
                  margin={{ top: 20, right: 32, bottom: 20, left: 32 }}
                >
                  <PolarGrid />
                  <PolarAngleAxis
                    dataKey="dimension"
                    tick={{ fontSize: 11, fill: "var(--foreground)" }}
                  />
                  <PolarRadiusAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  />
                  <Radar
                    dataKey="score"
                    stroke="var(--primary)"
                    fill="var(--primary)"
                    fillOpacity={0.22}
                  />
                  <Tooltip
                    formatter={(value) => [`${value}/100`, "Score"]}
                    contentStyle={{
                      backgroundColor: "var(--popover)",
                      borderColor: "var(--border)",
                      borderRadius: "10px",
                      color: "var(--popover-foreground)",
                      boxShadow: "3px 3px 0 var(--foreground)",
                    }}
                    labelStyle={{ color: "var(--popover-foreground)" }}
                    itemStyle={{ color: "var(--popover-foreground)" }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        ) : null}
      </div>
      </div>

      <div hidden={activeSection !== "questions"} className="space-y-4">
      {!!evaluation.questionEvaluations?.length && (
        <section className="space-y-3">
          <div className="flex items-center gap-2"><MessageSquareText className="size-4 text-primary" /><h3 className="font-medium">Question-by-question feedback</h3></div>
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={questionSearch} onChange={(event) => setQuestionSearch(event.target.value)} placeholder="Search questions or feedback" className="pl-9" /></div>
          {filteredQuestions.map((item, index) => {
            const answer = item.answerTurnIndex == null ? undefined : turnsByIndex.get(item.answerTurnIndex);
            const validAnswer = answer?.role === "user" && (item.turnIndex == null || answer.idx > item.turnIndex) ? answer : undefined;
            const validEvidence = item.evidence && validAnswer?.text.toLowerCase().includes(item.evidence.toLowerCase()) ? item.evidence : null;
            return (
            <Card key={`${item.question}-${index}`}>
              <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <Badge variant="outline" className="mb-2 capitalize">{formatLabel(item.questionType)}</Badge>
                  <CardTitle className="text-base">{item.question}</CardTitle>
                  {(item.turnIndex != null || item.answerTurnIndex != null) && (
                    <CardDescription className="mt-1">
                      {item.turnIndex != null ? `Question turn ${item.turnIndex}` : ""}
                      {item.turnIndex != null && item.answerTurnIndex != null ? " · " : ""}
                      {item.answerTurnIndex != null ? `Answer turn ${item.answerTurnIndex}` : ""}
                    </CardDescription>
                  )}
                </div>
                <Badge variant={item.answered ? "secondary" : "outline"}>
                  {item.score == null ? (item.answered ? "Answered · not scored" : "Unanswered") : `${Math.round(item.score)}/100`}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="rounded-lg bg-muted/30 p-3"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Candidate answer</p><p className="whitespace-pre-wrap text-sm leading-6">{validAnswer?.text ?? (item.answered ? "The saved answer could not be matched to this question." : "No candidate answer was saved for this question.")}</p>{validAnswer?.wasInterrupted && <Badge className="mt-2" variant="outline">Interrupted answer</Badge>}</div>
                <p className="text-sm leading-6 text-muted-foreground">{item.feedback}</p>
                {validEvidence && <blockquote className="border-l-2 pl-3 text-sm italic text-muted-foreground">“{validEvidence}” <a href={`#transcript-turn-${validAnswer!.idx}`} className="ml-2 not-italic text-primary underline">View transcript</a></blockquote>}
                {!!item.idealAnswerPoints?.length && (
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="mb-1.5 text-sm font-medium">Points a strong answer could cover</p>
                    <BulletList items={item.idealAnswerPoints} emptyLabel="No answer guidance provided." />
                  </div>
                )}
              </CardContent>
            </Card>
            );
          })}
          {!filteredQuestions.length && <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">No question evaluations match this search.</p>}
        </section>
      )}
      </div>

      <div hidden={activeSection !== "competencies"} className="space-y-5">
      {!!evaluation.competencyEvaluations?.length && (
        <section>
          <h3 className="mb-3 flex items-center gap-2 font-medium"><Target className="size-4 text-primary" />Competency assessment</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {evaluation.competencyEvaluations.map((item, index) => (
              <Card key={`${item.competency}-${index}`}>
                <CardHeader className="flex-row items-center justify-between gap-3">
                  <CardTitle className="text-base">{item.competency}</CardTitle><ScoreValue value={item.score} />
                </CardHeader>
                <CardContent><p className="text-sm leading-6 text-muted-foreground">{item.summary}</p><TurnEvidence turns={item.evidenceTurns} /></CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
      </div>

      <div hidden={activeSection !== "communication"} className="space-y-5">
      {communication && (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><MessageSquareText className="size-4 text-primary" />Communication analysis</CardTitle><CardDescription>Based on the saved transcript.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <ScoreGrid title="" scores={{ clarity: communication.clarity, structure: communication.structure, conciseness: communication.conciseness }} />
            <p className="text-sm leading-6 text-muted-foreground">{communication.notes}</p>
          </CardContent>
        </Card>
      )}

      {(!!evaluation.strengths?.length || !!evaluation.weaknesses?.length) && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-4 text-emerald-600" />Demonstrated strengths</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {evaluation.strengths?.length ? evaluation.strengths.map((item, index) => (
                <div key={`${item.title}-${index}`} className="rounded-lg border p-3"><p className="font-medium">{item.title}</p><p className="mt-1 text-sm leading-6 text-muted-foreground">{item.detail}</p><TurnEvidence turns={item.evidenceTurns} /></div>
              )) : <p className="text-sm text-muted-foreground">No strengths were identified.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><TrendingUp className="size-4 text-amber-600" />Areas to improve</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {evaluation.weaknesses?.length ? evaluation.weaknesses.map((item, index) => (
                <div key={`${item.title}-${index}`} className="rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{item.title}</p><Badge variant={item.severity === "high" ? "destructive" : "outline"}>{item.severity} priority</Badge></div><p className="mt-1 text-sm leading-6 text-muted-foreground">{item.detail}</p><TurnEvidence turns={item.evidenceTurns} /></div>
              )) : <p className="text-sm text-muted-foreground">No improvement areas were identified.</p>}
            </CardContent>
          </Card>
        </div>
      )}

      {speech && (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Mic2 className="size-4 text-primary" />Speech and delivery signals</CardTitle><CardDescription>Transcript-derived observations; this is not an acoustic voice-quality assessment.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Metric label="Filler words" value={speech.fillerWordCount} />
              <Metric label="Average words per answer" value={speech.averageAnswerWords} />
              <Metric label="Hedging instances" value={speech.hedgingInstances} />
            </div>
            <p className="text-sm leading-6 text-muted-foreground">{speech.notes}</p>
          </CardContent>
        </Card>
      )}
      </div>

      <div hidden={activeSection !== "alignment"} className="space-y-5">
      {(alignment || evaluation.jobAlignmentScore != null) && (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><BriefcaseBusiness className="size-4 text-primary" />Job description alignment</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {evaluation.jobAlignmentScore != null && <Badge variant="secondary">Alignment score: {Math.round(evaluation.jobAlignmentScore)}/100</Badge>}
              {alignment?.coverage != null && <Badge variant="outline">Requirements assessed: {Math.round(alignment.coverage)}%</Badge>}
            </div>
            {alignment?.summary && <p className="text-sm leading-6 text-muted-foreground">{alignment.summary}</p>}
            {alignment && <div className="grid gap-4 md:grid-cols-3">
              <RequirementList title="Matched requirements" items={alignment.matchedRequirements} tone="good" />
              <RequirementList title="Gaps to strengthen" items={alignment.missingRequirements} tone="gap" />
              <RequirementList title="Not assessed" items={alignment.notAssessed} tone="neutral" />
            </div>}
          </CardContent>
        </Card>
      )}

      {!!evaluation.resumeClaimEvaluations?.length && (
        <Card>
          <CardHeader><CardTitle className="text-base">Resume claim checks</CardTitle><CardDescription>How statements from the resume were supported by interview answers.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {evaluation.resumeClaimEvaluations.map((item, index) => (
              <div key={`${item.claim}-${index}`} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{item.claim}</p><Badge variant={item.status === "supported" ? "secondary" : item.status === "inconsistent" ? "destructive" : "outline"}>{formatLabel(item.status)}</Badge></div>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.note}</p><TurnEvidence turns={item.evidenceTurns} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {typeAnalysis && (typeAnalysis.behavioralAnalysis || typeAnalysis.systemDesignAnalysis) && (
        <section>
          <h3 className="mb-3 flex items-center gap-2 font-medium"><BookOpenCheck className="size-4 text-primary" />Interview-type analysis</h3>
          <div className="grid gap-4 lg:grid-cols-2">
            <TypeAnalysisCard title="Behavioral response (STAR)" value={typeAnalysis.behavioralAnalysis} />
            <TypeAnalysisCard title="System design" value={typeAnalysis.systemDesignAnalysis} />
          </div>
        </section>
      )}
      </div>

      {evaluation.adaptiveProgress && (
        <div hidden={activeSection !== "progress"} className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><TrendingUp className="size-4 text-primary" />Adaptive learning progress</CardTitle>
              <CardDescription>Current answers are compared only with relevant historical evidence.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm leading-6 text-muted-foreground">{evaluation.adaptiveProgress.summary}</p>
              {evaluation.adaptiveProgress.comparisons.length ? (
                <div className="grid min-w-0 gap-3 lg:grid-cols-2">
                  {evaluation.adaptiveProgress.comparisons.map((item, index) => (
                    <article key={`${item.competency}-${index}`} className="min-w-0 rounded-xl border bg-muted/15 p-4">
                      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                        <h3 className="min-w-0 break-words font-semibold">{item.competency}</h3>
                        <Badge variant={item.status === "persistent_gap" || item.status === "new_gap" ? "destructive" : item.status === "improved" || item.status === "demonstrated_strength" ? "secondary" : "outline"}>{formatLabel(item.status)}</Badge>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                        <div className="rounded-lg border bg-background p-3"><p className="text-xs text-muted-foreground">Previous evidence</p><p className="mt-1 font-semibold tabular-nums">{item.previousScore == null ? "Not scored" : `${Math.round(item.previousScore)}/100`}</p></div>
                        <div className="rounded-lg border bg-background p-3"><p className="text-xs text-muted-foreground">Current interview</p><p className="mt-1 font-semibold tabular-nums">{item.currentScore == null ? "Unassessed" : `${Math.round(item.currentScore)}/100`}</p></div>
                      </div>
                      <p className="mt-3 text-sm leading-6 text-muted-foreground">{item.rationale}</p>
                      {!!item.previousEvidence.length && <div className="mt-3 space-y-1"><p className="text-xs font-medium text-muted-foreground">Relevant past evidence</p>{item.previousEvidence.map((evidence, evidenceIndex) => <p key={evidenceIndex} className="break-words rounded-lg border bg-background p-2 text-sm">{evidence}</p>)}</div>}
                      {!!item.currentEvidenceTurns.length && <div className="mt-2"><p className="mb-1 text-xs font-medium text-muted-foreground">Current answer evidence</p><TurnEvidence turns={item.currentEvidenceTurns} /></div>}
                    </article>
                  ))}
                </div>
              ) : <p className="rounded-lg border p-4 text-sm text-muted-foreground">There was not enough comparable evidence to report progress.</p>}
              {!!evaluation.adaptiveProgress.limitations.length && <div className="rounded-lg border border-dashed p-3"><h3 className="text-sm font-medium">Comparison limits</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{evaluation.adaptiveProgress.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
            </CardContent>
          </Card>
        </div>
      )}

      <div hidden={activeSection !== "roadmap"} className="space-y-5">
      {onBuildRoadmap && (
        <div className="flex min-w-0 flex-col gap-4 rounded-xl border bg-primary/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-[#d4f849] text-[#111] dark:bg-[#d4f849] dark:text-[#111]"><MapIcon className="size-5" /></span>
            <div className="min-w-0">
              <h3 className="break-words font-semibold">Turn these insights into a learning plan</h3>
              <p className="mt-1 break-words text-sm leading-6 text-muted-foreground">Generate a focused roadmap from your evaluation, saved answers, and the role requirements.</p>
              {!canBuildRoadmap && <p className="mt-2 text-sm font-medium text-muted-foreground">At least one saved candidate answer is needed to build a roadmap.</p>}
            </div>
          </div>
          <Button className="w-full shrink-0 sm:w-auto" variant="accent" onClick={onBuildRoadmap} disabled={isBuildingRoadmap || !canBuildRoadmap}>
            {isBuildingRoadmap ? <LoaderCircle className="animate-spin" /> : <MapIcon />}
            {isBuildingRoadmap ? "Preparing roadmap…" : "Build learning roadmap"}
          </Button>
        </div>
      )}
      {recommendations && (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Sparkles className="size-4 text-primary" />Personalized next steps</CardTitle><CardDescription>Practice suggestions based on evidence from this interview.</CardDescription></CardHeader>
          <CardContent className="grid gap-5 lg:grid-cols-3">
            <div className="space-y-3"><h4 className="text-sm font-medium">Learning roadmap</h4>{recommendations.roadmap?.length ? recommendations.roadmap.map((item, index) => <div key={`${item.skill}-${index}`} className="rounded-lg border p-3"><div className="flex items-center justify-between gap-2"><p className="font-medium">{item.skill}</p><Badge variant={item.priority === "high" ? "destructive" : "outline"}>{item.priority}</Badge></div><p className="mt-1 text-sm leading-6 text-muted-foreground">{item.action}</p></div>) : <p className="text-sm text-muted-foreground">No roadmap items were suggested.</p>}</div>
            <div className="space-y-3"><h4 className="text-sm font-medium">Practice questions</h4><BulletList items={recommendations.practiceQuestions ?? []} emptyLabel="No practice questions were suggested." /></div>
            <div className="space-y-3"><h4 className="text-sm font-medium">Recommended next steps</h4><BulletList items={recommendations.nextSteps ?? []} emptyLabel="No next steps were suggested." /></div>
          </CardContent>
        </Card>
      )}

      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Check className="size-3.5 text-primary" />Generated from the saved interview transcript.</p>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number | null }) {
  return <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold">{value == null ? "Not available" : Number.isInteger(value) ? value : value.toFixed(1)}</p></div>;
}

function RequirementList({ title, items, tone }: { title: string; items: string[]; tone: "good" | "gap" | "neutral" }) {
  const color = tone === "good" ? "text-emerald-700" : tone === "gap" ? "text-amber-700" : "text-muted-foreground";
  return <div className="space-y-2"><h4 className={`text-sm font-medium ${color}`}>{title}</h4><BulletList items={items ?? []} emptyLabel="None listed." /></div>;
}
