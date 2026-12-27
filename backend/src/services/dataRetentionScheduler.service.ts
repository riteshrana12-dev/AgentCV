import { deleteExpiredUserData } from "./dataRetention.service";
import { randomUUID } from "node:crypto";

const RETENTION_CHECK_INTERVAL_MS = 15 * 60 * 1000;
let cleanupInProgress = false;

async function runRetentionCleanup(): Promise<void> {
  if (cleanupInProgress) return;
  cleanupInProgress = true;
  const runId = randomUUID();
  const startedAt = Date.now();

  try {
    const result = await deleteExpiredUserData();
    console.info(
      "Retention cleanup finished | run_id=%s | duration_ms=%d | resumes_deleted=%d | interview_sessions_deleted=%d | roadmaps_deleted=%d | failures=%d",
      runId,
      Date.now() - startedAt,
      result.resumesDeleted,
      result.interviewsDeleted,
      result.roadmapsDeleted,
      result.failures.length,
    );
    for (const failure of result.failures) {
      console.error(
        "Retention cleanup category failed | run_id=%s | category=%s | error_type=%s",
        runId,
        failure.category,
        failure.errorType,
      );
    }
  } catch (error) {
    console.error(
      "Scheduled user data retention cleanup failed | run_id=%s | duration_ms=%d | error_type=%s",
      runId,
      Date.now() - startedAt,
      error instanceof Error ? error.name : "unknown_error",
    );
  } finally {
    cleanupInProgress = false;
  }
}

export function startDataRetentionScheduler(): NodeJS.Timeout {
  void runRetentionCleanup();
  const timer = setInterval(
    () => void runRetentionCleanup(),
    RETENTION_CHECK_INTERVAL_MS,
  );
  timer.unref();
  return timer;
}
