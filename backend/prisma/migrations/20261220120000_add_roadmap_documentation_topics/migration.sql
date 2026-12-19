ALTER TABLE "LearningRoadmapStep"
ADD COLUMN "documentationTopics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
