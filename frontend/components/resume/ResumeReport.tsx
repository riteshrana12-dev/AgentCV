"use client";

import { useMemo, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, ChevronRight, Download, Sparkles } from "lucide-react";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { asNumber, asRecord, asString, asStringList, type ResumeResult } from "@/types/resume";
import { DocxPreview } from "./report/DocumentPreview";
import { ScoreCard } from "./report/ScoreComponents";
import { ResumeReportTabs } from "./report/ResumeReportTabs";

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
  const scoreDelta = asNumber(analysis.score_delta);
  const improvement = scoreDelta !== undefined
    ? Math.round(scoreDelta)
    : undefined;
  const storedRecommendation = asString(analysis.resume_recommendation);
  const recommendation = ["original", "tailored", "comparable"].includes(storedRecommendation)
    ? storedRecommendation
    : null;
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
    { label: result.fileType === "application/pdf" ? "Original PDF" : "Original DOCX", url: result.originalResumeUrl },
    { label: "Tailored PDF", url: result.tailoredResumeUrlPdf },
    { label: "Editable DOCX", url: result.tailoredResumeUrlDocx },
  ].filter((item): item is { label: string; url: string } => Boolean(item.url)), [result]);

  const expandPreview = (title: string, url: string, isPdf: boolean, isDocx: boolean) =>
    setExpandedPreview({ title, url, isPdf, isDocx });

  return (
    <div className="resume-studio-report space-y-8">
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
            <h1 className="resume-studio-report-title">Your resume, decoded.</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Compare both versions, inspect the evidence behind the role match, and decide which materials represent you best.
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

      <Alert className="resume-studio-ats-note"><AlertCircle /><AlertDescription>ATS scores are AgentCV estimates based on the job description you supplied. They are not a prediction or guarantee of an employer’s screening result.</AlertDescription></Alert>

      <div className="resume-studio-score-grid grid gap-4 sm:grid-cols-3">
        <ScoreCard label="Original ATS estimate" score={originalScore} tone="muted" />
        <ScoreCard label="Tailored ATS estimate" score={tailoredScore} tone="primary" />
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardDescription>Estimated score change</CardDescription>
            <CardTitle className="flex items-center gap-2 text-4xl tabular-nums">
              {improvement === undefined ? "—" : <>{improvement > 0 ? <ArrowUp className="size-7 text-emerald-600" /> : improvement < 0 ? <ArrowDown className="size-7 text-rose-600" /> : null}{improvement > 0 ? "+" : ""}{improvement} pts</>}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 text-sm text-muted-foreground">
            {improvement === undefined
              ? "Score comparison is unavailable."
              : improvement > 0
                ? "The tailored estimate is higher; review its evidence and factual support."
                : improvement < 0
                  ? "The original estimate is higher; review both versions before choosing."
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
                  : recommendation === "comparable" ? "Scores are comparable" : "Recommendation unavailable"}
            </Badge>
          </div>
          <CardDescription>
            {recommendationReason || (
              recommendation === "original"
                ? "The original resume has the stronger estimated score for this job."
                : recommendation === "tailored"
                  ? "The tailored resume has the stronger estimated score for this job."
                  : recommendation === "comparable" ? "The backend evaluation found the score estimates close; review both versions and choose the wording that best represents your experience." : "The evaluation did not include a recommendation. Compare the scores and evidence below before choosing."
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
          <CardContent><details><summary className="resume-jd-toggle">Read job description</summary><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{result.jd}</p></details></CardContent>
        </Card>
      )}

      <ResumeReportTabs
        result={result}
        analysis={analysis}
        tailoredBullets={tailoredBullets}
        strategy={strategy}
        projectType={projectType}
        projectAdvice={projectAdvice}
        formattingAlerts={formattingAlerts}
        experienceEvidence={experienceEvidence}
        weakVerbs={weakVerbs}
        curation={curation}
        coverLetter={coverLetter}
        coldEmail={coldEmail}
        linkedinMessage={linkedinMessage}
        onExpandPreview={expandPreview}
      />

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
