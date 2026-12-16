import assert from "node:assert/strict";
import test from "node:test";
import {
  actualInterviewDurationSeconds,
  average,
  averagePairedImprovements,
  buildBucketKeys,
  intervalForRange,
  isValidScore,
  normalizeRecommendation,
  normalizeSkillName,
  rangeStart,
} from "./dashboard.utils";

test("score helpers retain legitimate zeroes and ignore missing or invalid scores", () => {
  assert.equal(isValidScore(0), true);
  assert.equal(average([null, -1, 0, 80]), 40);
  assert.equal(average([null, 101]), null);
});

test("paired ATS improvement uses only same-record pairs", () => {
  assert.equal(
    averagePairedImprovements([
      { original: 60, tailored: 80 },
      { original: 70, tailored: 75 },
      { original: 90, tailored: null },
    ]),
    12.5,
  );
  assert.equal(averagePairedImprovements([{ original: 0, tailored: 0 }]), 0);
});

test("skill and recommendation normalization is conservative", () => {
  assert.equal(normalizeSkillName("  Node   .js "), "Node .js");
  assert.equal(normalizeRecommendation(" Redis, caching! "), "redis caching");
  assert.notEqual(normalizeRecommendation("Node.js"), normalizeRecommendation("Node"));
});

test("only terminal interview sessions contribute actual elapsed duration", () => {
  const started = new Date("2026-12-01T10:00:00.000Z");
  assert.equal(actualInterviewDurationSeconds("completed", started, new Date(started.getTime() + 125_000)), 125);
  assert.equal(actualInterviewDurationSeconds("in_progress", started, new Date(started.getTime() + 125_000)), null);
  assert.equal(actualInterviewDurationSeconds("completed", started, started), null);
});

test("analytics ranges produce chronological buckets", () => {
  const now = new Date("2026-12-07T10:00:00.000Z");
  const start = rangeStart("7d", now);
  assert.equal(start?.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(intervalForRange("90d"), "week");
  assert.deepEqual(buildBucketKeys("7d", "day", start, now), [
    "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07",
  ]);
  assert.equal(rangeStart("all", now), null);
});
