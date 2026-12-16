export type DashboardRange = "7d" | "30d" | "90d" | "all";

export function isValidScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

export function average(values: Array<number | null | undefined>): number | null {
  const valid = values.filter(isValidScore);
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

export function averagePairedImprovements(
  pairs: Array<{ original: number | null; tailored: number | null }>,
): number | null {
  const deltas = pairs
    .filter((pair) => isValidScore(pair.original) && isValidScore(pair.tailored))
    .map((pair) => (pair.tailored as number) - (pair.original as number));
  if (deltas.length === 0) return null;
  return deltas.reduce((sum, delta) => sum + delta, 0) / deltas.length;
}

export function normalizeSkillName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function normalizeRecommendation(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function actualInterviewDurationSeconds(
  status: string,
  startedAt: Date,
  endedAt: Date,
): number | null {
  if (status !== "completed" && status !== "abandoned") return null;
  const elapsed = Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000);
  return elapsed > 0 ? elapsed : null;
}

export function rangeStart(range: DashboardRange, now = new Date()): Date | null {
  if (range === "all") return null;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const days = Number.parseInt(range, 10);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return start;
}

export function intervalForRange(range: DashboardRange): "day" | "week" | "month" {
  if (range === "all") return "month";
  if (range === "90d") return "week";
  return "day";
}

export function bucketKey(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return date.toISOString().slice(0, 10);
}

export function buildBucketKeys(
  range: DashboardRange,
  interval: "day" | "week" | "month",
  from: Date | null,
  to = new Date(),
): string[] {
  if (!from) return [];
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  if (interval === "week") cursor.setUTCDate(cursor.getUTCDate() - ((cursor.getUTCDay() + 6) % 7));
  if (interval === "month") cursor.setUTCDate(1);
  const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
  const result: string[] = [];
  while (cursor <= end) {
    result.push(bucketKey(cursor));
    if (interval === "day") cursor.setUTCDate(cursor.getUTCDate() + 1);
    else if (interval === "week") cursor.setUTCDate(cursor.getUTCDate() + 7);
    else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return result;
}

export function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
