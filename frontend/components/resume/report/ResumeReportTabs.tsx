"use client";

import { AlertCircle, Clipboard, FileText, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { asRecord, asString, asStringList, type JsonRecord, type ResumeResult } from "@/types/resume";
import { DocumentPane } from "./DocumentPreview";
import { OutreachDraft, RequirementTable } from "./DetailComponents";
import { ScoreBreakdown, SkillsPanel } from "./ScoreComponents";
import { titleCase } from "./utils";

type ResumeReportTabsProps = {
  result: ResumeResult;
  analysis: JsonRecord;
  tailoredBullets: string[];
  strategy: string;
  projectType: string;
  projectAdvice: string;
  formattingAlerts: string[];
  experienceEvidence: JsonRecord[];
  weakVerbs: JsonRecord[];
  curation: JsonRecord;
  coverLetter: string;
  coldEmail: string;
  linkedinMessage: string;
  onExpandPreview: (title: string, url: string, isPdf: boolean, isDocx: boolean) => void;
};

export function ResumeReportTabs({
  result,
  analysis,
  tailoredBullets,
  strategy,
  projectType,
  projectAdvice,
  formattingAlerts,
  experienceEvidence,
  weakVerbs,
  curation,
  coverLetter,
  coldEmail,
  linkedinMessage,
  onExpandPreview,
}: ResumeReportTabsProps) {
  async function copyBullet(value: string) {
    try { await navigator.clipboard.writeText(value); toast.success("Bullet copied"); }
    catch { toast.error("Could not copy this bullet"); }
  }
  return (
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
                    <p className="min-w-0 flex-1">{bullet}</p><Button type="button" variant="ghost" size="icon-sm" aria-label={`Copy suggested bullet ${index + 1}`} onClick={() => void copyBullet(bullet)}><Clipboard /></Button>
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
                      onExpand={onExpandPreview}
                    />
                  </ResizablePanel>
                  <ResizableHandle withHandle />
                  <ResizablePanel defaultSize="50" minSize="30">
                    <DocumentPane
                      title="ATS-optimized resume"
                      url={result.tailoredResumeUrlPdf}
                      fileType="application/pdf"
                      fileName="Tailored resume.pdf"
                      onExpand={onExpandPreview}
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
                    <DocumentPane title="Original resume" url={result.originalResumeUrl} fileType={result.fileType} fileName={result.fileName} onExpand={onExpandPreview} />
                  </TabsContent>
                  <TabsContent value="tailored" className="mt-3 h-[70vh] min-h-[460px]">
                    <DocumentPane title="ATS-optimized resume" url={result.tailoredResumeUrlPdf} fileType="application/pdf" fileName="Tailored resume.pdf" onExpand={onExpandPreview} />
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
                  <div key={`${asString(item.source)}-${index}`} className="min-w-0 rounded-lg border p-3">
                    <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2"><Badge variant="outline" className="max-w-full break-words">{asString(item.source) || "Resume"}</Badge><span className="resume-relevance-score shrink-0 whitespace-nowrap">Relevance {typeof item.relevance_score === "number" ? `${Math.round(item.relevance_score)}%` : "—"}</span></div>
                    <p className="break-words text-sm font-medium [overflow-wrap:anywhere]">{asString(item.relevant_requirement)}</p>
                    <p className="mt-1 break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{asString(item.evidence)}</p>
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

  );
}
