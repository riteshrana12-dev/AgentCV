CREATE INDEX IF NOT EXISTS "Resume_userId_status_createdAt_idx"
ON "Resume" ("userId", status, "createdAt");

CREATE INDEX IF NOT EXISTS "InterviewSession_userId_status_startedAt_idx"
ON "InterviewSession" ("userId", status, "startedAt");
