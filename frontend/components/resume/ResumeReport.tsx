"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Clipboard,
  Download,
  ExternalLink,
  FileText,
  Maximize2,
  Sparkles,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import type { ChartConfig } from "@/components/ui/chart";
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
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
import {
  asNumber,
  asRecord,
  asString,
  asStringList,
  type JsonRecord,
  type ResumeResult,
} from "@/types/resume";

const chartConfig = {
  original: { label: "Original", color: "var(--chart-2)" },
  tailored: { label: "Tailored", color: "var(--chart-1)" },
} satisfies ChartConfig;

function titleCase(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function stringEntries(value: unknown) {
  return Object.entries(asRecord(value)).filter(
    (entry): entry is [string, number] =>
      typeof entry[1] === "number" && Number.isFinite(entry[1]),
  );
}

function previewIsPdf(url: string, fileType = "") {
  try {
    return fileType.toLowerCase().includes("pdf") ||
      new URL(url, "https://local.invalid").pathname.toLowerCase().endsWith(".pdf");
  } catch {
    return fileType.toLowerCase().includes("pdf");
  }
}

function previewIsDocx(url: string, fileType = "") {
  if (fileType.toLowerCase().includes("wordprocessingml")) return true;
  try {
    return new URL(url, "https://local.invalid").pathname.toLowerCase().endsWith(".docx");
  } catch {
    return false;
  }
}

function DocxPreview({ url }: { url: string }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const stylesRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function renderDocument() {
      setLoading(true);
      setError("");
      if (!bodyRef.current || !stylesRef.current) return;
      bodyRef.current.replaceChildren();
      stylesRef.current.replaceChildren();
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error("The original document could not be loaded.");
        const data = await response.arrayBuffer();
        const { renderAsync } = await import("docx-preview");
        if (cancelled || !bodyRef.current || !stylesRef.current) return;
        await renderAsync(data, bodyRef.current, stylesRef.current, {
          className: "agentcv-docx",
          inWrapper: true,
          breakPages: true,
          renderAltChunks: false,
        });
      } catch {
        if (!cancelled) setError("This Word file could not be previewed. Check that the file URL is accessible, or download it to view it.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void renderDocument();
    return () => { cancelled = true; };
  }, [url]);

  if (error) {
    return <Empty className="h-full min-h-72 rounded-md border bg-background"><EmptyHeader><EmptyMedia variant="icon"><FileText /></EmptyMedia><EmptyTitle>Word preview unavailable</EmptyTitle><EmptyDescription>{error}</EmptyDescription></EmptyHeader></Empty>;
  }

  return (
    <div className="relative h-full overflow-auto rounded-md border bg-muted/40 p-3 sm:p-5">
      {loading && <div className="absolute inset-x-5 top-5 z-10 space-y-3"><div className="h-4 w-1/2 animate-pulse rounded bg-muted" /><div className="h-3 w-full animate-pulse rounded bg-muted" /><div className="h-3 w-4/5 animate-pulse rounded bg-muted" /></div>}
      <div ref={stylesRef} className="hidden" />
      <div ref={bodyRef} className="mx-auto min-h-full max-w-full [&_.agentcv-docx-wrapper]:bg-transparent [&_.agentcv-docx]:mx-auto [&_.agentcv-docx]:shadow-sm" />
    </div>
  );
}

function CopyAction({ text, label }: { text: string; label: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={copy}>
      <Clipboard />
      Copy
    </Button>
  );
}

function ScoreCard({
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
        <Progress
          value={score === undefined ? 0 : Math.max(0, Math.min(100, score))}
          className={tone === "primary" ? "[&_[data-slot=progress-indicator]]:bg-primary" : "[&_[data-slot=progress-indicator]]:bg-muted-foreground/50"}
          aria-label={`${label} ATS score`}
        />
      </CardContent>
    </Card>
  );
}

function DocumentPane({
  title,
  url,
  fileType,
  fileName,
  onExpand,
}: {
  title: string;
  url: string;
  fileType?: string;
  fileName?: string;
  onExpand: (title: string, url: string, isPdf: boolean, isDocx: boolean) => void;
}) {
  const isPdf = previewIsPdf(url, fileType);
  const isDocx = previewIsDocx(url, fileType);

  return (
    <Card className="h-full min-w-0 gap-0 overflow-hidden py-0">
      <CardHeader className="flex flex-row items-center justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <CardTitle className="text-sm">{title}</CardTitle>
          <CardDescription className="truncate">
            {fileName || (isPdf ? "PDF document" : "Original document")}
          </CardDescription>
        </div>
        <ButtonGroup>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={`Expand ${title} preview`}
            onClick={() => onExpand(title, url, isPdf, isDocx)}
          >
            <Maximize2 />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            render={<a href={url} target="_blank" rel="noreferrer" />}
            aria-label={`Open ${title} in a new tab`}
          >
            <ExternalLink />
          </Button>
        </ButtonGroup>
      </CardHeader>
      <div className="h-[min(68vh,760px)] min-h-[460px] bg-muted/30 p-2">
        {isPdf ? (
          <iframe
            title={title}
            src={url}
            className="h-full w-full rounded-md border bg-background"
          />
        ) : isDocx ? (
          <DocxPreview url={url} />
        ) : (
          <Empty className="h-full rounded-md border bg-background">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileText />
              </EmptyMedia>
              <EmptyTitle>Preview unavailable for this file type</EmptyTitle>
              <EmptyDescription>
                Download the original document to view it. The tailored PDF is
                available alongside the editable DOCX.
              </EmptyDescription>
            </EmptyHeader>
            <Button variant="outline" render={<a href={url} target="_blank" rel="noreferrer" />}>
              <Download />
              Open original file
            </Button>
          </Empty>
        )}
      </div>
    </Card>
  );
}

function ScoreBreakdown({ analysis }: { analysis: JsonRecord }) {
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
          <EmptyDescription>
            This report did not include category-level ATS scores.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <ChartContainer config={chartConfig} className="h-[280px] w-full">
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" domain={[0, 100]} hide />
        <YAxis
          type="category"
          dataKey="category"
          width={140}
          tickLine={false}
          axisLine={false}
        />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <Bar dataKey="original" fill="var(--color-original)" radius={4} />
        <Bar dataKey="tailored" fill="var(--color-tailored)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}

function SkillsPanel({ result }: { result: ResumeResult }) {
  const analysis = result.analysis;
  const suggestion = result.suggestion;
  const matched = asStringList(analysis.matched_skills ?? suggestion.matchedSkills);
  const missing = asRecord(analysis.missing_skills ?? suggestion.missingSkills);
  const missingSkills = asStringList(missing.truly_missing);
  const partial = Array.isArray(missing.partially_supported)
    ? missing.partially_supported.map(asRecord)
    : [];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Check className="size-4 text-emerald-600" /> Matched skills
          </CardTitle>
          <CardDescription>
            Skills found in your experience that align with this role.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {matched.length ? matched.map((skill) => (
            <Badge key={skill} variant="secondary" className="rounded-full px-3 py-1">
              {skill}
            </Badge>
          )) : <p className="text-sm text-muted-foreground">No matched skills were returned.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertCircle className="size-4 text-amber-600" /> Skills to strengthen
          </CardTitle>
          <CardDescription>
            Gaps in the resume evidence compared with the job description.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {missingSkills.length ? (
            <div className="flex flex-wrap gap-2">
              {missingSkills.map((skill) => <Badge key={skill} variant="outline">{skill}</Badge>)}
            </div>
          ) : null}
          {partial.map((item, index) => (
            <div key={`${asString(item.skill)}-${index}`} className="rounded-lg border p-3 text-sm">
              <p className="font-medium">{asString(item.skill)}</p>
              <p className="mt-1 text-muted-foreground">{asString(item.related_experience)}</p>
              {asString(item.gap) && <p className="mt-1 text-amber-700">Gap: {asString(item.gap)}</p>}
            </div>
          ))}
          {!missingSkills.length && !partial.length && (
            <p className="text-sm text-muted-foreground">No skill gaps were returned.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RequirementTable({ analysis }: { analysis: JsonRecord }) {
  const rows = Array.isArray(analysis.requirement_analysis)
    ? analysis.requirement_analysis.map(asRecord)
    : [];

  if (!rows.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No requirement analysis was returned.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Job requirement</TableHead>
          <TableHead>Priority</TableHead>
          <TableHead>Match</TableHead>
          <TableHead>Resume evidence</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow key={`${asString(row.requirement)}-${index}`}>
            <TableCell className="min-w-48 whitespace-normal font-medium">
              {asString(row.requirement)}
              <span className="mt-1 block text-xs font-normal text-muted-foreground">
                {titleCase(asString(row.category))}
              </span>
            </TableCell>
            <TableCell><Badge variant="outline">{titleCase(asString(row.importance)) || "—"}</Badge></TableCell>
            <TableCell>{titleCase(asString(row.candidate_match)) || "—"}</TableCell>
            <TableCell className="min-w-64 whitespace-normal">
              {asStringList(row.evidence_from_resume).join(" ") || "No direct evidence listed."}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function OutreachDraft({ title, value }: { title: string; value: string }) {
  return (
    <AccordionItem value={title} className="rounded-xl border px-4">
      <AccordionTrigger className="py-4 text-base">{title}</AccordionTrigger>
      <AccordionContent>
        {value ? (
          <div className="space-y-3">
            <div
              tabIndex={0}
              aria-label={`${title} content`}
              className="hide-scrollbar max-h-80 overflow-y-auto overscroll-contain rounded-lg bg-muted/40 p-4"
            >
              <p className="whitespace-pre-wrap leading-7">{value}</p>
            </div>
            <CopyAction text={value} label={title} />
          </div>
        ) : (
          <p className="py-3 text-muted-foreground">No draft was returned.</p>
        )}
      </AccordionContent>
    </AccordionItem>
  );
}

export function ResumeReport({
  result,
  onStartOver,
  mode = "new",
}: {
  result: ResumeResult;
  onStartOver: () => void;
  mode?: "new" | "history";
}) {
  const [expandedPreview, setExpandedPreview] = useState<{
    title: string;
    url: string;
    isPdf: boolean;
    isDocx: boolean;
  } | null>(null);
  const [showResetDialog, setShowResetDialog] = useState(false);
  const analysis = result.analysis;
  const suggestion = result.suggestion;
  const originalScore = result.atsScore ?? (typeof analysis.ats_score === "number" ? analysis.ats_score : undefined);
  const tailoredScore = result.tailoredAtsScore ?? (typeof analysis.tailored_ats_score === "number" ? analysis.tailored_ats_score : undefined);
  const scoreDelta = asNumber(analysis.score_delta) ?? (
    originalScore !== undefined && tailoredScore !== undefined
      ? Math.round(tailoredScore - originalScore)
      : undefined
  );
  const improvement = scoreDelta !== undefined
    ? Math.round(scoreDelta)
    : undefined;
  const storedRecommendation = asString(analysis.resume_recommendation);
  const recommendation = ["original", "tailored", "comparable"].includes(storedRecommendation)
    ? storedRecommendation
    : improvement !== undefined && improvement > 3
      ? "tailored"
      : improvement !== undefined && improvement < -3
        ? "original"
        : "comparable";
  const recommendationReason = asString(analysis.recommendation_reason);
  const unsupportedClaims = Array.isArray(analysis.unsupported_claims)
    ? analysis.unsupported_claims
        .map((claim) => asRecord(claim))
        .map((claim) => ({ claim: asString(claim.claim), reason: asString(claim.reason) }))
        .filter((claim) => claim.claim || claim.reason)
    : [];
  const supportedImprovements = Array.isArray(analysis.supported_improvements)
    ? analysis.supported_improvements
        .map((item) => asRecord(item))
        .map((item) => ({ improvement: asString(item.improvement), evidence: asString(item.evidence) }))
        .filter((item) => item.improvement || item.evidence)
    : [];
  const tailoredFormattingAlerts = asStringList(analysis.tailored_formatting_alerts);
  const formattingAlerts = asStringList(analysis.formatting_alerts);
  const weakVerbs = Array.isArray(analysis.weak_verbs) ? analysis.weak_verbs.map(asRecord) : [];
  const tailoredBullets = asStringList(analysis.tailored_bullets ?? suggestion.tailoredBulletsPoints);
  const coverLetter = asString(analysis.cover_letter ?? suggestion.coverLetter);
  const coldEmail = asString(analysis.cold_email ?? suggestion.coldEmail);
  const linkedinMessage = asString(analysis.linkedin_message ?? suggestion.linkedinMessage);
  const strategy = asString(analysis.strategic_recommendation);
  const projectAdvice = asString(analysis.project_advice_message ?? suggestion.projectSuggestionAdvice);
  const projectType = asString(analysis.project_recommendation_type ?? suggestion.projectRecommendation);
  const experienceEvidence = Array.isArray(analysis.experience_evidence)
    ? analysis.experience_evidence.map(asRecord)
    : [];
  const curation = asRecord(analysis.curation_signals);

  const downloadItems = useMemo(() => [
    { label: "Tailored PDF", url: result.tailoredResumeUrlPdf },
    { label: "Editable DOCX", url: result.tailoredResumeUrlDocx },
  ].filter((item): item is { label: string; url: string } => Boolean(item.url)), [result]);

  const expandPreview = (title: string, url: string, isPdf: boolean, isDocx: boolean) =>
    setExpandedPreview({ title, url, isPdf, isDocx });

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-3">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem><BreadcrumbLink href="/">Home</BreadcrumbLink></BreadcrumbItem>
              <BreadcrumbSeparator><ChevronRight /></BreadcrumbSeparator>
              <BreadcrumbItem><BreadcrumbPage>Resume optimization</BreadcrumbPage></BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div>
            <div className="mb-2 flex items-center gap-2">
              <Badge className="rounded-full"><Sparkles className="mr-1 size-3" /> Analysis ready</Badge>
              {result.fileName && <span className="text-sm text-muted-foreground">{result.fileName}</span>}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight">Your resume, tailored to the role</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Compare the original with the ATS-focused version, then review the evidence and outreach drafts.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonGroup>
            {downloadItems.map((item) => (
              <Button key={item.label} variant="outline" render={<a href={item.url} target="_blank" rel="noreferrer" download />}>
                <Download />{item.label}
              </Button>
            ))}
          </ButtonGroup>
          <Button variant="ghost" onClick={() => setShowResetDialog(true)}>{mode === "history" ? "Back to history" : "New analysis"}</Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <ScoreCard label="Original ATS estimate" score={originalScore} tone="muted" />
        <ScoreCard label="Tailored ATS estimate" score={tailoredScore} tone="primary" />
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardDescription>Estimated score change</CardDescription>
            <CardTitle className="flex items-center gap-2 text-4xl tabular-nums">
              {improvement === undefined ? "—" : <>{improvement > 0 ? <ArrowUp className="size-7 text-emerald-600" /> : improvement < 0 ? <ArrowDown className="size-7 text-rose-600" /> : null}{improvement > 0 ? "+" : ""}{improvement}%</>}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 text-sm text-muted-foreground">
            {improvement === undefined
              ? "Score comparison is unavailable."
              : improvement > 0
                ? "The tailored estimate is higher; check the recommendation and evidence review above."
                : improvement < 0
                  ? "The original estimate is higher; check the recommendation above."
                  : "The estimated scores are the same."}
          </CardContent>
        </Card>
      </div>

      <Card className={recommendation === "original" ? "border-amber-500/40" : "border-primary/20"}>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-lg">Which resume should you use?</CardTitle>
            <Badge variant={recommendation === "original" ? "secondary" : recommendation === "tailored" ? "default" : "outline"}>
              {recommendation === "original"
                ? "Original recommended"
                : recommendation === "tailored"
                  ? "Tailored recommended"
                  : "Scores are comparable"}
            </Badge>
          </div>
          <CardDescription>
            {recommendationReason || (
              recommendation === "original"
                ? "The original resume has the stronger estimated score for this job."
                : recommendation === "tailored"
                  ? "The tailored resume has the stronger estimated score for this job."
                  : "The estimated scores are close; review both versions and choose the wording that best represents your experience."
            )}
          </CardDescription>
        </CardHeader>
        {(unsupportedClaims.length > 0 || supportedImprovements.length > 0 || tailoredFormattingAlerts.length > 0) && (
          <CardContent className="space-y-4">
            {unsupportedClaims.length > 0 && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Review unsupported tailored claims</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4">
                    {unsupportedClaims.slice(0, 4).map((item, index) => (
                      <li key={`unsupported-${index}`}>
                        {item.claim}{item.reason ? `: ${item.reason}` : ""}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {tailoredFormattingAlerts.length > 0 && (
              <Alert>
                <AlertCircle />
                <AlertTitle>Tailored version formatting checks</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4">
                    {tailoredFormattingAlerts.slice(0, 4).map((item, index) => (
                      <li key={`format-${index}`}>{item}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {supportedImprovements.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium">Evidence-backed tailoring</p>
                <ul className="list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                  {supportedImprovements.slice(0, 3).map((item, index) => (
                    <li key={`improvement-${index}`}>
                      {item.improvement}{item.evidence ? ` — ${item.evidence}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {result.jd && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Job description for this session</CardTitle><CardDescription>Saved with this resume analysis.</CardDescription></CardHeader>
          <CardContent><details><summary className="cursor-pointer text-sm font-medium text-primary">Read job description</summary><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{result.jd}</p></details></CardContent>
        </Card>
      )}

      <Tabs defaultValue="overview" className="gap-5">
        <TabsList className="h-auto w-full justify-start overflow-x-auto rounded-xl border bg-card p-1 sm:w-fit">
          <TabsTrigger value="overview" className="px-4 py-2">Overview</TabsTrigger>
          <TabsTrigger value="compare" className="px-4 py-2">Resume comparison</TabsTrigger>
          <TabsTrigger value="insights" className="px-4 py-2">ATS insights</TabsTrigger>
          <TabsTrigger value="outreach" className="px-4 py-2">Outreach drafts</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-5">
          <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
            <Card>
              <CardHeader>
                <CardTitle>Score by category</CardTitle>
                <CardDescription>Original resume compared with the tailored version.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="mb-3 flex gap-5 text-xs text-muted-foreground">
                  <span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-[var(--chart-2)]" /> Original</span>
                  <span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-[var(--chart-1)]" /> Tailored</span>
                </div>
                <ScoreBreakdown analysis={analysis} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Strategic recommendation</CardTitle>
                <CardDescription>Where to focus for the strongest application.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {strategy ? (
                  <p className="leading-7">{strategy}</p>
                ) : (
                  <p className="text-sm text-muted-foreground">No strategic recommendation was returned.</p>
                )}
                {projectType && <Badge variant="secondary">{titleCase(projectType)}</Badge>}
                {projectAdvice && <Alert><Sparkles /><AlertTitle>Project guidance</AlertTitle><AlertDescription>{projectAdvice}</AlertDescription></Alert>}
              </CardContent>
            </Card>
          </div>
          <SkillsPanel result={result} />
          {tailoredBullets.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Improved resume bullets</CardTitle>
                <CardDescription>Suggested experience statements from the tailoring analysis.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {tailoredBullets.map((bullet, index) => (
                  <div key={`${index}-${bullet}`} className="flex gap-3 rounded-lg border p-3 text-sm leading-6">
                    <Badge variant="outline" className="mt-0.5 h-6 shrink-0">{index + 1}</Badge>
                    <p>{bullet}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="compare" className="space-y-4">
          <Alert>
            <FileText />
            <AlertTitle>Review before you apply</AlertTitle>
            <AlertDescription>
              The tailored document reorganizes and rewrites your existing experience for the target role. Verify every detail before sending it.
            </AlertDescription>
          </Alert>
          {result.originalResumeUrl && result.tailoredResumeUrlPdf ? (
            <>
              <div className="hidden h-[min(72vh,820px)] min-h-[540px] md:block">
                <ResizablePanelGroup orientation="horizontal" className="rounded-xl border bg-muted/20 p-2">
                  <ResizablePanel defaultSize="50" minSize="30">
                    <DocumentPane
                      title="Original resume"
                      url={result.originalResumeUrl}
                      fileType={result.fileType}
                      fileName={result.fileName}
                      onExpand={expandPreview}
                    />
                  </ResizablePanel>
                  <ResizableHandle withHandle />
                  <ResizablePanel defaultSize="50" minSize="30">
                    <DocumentPane
                      title="ATS-optimized resume"
                      url={result.tailoredResumeUrlPdf}
                      fileType="application/pdf"
                      fileName="Tailored resume.pdf"
                      onExpand={expandPreview}
                    />
                  </ResizablePanel>
                </ResizablePanelGroup>
              </div>
              <div className="md:hidden">
                <Tabs defaultValue="tailored">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="original">Original</TabsTrigger>
                    <TabsTrigger value="tailored">ATS optimized</TabsTrigger>
                  </TabsList>
                  <TabsContent value="original" className="mt-3 h-[70vh] min-h-[460px]">
                    <DocumentPane title="Original resume" url={result.originalResumeUrl} fileType={result.fileType} fileName={result.fileName} onExpand={expandPreview} />
                  </TabsContent>
                  <TabsContent value="tailored" className="mt-3 h-[70vh] min-h-[460px]">
                    <DocumentPane title="ATS-optimized resume" url={result.tailoredResumeUrlPdf} fileType="application/pdf" fileName="Tailored resume.pdf" onExpand={expandPreview} />
                  </TabsContent>
                </Tabs>
              </div>
            </>
          ) : (
            <Empty className="min-h-80">
              <EmptyHeader>
                <EmptyMedia variant="icon"><FileText /></EmptyMedia>
                <EmptyTitle>Resume previews are not ready</EmptyTitle>
                <EmptyDescription>The original and tailored PDF URLs were not included in the completed result.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </TabsContent>

        <TabsContent value="insights" className="space-y-5">
          {formattingAlerts.length > 0 && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>Formatting checks</AlertTitle>
              <AlertDescription><ul className="list-disc space-y-1 pl-4">{formattingAlerts.map((item) => <li key={item}>{item}</li>)}</ul></AlertDescription>
            </Alert>
          )}
          <SkillsPanel result={result} />
          <Card>
            <CardHeader>
              <CardTitle>Job requirement match</CardTitle>
              <CardDescription>Requirements, their importance, and evidence found in the original resume.</CardDescription>
            </CardHeader>
            <CardContent><RequirementTable analysis={analysis} /></CardContent>
          </Card>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Experience evidence</CardTitle><CardDescription>Relevant proof points matched to the job requirements.</CardDescription></CardHeader>
              <CardContent className="space-y-3">
                {experienceEvidence.length ? experienceEvidence.map((item, index) => (
                  <div key={`${asString(item.source)}-${index}`} className="rounded-lg border p-3">
                    <div className="mb-1 flex items-center justify-between gap-3"><Badge variant="outline">{asString(item.source) || "Resume"}</Badge><span className="text-xs text-muted-foreground">Relevance {typeof item.relevance_score === "number" ? `${Math.round(item.relevance_score)}%` : "—"}</span></div>
                    <p className="text-sm font-medium">{asString(item.relevant_requirement)}</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{asString(item.evidence)}</p>
                  </div>
                )) : <p className="text-sm text-muted-foreground">No experience evidence was returned.</p>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Verb suggestions</CardTitle><CardDescription>Stronger action words suggested for existing bullet points.</CardDescription></CardHeader>
              <CardContent className="space-y-3">
                {weakVerbs.length ? weakVerbs.map((item, index) => (
                  <div key={`${asString(item.verb)}-${index}`} className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
                    <Badge variant="outline">{asString(item.verb)}</Badge><span className="text-muted-foreground">could become</span>
                    {asStringList(item.suggested_alternatives).map((word) => <Badge key={word} variant="secondary">{word}</Badge>)}
                  </div>
                )) : <p className="text-sm text-muted-foreground">No weak verbs were flagged.</p>}
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader><CardTitle>Curation signals</CardTitle><CardDescription>How to prioritize your strongest evidence for this role.</CardDescription></CardHeader>
            <CardContent>
              <Accordion>
                {[
                  ["Top requirements", curation.top_requirements],
                  ["Strongest candidate evidence", curation.strongest_candidate_evidence],
                  ["Projects to highlight", curation.best_projects_to_highlight],
                  ["Experiences to de-emphasize", curation.skills_or_experiences_to_avoid_highlighting],
                ].map(([title, values]) => {
                  const items = asStringList(values);
                  return items.length ? (
                    <AccordionItem key={title as string} value={title as string}>
                      <AccordionTrigger>{title as string}<Badge variant="secondary">{items.length}</Badge></AccordionTrigger>
                      <AccordionContent><ul className="list-disc space-y-2 pl-5 text-muted-foreground">{items.map((item) => <li key={item}>{item}</li>)}</ul></AccordionContent>
                    </AccordionItem>
                  ) : null;
                })}
              </Accordion>
              {Array.isArray(curation.transferable_skills) && curation.transferable_skills.length > 0 && (
                <>
                  <Separator className="my-4" />
                  <div className="space-y-3">{curation.transferable_skills.map((value, index) => {
                    const item = asRecord(value);
                    return <div key={`${asString(item.jd_requirement)}-${index}`} className="rounded-lg bg-muted/40 p-3 text-sm"><p className="font-medium">{asString(item.candidate_skill)} → {asString(item.jd_requirement)}</p><p className="mt-1 text-muted-foreground">{asString(item.reason)}</p></div>;
                  })}</div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="outreach" className="space-y-5">
          <Card>
            <CardHeader><CardTitle>Application messages</CardTitle><CardDescription>Ready-to-edit drafts tailored to the role. Review names and details before sending.</CardDescription></CardHeader>
            <CardContent><Accordion multiple><OutreachDraft title="Cover letter" value={coverLetter} /><OutreachDraft title="Cold email" value={coldEmail} /><OutreachDraft title="LinkedIn message" value={linkedinMessage} /></Accordion></CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(expandedPreview)} onOpenChange={(open) => !open && setExpandedPreview(null)}>
        <DialogContent className="h-[92vh] w-[min(96vw,1400px)] max-w-none grid-rows-[auto_1fr]">
          <DialogHeader>
            <DialogTitle>{expandedPreview?.title}</DialogTitle>
            <DialogDescription>Document preview</DialogDescription>
          </DialogHeader>
          {expandedPreview && (expandedPreview.isPdf ? (
            <iframe title={expandedPreview.title} src={expandedPreview.url} className="h-full min-h-0 w-full rounded-md border bg-background" />
          ) : expandedPreview.isDocx ? (
            <DocxPreview url={expandedPreview.url} />
          ) : (
            <div className="flex items-center justify-center rounded-md border bg-muted/20 p-8">
              <Button render={<a href={expandedPreview.url} target="_blank" rel="noreferrer" />}><Download />Open document</Button>
            </div>
          ))}
        </DialogContent>
      </Dialog>

      <AlertDialog open={showResetDialog} onOpenChange={setShowResetDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{mode === "history" ? "Return to resume history?" : "Start a new resume analysis?"}</AlertDialogTitle>
            <AlertDialogDescription>{mode === "history" ? "You can reopen this report from your history at any time." : "This report will close. You can still download the tailored resume before starting over."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep this report</AlertDialogCancel>
            <AlertDialogAction onClick={onStartOver}>{mode === "history" ? "Return to history" : "Start new analysis"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
