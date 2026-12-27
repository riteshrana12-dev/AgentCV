ALTER TABLE "LearningRoadmap"
DROP CONSTRAINT "LearningRoadmap_sourceEvaluationId_fkey";

ALTER TABLE "LearningRoadmap"
ADD CONSTRAINT "LearningRoadmap_sourceEvaluationId_fkey"
FOREIGN KEY ("sourceEvaluationId")
REFERENCES "InterviewEvaluation"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;
