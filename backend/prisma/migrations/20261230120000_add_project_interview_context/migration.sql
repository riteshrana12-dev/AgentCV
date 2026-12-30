ALTER TYPE "InterviewMode" ADD VALUE IF NOT EXISTS 'project';

ALTER TABLE "InterviewSession"
ADD COLUMN "projectContext" JSONB,
ALTER COLUMN "jd" DROP NOT NULL;
