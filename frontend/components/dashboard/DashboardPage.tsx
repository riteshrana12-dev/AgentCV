"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight, ArrowUpRight, AudioLines, BookOpenCheck,
  ChartNoAxesCombined, Check, CircleHelp, Clock3, FileSearch, FileText,
  Lightbulb, Mic2, RefreshCw, Sparkles, Target,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DashboardActivity } from "@/components/dashboard/DashboardActivity";
import { InterviewAnalyticsChart, ResumeAnalyticsChart } from "@/components/dashboard/DashboardCharts";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ScoreRing } from "@/components/dashboard/ScoreRing";
import { loadDashboardAnalytics, loadDashboardOverview } from "@/services/dashboard.service";
import type { DashboardAnalytics, DashboardOverview, DashboardRange } from "@/types/dashboard";
import { useAuthStore } from "@/stores/authStore";

function formatScore(value: number | null, digits = 1) {
  return value === null ? "—" : `${value.toFixed(digits)}`;
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return "Not recorded";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m`;
  return `${seconds}s`;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-page" aria-label="Loading dashboard">
      <div className="dashboard-skeleton-welcome"><Skeleton className="h-5 w-40" /><Skeleton className="mt-5 h-12 w-2/3" /><Skeleton className="mt-3 h-5 w-1/2" /><Skeleton className="mt-7 h-11 w-48" /></div>
      <div className="dashboard-metric-grid">{Array.from({ length: 5 }, (_, index) => <Skeleton className="h-36 rounded-2xl" key={index} />)}</div>
      <div className="dashboard-grid"><Skeleton className="h-64 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /><Skeleton className="h-72 rounded-2xl dashboard-span-2" /><Skeleton className="h-72 rounded-2xl dashboard-span-2" /></div>
    </div>
  );
}

export function DashboardPage() {
  const email = useAuthStore((state) => state.email);
  const displayName = useAuthStore((state) => state.name);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const reduceMotion = useReducedMotion();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState("");
  const [overviewRetry, setOverviewRetry] = useState(0);
  const [range, setRange] = useState<DashboardRange>("30d");
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState("");
  const [analyticsRetry, setAnalyticsRetry] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) return;
    const controller = new AbortController();
    loadDashboardOverview(controller.signal)
      .then(setOverview)
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setOverviewError((cause as { response?: { data?: { message?: string } } }).response?.data?.message ?? "Your dashboard could not be loaded.");
      })
      .finally(() => { if (!controller.signal.aborted) setOverviewLoading(false); });
    return () => controller.abort();
  }, [email, isAuthenticated, overviewRetry]);

  useEffect(() => {
    const refreshResumeData = () => {
      setOverviewError("");
      setAnalyticsError("");
      setOverviewLoading(true);
      setAnalyticsLoading(true);
      setOverviewRetry((value) => value + 1);
      setAnalyticsRetry((value) => value + 1);
    };
    window.addEventListener("agentcv:resume-analysis-updated", refreshResumeData);
    return () => window.removeEventListener("agentcv:resume-analysis-updated", refreshResumeData);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    const controller = new AbortController();
    loadDashboardAnalytics(range, controller.signal)
      .then(setAnalytics)
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setAnalyticsError((cause as { response?: { data?: { message?: string } } }).response?.data?.message ?? "Analytics could not be loaded.");
      })
      .finally(() => { if (!controller.signal.aborted) setAnalyticsLoading(false); });
    return () => controller.abort();
  }, [email, isAuthenticated, range, analyticsRetry]);

  function retryOverview() {
    setOverviewError("");
    setOverviewLoading(true);
    setOverviewRetry((value) => value + 1);
  }

  function retryAnalytics() {
    setAnalyticsError("");
    setAnalyticsLoading(true);
    setAnalyticsRetry((value) => value + 1);
  }

  function changeRange(value: DashboardRange) {
    setRange(value);
    setAnalyticsError("");
    setAnalyticsLoading(true);
  }

  if (overviewLoading || (!overview && !overviewError)) return <DashboardSkeleton />;
  if (!overview) {
    return (
      <section className="dashboard-error-state" role="alert">
        <span><CircleHelp /></span><h1>We couldn&apos;t load your workspace.</h1><p>{overviewError || "Please try again."}</p>
        <Button onClick={retryOverview}><RefreshCw /> Try again</Button>
      </section>
    );
  }

  const { summary, latestResumeAnalysis, latestInterview, latestAvailableEvaluation } = overview;
  const name = displayName?.trim() || "there";
  const analyticsReady = Boolean(analytics && !analyticsLoading);

  return (
    <div className="dashboard-page">
      <motion.section className="dashboard-welcome" initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.34 }}>
        <div className="dashboard-welcome-copy">
          <Badge className="dashboard-kicker" variant="outline"><Sparkles /> YOUR CAREER WORKSPACE</Badge>
          <h1>Ready for your<br /><em>next move, {name}?</em></h1>
          <p>Your resume insights, application drafts, and interview practice in one place.</p>
          <div className="dashboard-quick-actions">
            <Button render={<Link href="/resume" />}>Review a resume <ArrowRight /></Button>
            <Button variant="outline" render={<Link href="/mock-interview/session-context-creation" />}><Mic2 /> Practice an interview</Button>
          </div>
        </div>
        <div className="dashboard-welcome-art" aria-hidden="true">
          <span className="dashboard-art-orbit dashboard-art-orbit--one" /><span className="dashboard-art-orbit dashboard-art-orbit--two" />
          <motion.span className="dashboard-art-center" animate={reduceMotion ? undefined : { rotate: [0, 8, 0], y: [0, -5, 0] }} transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}><AudioLines /></motion.span>
          <i className="dashboard-art-dot dashboard-art-dot--one" /><i className="dashboard-art-dot dashboard-art-dot--two" />
          <span className="dashboard-art-caption">PREPARE WITH PURPOSE</span>
        </div>
        <div className="dashboard-welcome-index"><span>01</span><i /><span>YOUR WORKSPACE</span></div>
      </motion.section>

      <section className="dashboard-summary" aria-label="Career preparation summary">
        <MetricCard label="Resume analyses" value={summary.completedResumeAnalyses} detail={`${summary.totalResumeAnalyses} total · ${summary.pendingResumeAnalyses} in progress`} icon={FileText} accent="lime" />
        <MetricCard label="Completed interviews" value={summary.completedInterviews} detail={`${summary.evaluatedInterviews} with completed reports`} icon={Mic2} accent="lavender" />
        <MetricCard label="Avg. tailored ATS" value={summary.averageTailoredAtsScore === null ? "—" : `${formatScore(summary.averageTailoredAtsScore)}%`} detail="Across completed job-specific analyses" icon={ChartNoAxesCombined} accent="lime" />
        <MetricCard label="Avg. interview score" value={summary.averageInterviewScore === null ? "—" : `${formatScore(summary.averageInterviewScore)}%`} detail="Completed evaluations with a score" icon={Target} accent="peach" />
        <MetricCard label="Practice time" value={formatDuration(summary.totalInterviewDurationSeconds)} detail="Recorded elapsed time for ended sessions" icon={Clock3} accent="lavender" />
      </section>

      <div className="dashboard-grid">
        <section className="dashboard-feature-card dashboard-resume-card" aria-labelledby="dashboard-resume-title">
          <div className="dashboard-feature-heading"><Badge variant="secondary">RESUME / ROLE FIT</Badge><FileSearch aria-hidden="true" /></div>
          {latestResumeAnalysis ? (
            <>
              <div className="dashboard-resume-content">
                <div><h2 id="dashboard-resume-title">The latest role, at a glance.</h2><p>See how your original and tailored resume compared for this job description.</p><span className="dashboard-date-label">UPDATED {formatDate(latestResumeAnalysis.updatedAt).toUpperCase()}</span></div>
                <div className="dashboard-rings"><ScoreRing value={latestResumeAnalysis.originalAtsScore} label="Original" /><ScoreRing value={latestResumeAnalysis.tailoredAtsScore} label="Tailored" /></div>
              </div>
              <div className="dashboard-resume-meta"><span><Check /> {latestResumeAnalysis.matchedSkillCount} matched skills</span><span><Target /> {latestResumeAnalysis.missingSkillCount} gaps to review</span><Badge variant="outline" data-status={latestResumeAnalysis.status}>{latestResumeAnalysis.status === "finished" ? "Complete" : latestResumeAnalysis.status}</Badge></div>
              {latestResumeAnalysis.atsImprovement !== null && <p className={`dashboard-score-delta ${latestResumeAnalysis.atsImprovement >= 0 ? "is-up" : "is-down"}`}>{latestResumeAnalysis.atsImprovement > 0 ? "+" : ""}{latestResumeAnalysis.atsImprovement.toFixed(1)} points for this role. Always review which version best represents your experience.</p>}
              <Button className="dashboard-card-action" variant="outline" render={<Link href={`/history/resume/${encodeURIComponent(latestResumeAnalysis.id)}`} />}>Open resume report <ArrowUpRight /></Button>
            </>
          ) : (
            <div className="dashboard-empty-feature"><span><FileSearch /></span><h2 id="dashboard-resume-title">No resume analysis yet.</h2><p>Compare your resume with a role to see matching evidence, missing skills, and suggestions.</p><Button render={<Link href="/resume" />}>Start a resume review <ArrowRight /></Button></div>
          )}
        </section>

        <section className="dashboard-feature-card dashboard-interview-card" aria-labelledby="dashboard-interview-title">
          <div className="dashboard-feature-heading"><Badge variant="outline">VOICE PRACTICE</Badge><AudioLines aria-hidden="true" /></div>
          {latestInterview ? (
            <>
              <div className="dashboard-interview-orb" aria-hidden="true"><AudioLines /></div>
              <p className="dashboard-eyebrow">LATEST SESSION · {formatDate(latestInterview.createdAt)}</p>
              <h2 id="dashboard-interview-title">{latestInterview.position}</h2>
              <p className="dashboard-interview-company">{[latestInterview.companyName, latestInterview.interviewType, latestInterview.difficulty].filter(Boolean).join(" · ")}</p>
              <div className="dashboard-interview-result">
                <div><small>SESSION</small><b data-status={latestInterview.status}>{latestInterview.status.replaceAll("_", " ")}</b></div>
                <div><small>REPORT</small><b data-status={latestInterview.evaluationStatus ?? "unavailable"}>{latestInterview.evaluationStatus ?? "Not requested"}</b></div>
                <strong>{latestInterview.overallScore === null ? "—" : `${Math.round(latestInterview.overallScore)}%`}</strong>
              </div>
              {latestInterview.evaluationStatus === "completed" ? (
                <Button className="dashboard-card-action" variant="outline" render={<Link href={`/history/interview/${encodeURIComponent(latestInterview.id)}`} />}>View interview report <ArrowUpRight /></Button>
              ) : (
                <Button className="dashboard-card-action" variant="outline" render={<Link href={`/history/interview/${encodeURIComponent(latestInterview.id)}`} />}>Open interview history <ArrowUpRight /></Button>
              )}
              {latestAvailableEvaluation && latestAvailableEvaluation.sessionId !== latestInterview.id && latestInterview.evaluationStatus !== "completed" && <Link className="dashboard-previous-report" href={`/history/interview/${encodeURIComponent(latestAvailableEvaluation.sessionId)}`}><span><small>LATEST COMPLETED REPORT</small><b>{latestAvailableEvaluation.position} · {latestAvailableEvaluation.overallScore === null ? "Score unavailable" : `${Math.round(latestAvailableEvaluation.overallScore)} / 100`}</b></span><ArrowUpRight aria-hidden="true" /></Link>}
            </>
          ) : (
            <div className="dashboard-empty-feature"><span><Mic2 /></span><h2 id="dashboard-interview-title">Your first practice session is ready.</h2><p>Choose a role and practice talking through your experience with an adaptive interviewer.</p><Button variant="outline" render={<Link href="/mock-interview/session-context-creation" />}>Set up an interview <ArrowRight /></Button></div>
          )}
        </section>

        <section className="dashboard-panel dashboard-chart-panel dashboard-span-2" id="analytics" aria-labelledby="dashboard-analytics-title">
          <div className="dashboard-panel-heading"><div><p className="dashboard-eyebrow">YOUR HISTORY, IN CONTEXT</p><h2 id="dashboard-analytics-title">Progress across your practice</h2><p>ATS scores compare individual job descriptions. Interview scores reflect different roles and levels.</p></div>
            <div className="dashboard-range-control"><span>Date range</span><Select value={range} onValueChange={(value) => { if (value) changeRange(value as DashboardRange); }}><SelectTrigger aria-label="Dashboard date range" className="dashboard-range-select"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="7d">7 days</SelectItem><SelectItem value="30d">30 days</SelectItem><SelectItem value="90d">90 days</SelectItem><SelectItem value="all">All time</SelectItem></SelectContent></Select></div>
          </div>
          <div className="dashboard-chart-grid">
            <div className="dashboard-chart-card"><div className="dashboard-chart-title"><h3>Resume ATS comparison</h3><span><i className="is-original" />Original <i className="is-tailored" />Tailored</span></div>{analyticsLoading ? <Skeleton className="h-56 w-full" /> : analyticsError ? <div className="dashboard-chart-empty" role="alert">{analyticsError} <Button size="sm" variant="outline" onClick={retryAnalytics}>Retry</Button></div> : analytics && analyticsReady ? <ResumeAnalyticsChart data={analytics} /> : <div className="dashboard-chart-empty">No analytics data for this period.</div>}</div>
            <div className="dashboard-chart-card"><div className="dashboard-chart-title"><h3>Interview evaluation scores</h3><span><i className="is-interview" />Completed evaluations</span></div>{analyticsLoading ? <Skeleton className="h-56 w-full" /> : analyticsError ? <div className="dashboard-chart-empty" role="alert">{analyticsError} <Button size="sm" variant="outline" onClick={retryAnalytics}>Retry</Button></div> : analytics && analyticsReady ? <InterviewAnalyticsChart data={analytics} /> : <div className="dashboard-chart-empty">No evaluation data for this period.</div>}</div>
          </div>
          {analytics && analytics.interviewTypeDistribution.length > 0 && <div className="dashboard-distribution-block"><div><p className="dashboard-eyebrow">PRACTICE MIX</p><h3>Interview types and levels</h3><p>Session counts keep technical, behavioral, and difficulty contexts distinct.</p></div><div className="dashboard-distribution-list">{analytics.interviewTypeDistribution.slice(0, 8).map((item) => <div className="dashboard-distribution-row" key={`${item.interviewType}-${item.difficulty}`}><span><b>{item.interviewType}</b><small>{item.difficulty} level</small></span><strong>{item.count}</strong></div>)}</div></div>}
          {analytics && analytics.competencyAverages.length > 0 && <div className="dashboard-competency-block"><div><p className="dashboard-eyebrow">ASSESSED IN INTERVIEWS</p><h3>Competency snapshots</h3><p>Grouped by interview type and level; read each score with its context.</p></div><div className="dashboard-competency-list">{analytics.competencyAverages.slice(0, 8).map((item) => <div className="dashboard-competency-row" key={`${item.interviewType}-${item.difficulty}-${item.competency}`}><span><b>{item.competency.replaceAll(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase())}</b><small>{item.interviewType} · {item.difficulty} · {item.sampleCount} evaluation{item.sampleCount === 1 ? "" : "s"}</small></span><i><b style={{ width: `${Math.max(0, Math.min(100, item.averageScore))}%` }} /></i><strong>{item.averageScore.toFixed(0)}</strong></div>)}</div></div>}
        </section>

        <section className="dashboard-panel dashboard-skill-panel" aria-labelledby="dashboard-gaps-title">
          <div className="dashboard-panel-heading"><div><p className="dashboard-eyebrow">ROLE-SPECIFIC SIGNALS</p><h2 id="dashboard-gaps-title">Skills to strengthen</h2><p>These appeared as missing or partly supported across your analyzed job descriptions.</p></div><span className="dashboard-panel-icon dashboard-panel-icon--peach"><Target /></span></div>
          {overview.skillGaps.length > 0 && <div className="dashboard-skill-group"><h3>Resume role gaps</h3><div className="dashboard-skill-list">{overview.skillGaps.map((gap) => <div className="dashboard-skill-row" key={gap.skill}><span><b>{gap.skill}</b><small>{gap.missingAnalyses} missing · {gap.partiallySupportedAnalyses} partly supported</small></span><Link href={`/history/resume/${encodeURIComponent(gap.sourceAnalysisId)}`} aria-label={`Open resume report mentioning ${gap.skill}`}><Badge variant="outline">{gap.occurrences} {gap.occurrences === 1 ? "role" : "roles"}</Badge></Link></div>)}</div></div>}
          {overview.interviewWeaknesses.length > 0 && <div className="dashboard-skill-group"><h3>Interview evidence to strengthen</h3><div className="dashboard-skill-list">{overview.interviewWeaknesses.map((weakness) => <div className="dashboard-skill-row" key={weakness.title}><span><b>{weakness.title}</b><small>Observed in {weakness.occurrences} completed {weakness.occurrences === 1 ? "evaluation" : "evaluations"}</small></span><Link href={`/history/interview/${encodeURIComponent(weakness.sessionId)}`} aria-label={`Open interview report for ${weakness.title}`}><Badge variant="outline">Open report</Badge></Link></div>)}</div></div>}
          {overview.skillGaps.length === 0 && overview.interviewWeaknesses.length === 0 && <div className="dashboard-empty-inline"><span><BookOpenCheck /></span><b>No recurring gaps found yet.</b><p>Complete resume analyses or interview evaluations to see role gaps and evidence-based improvement areas.</p></div>}
        </section>

        <section className="dashboard-panel dashboard-recommendations-panel" aria-labelledby="dashboard-recommendations-title">
          <div className="dashboard-panel-heading"><div><p className="dashboard-eyebrow">EXISTING REPORT GUIDANCE</p><h2 id="dashboard-recommendations-title">Your next useful steps</h2><p>Collected from saved resume and interview reports.</p></div><span className="dashboard-panel-icon dashboard-panel-icon--lavender"><Lightbulb /></span></div>
          {overview.recommendations.length ? <div className="dashboard-recommendation-list">{overview.recommendations.slice(0, 5).map((item) => <article className="dashboard-recommendation" key={item.id}><div className="dashboard-recommendation-top"><Badge variant={item.source === "resume" ? "secondary" : "outline"}>{item.source === "resume" ? "Resume report" : "Interview report"}</Badge>{item.priority && <span className={`dashboard-priority dashboard-priority--${item.priority}`}>{item.priority}</span>}</div><h3>{item.skill}</h3><p>{item.action}</p><Link href={item.source === "resume" ? `/history/resume/${encodeURIComponent(item.sourceId)}` : `/history/interview/${encodeURIComponent(item.sourceId)}`}>Open source report <ArrowUpRight /></Link></article>)}</div> : <div className="dashboard-empty-inline"><span><Lightbulb /></span><b>Recommendations appear after your reports.</b><p>Finish a resume analysis or request an interview evaluation to see suggested next steps.</p></div>}
        </section>

        <div className="dashboard-span-2"><DashboardActivity preview={overview.recentActivity} /></div>
      </div>
    </div>
  );
}
