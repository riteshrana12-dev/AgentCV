ALTER TABLE "LearningRoadmap"
ADD COLUMN "jobId" TEXT;

CREATE UNIQUE INDEX "LearningRoadmap_jobId_key"
ON "LearningRoadmap"("jobId");
