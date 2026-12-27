ALTER TABLE "Resume"
ADD COLUMN "completedAt" TIMESTAMP(3),
ADD COLUMN "retentionClaimedAt" TIMESTAMP(3),
ADD COLUMN "retentionClaimToken" TEXT;

UPDATE "Resume"
SET "completedAt" = "updatedAt"
WHERE "status" IN ('finished', 'failed');

CREATE INDEX "Resume_completedAt_idx" ON "Resume"("completedAt");
