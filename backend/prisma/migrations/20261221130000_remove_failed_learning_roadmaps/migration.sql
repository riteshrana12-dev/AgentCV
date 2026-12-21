-- Failed generation attempts are transient and do not contain a usable roadmap.
-- Remove legacy failed rows; the roadmap service now deletes failed attempts as they occur.
DELETE FROM "LearningRoadmap"
WHERE "generationStatus" = 'failed';
