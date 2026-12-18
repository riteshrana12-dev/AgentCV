"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, FileText, Mic2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { loadDashboardActivity } from "@/services/dashboard.service";
import type { DashboardActivity as ActivityItem, DashboardRange } from "@/types/dashboard";

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function statusLabel(status: string) {
  if (status === "finished") return "Completed";
  if (status === "in_progress") return "In progress";
  return status.replaceAll("_", " ");
}

export function DashboardActivity({ preview }: { preview: ActivityItem[] }) {
  const [type, setType] = useState<"all" | "resume" | "interview">("all");
  const [status, setStatus] = useState("all");
  const [range, setRange] = useState<DashboardRange>("all");
  const [items, setItems] = useState(preview);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboardActivity({ type, status, range, limit: 8 }, controller.signal)
      .then((page) => {
        setItems(page.items);
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError((cause as { response?: { data?: { message?: string } } }).response?.data?.message ?? "Activity could not be loaded.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [type, status, range, refreshKey]);

  function updateType(value: "all" | "resume" | "interview") {
    setType(value);
    setLoading(true);
    setError("");
  }

  function updateStatus(value: string) {
    setStatus(value);
    setLoading(true);
    setError("");
  }

  function updateRange(value: DashboardRange) {
    setRange(value);
    setLoading(true);
    setError("");
  }

  function retry() {
    setLoading(true);
    setError("");
    setRefreshKey((key) => key + 1);
  }

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await loadDashboardActivity({ type, status, range, limit: 8, cursor });
      setItems((current) => [...current, ...page.items]);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (cause) {
      setError((cause as { response?: { data?: { message?: string } } }).response?.data?.message ?? "More activity could not be loaded.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className="dashboard-panel dashboard-activity-panel" aria-labelledby="dashboard-activity-title">
      <div className="dashboard-panel-heading"><div><p className="dashboard-eyebrow">YOUR TIMELINE</p><h2 id="dashboard-activity-title">Recent activity</h2><p>Resume and interview sessions saved to your history.</p></div><button type="button" className="dashboard-heading-mark cursor-pointer" aria-label={collapsed ? "Expand recent activity" : "Collapse recent activity"} aria-expanded={!collapsed} aria-controls="dashboard-activity-content" onClick={() => setCollapsed((value) => !value)}><ArrowDown className={collapsed ? "rotate-180" : ""} /></button></div>
      <div id="dashboard-activity-content" hidden={collapsed}>
      <div className="dashboard-activity-filters" aria-label="Filter activity">
        <label>Type<Select value={type} onValueChange={(value) => { if (value) updateType(value as typeof type); }}><SelectTrigger aria-label="Filter activity by type" className="dashboard-filter-select"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All activity</SelectItem><SelectItem value="resume">Resume</SelectItem><SelectItem value="interview">Interviews</SelectItem></SelectContent></Select></label>
        <label>Status<Select value={status} onValueChange={(value) => { if (value) updateStatus(value); }}><SelectTrigger aria-label="Filter activity by status" className="dashboard-filter-select"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="completed">Completed</SelectItem><SelectItem value="pending">Pending</SelectItem><SelectItem value="failed">Failed</SelectItem><SelectItem value="created">Created</SelectItem><SelectItem value="in_progress">In progress</SelectItem><SelectItem value="abandoned">Stopped</SelectItem></SelectContent></Select></label>
        <label>Date<Select value={range} onValueChange={(value) => { if (value) updateRange(value as DashboardRange); }}><SelectTrigger aria-label="Filter activity by date range" className="dashboard-filter-select"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Any time</SelectItem><SelectItem value="7d">Last 7 days</SelectItem><SelectItem value="30d">Last 30 days</SelectItem><SelectItem value="90d">Last 90 days</SelectItem></SelectContent></Select></label>
      </div>

      {error && <div className="dashboard-inline-error" role="alert"><p>{error}</p><Button size="sm" variant="outline" onClick={retry}>Retry</Button></div>}
      {loading ? (
        <div className="dashboard-activity-list" aria-label="Loading recent activity">{Array.from({ length: 3 }, (_, index) => <div className="dashboard-activity-skeleton" key={index}><i /><span /><b /></div>)}</div>
      ) : items.length === 0 ? (
        <div className="dashboard-empty-inline"><span><FileText /></span><b>No activity for these filters.</b><p>Try a wider date range or begin with a resume review or practice interview.</p></div>
      ) : (
        <>
          <div className="dashboard-activity-list">
            {items.map((item) => {
              const href = item.type === "resume" ? `/history/resume/${encodeURIComponent(item.sourceId)}` : `/history/interview/${encodeURIComponent(item.sourceId)}`;
              const Icon = item.type === "resume" ? FileText : Mic2;
              return (
                <Link className="dashboard-activity-row" href={href} key={item.id}>
                  <span className={`dashboard-activity-icon dashboard-activity-icon--${item.type}`}><Icon aria-hidden="true" /></span>
                  <span className="dashboard-activity-main"><b>{item.position || item.title}</b><small>{item.type === "resume" ? "Resume analysis" : [item.companyName, item.title].filter(Boolean).join(" · ")}</small></span>
                  <span className="dashboard-activity-state"><i data-status={item.status} />{statusLabel(item.status)}</span>
                  <span className="dashboard-activity-score">{item.score === null ? "—" : `${Math.round(item.score)} / 100`}</span>
                  <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                  <ArrowUpRight className="dashboard-activity-open" aria-hidden="true" />
                </Link>
              );
            })}
          </div>
          {hasMore && <div className="dashboard-load-more"><Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore}>{loadingMore ? "Loading…" : "Load more activity"}<ArrowDown /></Button></div>}
        </>
      )}
      </div>
    </section>
  );
}
