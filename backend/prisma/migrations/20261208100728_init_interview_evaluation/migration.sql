-- CreateEnum
CREATE TYPE "InterviewEvaluationStatus" AS ENUM ('queued', 'processing', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "InterviewPerformanceLevel" AS ENUM ('exceptional', 'strong', 'competent', 'developing', 'insufficient_data');

-- CreateTable
CREATE TABLE "InterviewEvaluation" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "status" "InterviewEvaluationStatus" NOT NULL DEFAULT 'queued',
    "overallScore" DOUBLE PRECISION,
    "performanceLevel" "InterviewPerformanceLevel",
    "executiveSummary" TEXT,
    "assessmentCoverage" DOUBLE PRECISION,
    "dimensionScores" JSONB,
    "totalQuestions" INTEGER,
    "answeredQuestions" INTEGER,
    "questionEvaluations" JSONB,
    "competencyEvaluations" JSONB,
    "communicationAnalysis" JSONB,
    "strengths" JSONB,
    "weaknesses" JSONB,
    "speechAnalytics" JSONB,
    "jobAlignmentScore" DOUBLE PRECISION,
    "jobAlignmentAnalysis" JSONB,
    "resumeClaimEvaluations" JSONB,
    "typeSpecificAnalysis" JSONB,
    "recommendations" JSONB,
    "jobId" TEXT,
    "modelUsed" TEXT,
    "errorMessage" TEXT,
    "schemaVersion" TEXT NOT NULL DEFAULT '1',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InterviewEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InterviewEvaluation_sessionId_key" ON "InterviewEvaluation"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "InterviewEvaluation_jobId_key" ON "InterviewEvaluation"("jobId");

-- CreateIndex
CREATE INDEX "InterviewEvaluation_status_createdAt_idx" ON "InterviewEvaluation"("status", "createdAt");

-- CreateIndex
CREATE INDEX "InterviewEvaluation_completedAt_idx" ON "InterviewEvaluation"("completedAt");

-- AddForeignKey
ALTER TABLE "InterviewEvaluation" ADD CONSTRAINT "InterviewEvaluation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "InterviewSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
