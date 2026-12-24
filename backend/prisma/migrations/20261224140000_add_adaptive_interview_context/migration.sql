CREATE TYPE "InterviewMode" AS ENUM ('standard', 'adaptive');

ALTER TABLE "InterviewSession"
ADD COLUMN "interviewMode" "InterviewMode" NOT NULL DEFAULT 'standard',
ADD COLUMN "adaptiveContext" JSONB,
ADD COLUMN "learningTrack" TEXT;
