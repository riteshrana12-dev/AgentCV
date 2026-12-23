"use client";

import {
  Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import type { DashboardAnalytics } from "@/types/dashboard";

function shortDate(value: string, interval: DashboardAnalytics["interval"]) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, interval === "month" ? { month: "short", year: "2-digit", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

const tooltipStyle = {
  border: "1px solid var(--border)", borderRadius: 12,
  background: "var(--popover)", color: "var(--popover-foreground)",
  boxShadow: "var(--shadow-offset-sm)", fontSize: 12,
};

export function ResumeAnalyticsChart({ data }: { data: DashboardAnalytics }) {
  const hasScores = data.resumeSeries.some((item) => item.averageOriginalAtsScore !== null || item.averageTailoredAtsScore !== null);
  if (!hasScores) return <div className="dashboard-chart-empty">Completed resume analyses with valid scores will appear here.</div>;
  return (
    <div className="dashboard-chart" role="img" aria-label="Job-specific original and tailored resume ATS score averages over time">
      <p className="sr-only">This chart compares original and tailored ATS scores for analyzed job descriptions. It does not represent a universal career score.</p>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data.resumeSeries} margin={{ top: 10, right: 10, left: -16, bottom: 0 }} accessibilityLayer>
          <defs>
            <linearGradient id="atsOriginalFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#C7B5FF" stopOpacity={0.25} /><stop offset="100%" stopColor="#C7B5FF" stopOpacity={0} /></linearGradient>
            <linearGradient id="atsTailoredFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#D4FA52" stopOpacity={0.25} /><stop offset="100%" stopColor="#D4FA52" stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
          <XAxis dataKey="bucket" tickFormatter={(value: string) => shortDate(value, data.interval)} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => shortDate(String(value), data.interval)} formatter={(value, name) => [value == null ? "Not available" : `${Number(value).toFixed(1)} / 100`, name === "averageOriginalAtsScore" ? "Original ATS" : "Tailored ATS"]} />
          <Area type="monotone" dataKey="averageOriginalAtsScore" name="averageOriginalAtsScore" stroke="#9b86d9" strokeWidth={2.5} fill="url(#atsOriginalFill)" connectNulls={false} dot={{ r: 4, fill: "#9b86d9", stroke: "var(--background)", strokeWidth: 2 }} activeDot={{ r: 6 }} />
          <Area type="monotone" dataKey="averageTailoredAtsScore" name="averageTailoredAtsScore" stroke="#96b72b" strokeWidth={2.5} fill="url(#atsTailoredFill)" connectNulls={false} dot={{ r: 4, fill: "#96b72b", stroke: "var(--background)", strokeWidth: 2 }} activeDot={{ r: 6 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function InterviewAnalyticsChart({ data }: { data: DashboardAnalytics }) {
  const hasScores = data.interviewSeries.some((item) => item.averageScore !== null);
  if (!hasScores) return <div className="dashboard-chart-empty">Completed evaluations with scores will appear here. Missing scores are left blank.</div>;
  return (
    <div className="dashboard-chart" role="img" aria-label="Average score from completed interview evaluations over time">
      <p className="sr-only">Average scores include completed interview evaluations only. Scores reflect different roles and difficulty levels and should be read with their interview context.</p>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data.interviewSeries} margin={{ top: 10, right: 14, left: -16, bottom: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
          <XAxis dataKey="bucket" tickFormatter={(value: string) => shortDate(value, data.interval)} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => shortDate(String(value), data.interval)} formatter={(value) => [value == null ? "Not available" : `${Number(value).toFixed(1)} / 100`, "Completed evaluation average"]} />
          <Line type="monotone" dataKey="averageScore" name="Completed evaluation average" stroke="#8e76d0" strokeWidth={2.5} connectNulls={false} dot={{ r: 3, fill: "#8e76d0" }} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
