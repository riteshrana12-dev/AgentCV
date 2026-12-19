-- CreateEnum
CREATE TYPE "LearningRoadmapStatus" AS ENUM ('active', 'completed', 'archived');

-- CreateEnum
CREATE TYPE "LearningRoadmapGenerationStatus" AS ENUM ('queued', 'processing', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "LearningRoadmapGoalStatus" AS ENUM ('not_started', 'in_progress', 'completed');

-- CreateEnum
CREATE TYPE "LearningRoadmapPriority" AS ENUM ('high', 'medium', 'low');

-- CreateEnum
CREATE TYPE "LearningRoadmapStepType" AS ENUM ('learn', 'practice', 'reflect', 'reassess');

-- CreateEnum
CREATE TYPE "LearningRoadmapResourceType" AS ENUM ('youtube', 'documentation', 'article', 'course', 'other');

-- CreateTable
CREATE TABLE "LearningRoadmap" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceEvaluationId" TEXT,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "status" "LearningRoadmapStatus" NOT NULL DEFAULT 'active',
    "generationStatus" "LearningRoadmapGenerationStatus" NOT NULL DEFAULT 'queued',
    "generationError" TEXT,
    "generatedAt" TIMESTAMP(3),
    "targetDurationWeeks" INTEGER,
    "weeklyCommitmentMins" INTEGER,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningRoadmap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningRoadmapGoal" (
    "id" TEXT NOT NULL,
    "roadmapId" TEXT NOT NULL,
    "skill" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "evidence" TEXT,
    "priority" "LearningRoadmapPriority" NOT NULL DEFAULT 'medium',
    "status" "LearningRoadmapGoalStatus" NOT NULL DEFAULT 'not_started',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningRoadmapGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningRoadmapStep" (
    "id" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "type" "LearningRoadmapStepType" NOT NULL DEFAULT 'learn',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "estimatedMinutes" INTEGER,
    "status" "LearningRoadmapGoalStatus" NOT NULL DEFAULT 'not_started',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningRoadmapStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningRoadmapResource" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "type" "LearningRoadmapResourceType" NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "description" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LearningRoadmapResource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LearningRoadmap_userId_status_updatedAt_idx" ON "LearningRoadmap"("userId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "LearningRoadmap_sourceEvaluationId_idx" ON "LearningRoadmap"("sourceEvaluationId");

-- CreateIndex
CREATE INDEX "LearningRoadmapGoal_roadmapId_sortOrder_idx" ON "LearningRoadmapGoal"("roadmapId", "sortOrder");

-- CreateIndex
CREATE INDEX "LearningRoadmapGoal_roadmapId_status_idx" ON "LearningRoadmapGoal"("roadmapId", "status");

-- CreateIndex
CREATE INDEX "LearningRoadmapStep_goalId_sortOrder_idx" ON "LearningRoadmapStep"("goalId", "sortOrder");

-- CreateIndex
CREATE INDEX "LearningRoadmapStep_goalId_status_idx" ON "LearningRoadmapStep"("goalId", "status");

-- CreateIndex
CREATE INDEX "LearningRoadmapResource_stepId_idx" ON "LearningRoadmapResource"("stepId");

-- AddForeignKey
ALTER TABLE "LearningRoadmap" ADD CONSTRAINT "LearningRoadmap_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningRoadmap" ADD CONSTRAINT "LearningRoadmap_sourceEvaluationId_fkey" FOREIGN KEY ("sourceEvaluationId") REFERENCES "InterviewEvaluation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningRoadmapGoal" ADD CONSTRAINT "LearningRoadmapGoal_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "LearningRoadmap"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningRoadmapStep" ADD CONSTRAINT "LearningRoadmapStep_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "LearningRoadmapGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningRoadmapResource" ADD CONSTRAINT "LearningRoadmapResource_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "LearningRoadmapStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;
