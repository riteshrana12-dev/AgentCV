import { Prisma, type Difficulty, type InterviewType } from "@prisma/client";
import client from "../config/prismaClient";
import type {
  DashboardActivity,
  DashboardActivityPage,
  DashboardAnalytics,
  DashboardOverview,
} from "../types/dashboard.types";
import type { ActivityQuery } from "../validation/dashboard.validation";
import {
  actualInterviewDurationSeconds,
  bucketKey,
  buildBucketKeys,
  finiteNumber,
  intervalForRange,
  isValidScore,
  normalizeRecommendation,
  normalizeSkillName,
  rangeStart,
} from "../utils/dashboard.utils";

type Cursor = { createdAt: string; type: "resume" | "interview"; id: string };
type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function validScoreOrNull(value: unknown): number | null {
  return isValidScore(value) ? value : null;
}

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(value?: string): Cursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as Partial<Cursor>;
    if (
      typeof parsed.createdAt !== "string" ||
      Number.isNaN(Date.parse(parsed.createdAt)) ||
      (parsed.type !== "resume" && parsed.type !== "interview") ||
      typeof parsed.id !== "string" ||
      !parsed.id
    )
      throw new Error("Invalid dashboard activity cursor");
    return parsed as Cursor;
  } catch {
    throw new Error("Invalid dashboard activity cursor");
  }
}

function cursorCondition(type: Cursor["type"], cursor: Cursor) {
  const cursorDate = new Date(cursor.createdAt);
  const dateField = type === "interview" ? "startedAt" : "createdAt";
  const beforeCursor = { [dateField]: { lt: cursorDate } };
  const sameTimestamp = { [dateField]: cursorDate };
  const tieOrder = { resume: 0, interview: 1 };
  if (tieOrder[type] < tieOrder[cursor.type]) return beforeCursor;
  if (tieOrder[type] > tieOrder[cursor.type]) {
    return { OR: [beforeCursor, sameTimestamp] };
  }
  return {
    OR: [beforeCursor, { AND: [sameTimestamp, { id: { lt: cursor.id } }] }],
  };
}

function statusForResume(status?: ActivityQuery["status"]): string | undefined {
  if (!status) return undefined;
  if (status === "completed") return "finished";
  if (
    status === "created" ||
    status === "in_progress" ||
    status === "abandoned"
  )
    return "__not_a_resume_status__";
  return status;
}

function statusForInterview(
  status?: ActivityQuery["status"],
): string | undefined {
  if (!status) return undefined;
  if (status === "finished" || status === "pending" || status === "failed")
    return "__not_an_interview_status__";
  return status;
}

async function fetchActivityPage(
  userId: string,
  query: ActivityQuery,
): Promise<DashboardActivityPage> {
  const cursor = decodeCursor(query.cursor);
  const startDate = rangeStart(query.range);
  const resumeStatus = statusForResume(query.status);
  const interviewStatus = statusForInterview(query.status);
  const includeResume =
    query.type !== "interview" && resumeStatus !== "__not_a_resume_status__";
  const includeInterview =
    query.type !== "resume" &&
    interviewStatus !== "__not_an_interview_status__";

  const [resumes, sessions] = await Promise.all([
    includeResume
      ? client.resume.findMany({
          where: {
            userId,
            ...(resumeStatus ? { status: resumeStatus } : {}),
            ...(startDate || cursor
              ? {
                  AND: [
                    ...(startDate ? [{ createdAt: { gte: startDate } }] : []),
                    ...(cursor ? [cursorCondition("resume", cursor)] : []),
                  ],
                }
              : {}),
          },
          select: {
            id: true,
            status: true,
            atsScore: true,
            tailoredAtsScore: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: query.limit + 1,
        })
      : Promise.resolve([]),
    includeInterview
      ? client.interviewSession.findMany({
          where: {
            userId,
            status: { in: ["in_progress", "completed", "abandoned"] },
            turns: { some: {} },
            ...(interviewStatus
              ? {
                  status: interviewStatus as
                    | "created"
                    | "in_progress"
                    | "completed"
                    | "abandoned",
                }
              : {}),
            ...(startDate || cursor
              ? {
                  AND: [
                    ...(startDate ? [{ startedAt: { gte: startDate } }] : []),
                    ...(cursor ? [cursorCondition("interview", cursor)] : []),
                  ],
                }
              : {}),
          },
          select: {
            id: true,
            position: true,
            companyName: true,
            interviewType: true,
            status: true,
            startedAt: true,
            endedAt: true,
            evaluation: { select: { status: true, overallScore: true } },
          },
          orderBy: [{ startedAt: "desc" }, { id: "desc" }],
          take: query.limit + 1,
        })
      : Promise.resolve([]),
  ]);

  const items: DashboardActivity[] = [
    ...resumes.map((resume) => ({
      id: `resume:${resume.id}`,
      sourceId: resume.id,
      type: "resume" as const,
      title: "Resume analysis",
      companyName: null,
      position: null,
      status: resume.status,
      score:
        resume.status === "finished"
          ? (validScoreOrNull(resume.tailoredAtsScore) ??
            validScoreOrNull(resume.atsScore))
          : null,
      createdAt: resume.createdAt.toISOString(),
      updatedAt: resume.updatedAt.toISOString(),
    })),
    ...sessions.map((session) => ({
      id: `interview:${session.id}`,
      sourceId: session.id,
      type: "interview" as const,
      title: "AI interview",
      companyName: session.companyName,
      position: session.position,
      status: session.status,
      score:
        session.evaluation?.status === "completed"
          ? validScoreOrNull(session.evaluation.overallScore)
          : null,
      createdAt: session.startedAt.toISOString(),
      updatedAt: session.endedAt.toISOString(),
    })),
  ];

  items.sort((left, right) => {
    const dateOrder = Date.parse(right.createdAt) - Date.parse(left.createdAt);
    if (dateOrder !== 0) return dateOrder;
    if (left.type !== right.type) return left.type === "resume" ? -1 : 1;
    return right.sourceId.localeCompare(left.sourceId);
  });

  const hasMore = items.length > query.limit;
  const pageItems = items.slice(0, query.limit);
  const last = pageItems.at(-1);
  return {
    items: pageItems,
    hasMore,
    nextCursor:
      hasMore && last
        ? encodeCursor({
            createdAt: last.createdAt,
            type: last.type,
            id: last.sourceId,
          })
        : null,
  };
}

type SkillGapRow = {
  skill: string;
  missing_analyses: number | string;
  partial_analyses: number | string;
  occurrences: number | string;
  most_recent_at: Date;
  source_analysis_id: string;
};

type InterviewWeaknessRow = {
  title: string;
  occurrences: number | string;
  most_recent_at: Date;
  session_id: string;
  evaluation_id: string;
};

async function getSkillGaps(
  userId: string,
): Promise<DashboardOverview["skillGaps"]> {
  const rows = await client.$queryRaw<SkillGapRow[]>(Prisma.sql`
    WITH gap_rows AS (
      SELECT r.id AS source_id, r."createdAt" AS created_at,
             lower(trim(g.skill)) AS normalized, trim(g.skill) AS skill, 'missing' AS kind
      FROM "Resume" r
      JOIN "Suggestion" s ON s."resumeId" = r.id
      CROSS JOIN LATERAL jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(s."missingSkills"->'truly_missing') = 'array'
          THEN s."missingSkills"->'truly_missing' ELSE '[]'::jsonb END
      ) AS g(skill)
      WHERE r."userId" = ${userId} AND r.status = 'finished'

      UNION ALL

      SELECT r.id AS source_id, r."createdAt" AS created_at,
             lower(trim(g.value->>'skill')) AS normalized,
             trim(g.value->>'skill') AS skill, 'partial' AS kind
      FROM "Resume" r
      JOIN "Suggestion" s ON s."resumeId" = r.id
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(s."missingSkills"->'partially_supported') = 'array'
          THEN s."missingSkills"->'partially_supported' ELSE '[]'::jsonb END
      ) AS g(value)
      WHERE r."userId" = ${userId} AND r.status = 'finished'
        AND jsonb_typeof(g.value) = 'object'
    ), deduplicated AS (
      SELECT DISTINCT source_id, created_at, normalized, skill, kind
      FROM gap_rows WHERE normalized <> '' AND skill IS NOT NULL
    )
    SELECT (ARRAY_AGG(skill ORDER BY created_at DESC, skill ASC))[1] AS skill,
      COUNT(DISTINCT source_id) FILTER (WHERE kind = 'missing')::int AS missing_analyses,
      COUNT(DISTINCT source_id) FILTER (WHERE kind = 'partial')::int AS partial_analyses,
      COUNT(DISTINCT source_id)::int AS occurrences,
      MAX(created_at) AS most_recent_at,
      (ARRAY_AGG(source_id ORDER BY created_at DESC, source_id DESC))[1] AS source_analysis_id
    FROM deduplicated
    GROUP BY normalized
    ORDER BY COUNT(DISTINCT source_id) DESC, MAX(created_at) DESC, normalized ASC
    LIMIT 8
  `);

  return rows.map((row) => ({
    skill: normalizeSkillName(row.skill),
    missingAnalyses: Number(row.missing_analyses),
    partiallySupportedAnalyses: Number(row.partial_analyses),
    occurrences: Number(row.occurrences),
    mostRecentAt: row.most_recent_at.toISOString(),
    sourceAnalysisId: row.source_analysis_id,
  }));
}

async function getInterviewWeaknesses(
  userId: string,
): Promise<DashboardOverview["interviewWeaknesses"]> {
  const rows = await client.$queryRaw<InterviewWeaknessRow[]>(Prisma.sql`
    WITH weakness_rows AS (
      SELECT e.id AS evaluation_id, e."sessionId" AS session_id, e."updatedAt" AS updated_at,
        lower(trim(w.value->>'title')) AS normalized, trim(w.value->>'title') AS title
      FROM "InterviewEvaluation" e
      JOIN "InterviewSession" s ON s.id = e."sessionId"
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(e.weaknesses) = 'array' THEN e.weaknesses ELSE '[]'::jsonb END
      ) AS w(value)
      WHERE s."userId" = ${userId} AND e.status = 'completed'
        AND jsonb_typeof(w.value) = 'object'
    ), deduplicated AS (
      SELECT DISTINCT evaluation_id, session_id, updated_at, normalized, title
      FROM weakness_rows WHERE normalized <> '' AND title IS NOT NULL
    )
    SELECT (ARRAY_AGG(title ORDER BY updated_at DESC, title ASC))[1] AS title,
      COUNT(DISTINCT evaluation_id)::int AS occurrences,
      MAX(updated_at) AS most_recent_at,
      (ARRAY_AGG(session_id ORDER BY updated_at DESC, session_id DESC))[1] AS session_id,
      (ARRAY_AGG(evaluation_id ORDER BY updated_at DESC, evaluation_id DESC))[1] AS evaluation_id
    FROM deduplicated
    GROUP BY normalized
    ORDER BY COUNT(DISTINCT evaluation_id) DESC, MAX(updated_at) DESC, normalized ASC
    LIMIT 8
  `);

  return rows.map((row) => ({
    title: row.title,
    occurrences: Number(row.occurrences),
    mostRecentAt: row.most_recent_at.toISOString(),
    sessionId: row.session_id,
    sourceEvaluationId: row.evaluation_id,
  }));
}

type Recommendation = DashboardOverview["recommendations"][number];

function collectRecommendations(
  resumeRows: Array<{
    id: string;
    updatedAt: Date;
    suggestion: Array<{
      projectRecommendation: string;
      projectSuggestionAdvice: string;
      analysis: Prisma.JsonValue | null;
    }>;
  }>,
  evaluationRows: Array<{
    id: string;
    sessionId: string;
    updatedAt: Date;
    weaknesses: Prisma.JsonValue | null;
    recommendations: Prisma.JsonValue | null;
  }>,
): Recommendation[] {
  const all: Recommendation[] = [];
  const add = (item: Recommendation) => {
    const key = normalizeRecommendation(`${item.skill} ${item.action}`);
    if (
      !key ||
      all.some(
        (existing) =>
          normalizeRecommendation(`${existing.skill} ${existing.action}`) ===
          key,
      )
    )
      return;
    all.push(item);
  };

  for (const resume of resumeRows) {
    const suggestion = resume.suggestion[0];
    if (!suggestion) continue;
    const analysis = asObject(suggestion.analysis);
    const strategic = asString(analysis?.strategic_recommendation);
    if (strategic)
      add({
        id: `resume:${resume.id}:strategy`,
        skill: "Resume strategy",
        priority: null,
        action: strategic,
        source: "resume",
        sourceId: resume.id,
        sourceRecordId: resume.id,
        createdAt: resume.updatedAt.toISOString(),
      });
    const projectAdvice = asString(suggestion.projectSuggestionAdvice);
    if (projectAdvice)
      add({
        id: `resume:${resume.id}:project`,
        skill:
          asString(suggestion.projectRecommendation) ??
          "Project recommendations",
        priority: null,
        action: projectAdvice,
        source: "resume",
        sourceId: resume.id,
        sourceRecordId: resume.id,
        createdAt: resume.updatedAt.toISOString(),
      });
  }

  for (const evaluation of evaluationRows) {
    const recommendations = asObject(evaluation.recommendations);
    const roadmap = Array.isArray(recommendations?.roadmap)
      ? recommendations.roadmap
      : [];
    for (const [index, entry] of roadmap.entries()) {
      const row = asObject(entry);
      const skill = asString(row?.skill);
      const action = asString(row?.action);
      if (!skill || !action) continue;
      const priority = asString(row?.priority);
      add({
        id: `interview:${evaluation.id}:roadmap:${index}`,
        skill,
        priority:
          priority && ["low", "medium", "high"].includes(priority.toLowerCase())
            ? priority.toLowerCase()
            : null,
        action,
        source: "interview",
        sourceId: evaluation.sessionId,
        sourceRecordId: evaluation.id,
        createdAt: evaluation.updatedAt.toISOString(),
      });
    }
    const weaknesses = Array.isArray(evaluation.weaknesses)
      ? evaluation.weaknesses
      : [];
    for (const [index, entry] of weaknesses.entries()) {
      const row = asObject(entry);
      const skill = asString(row?.title);
      const action = asString(row?.detail);
      if (!skill || !action) continue;
      const severity = asString(row?.severity);
      add({
        id: `interview:${evaluation.id}:weakness:${index}`,
        skill,
        priority:
          severity && ["low", "medium", "high"].includes(severity.toLowerCase())
            ? severity.toLowerCase()
            : null,
        action,
        source: "interview",
        sourceId: evaluation.sessionId,
        sourceRecordId: evaluation.id,
        createdAt: evaluation.updatedAt.toISOString(),
      });
    }
    const nextSteps = Array.isArray(recommendations?.nextSteps)
      ? recommendations.nextSteps
      : [];
    for (const [index, entry] of nextSteps.entries()) {
      const action = asString(entry);
      if (!action) continue;
      add({
        id: `interview:${evaluation.id}:next-step:${index}`,
        skill: "Interview preparation",
        priority: null,
        action,
        source: "interview",
        sourceId: evaluation.sessionId,
        sourceRecordId: evaluation.id,
        createdAt: evaluation.updatedAt.toISOString(),
      });
    }
  }

  return all
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 8);
}

export async function getDashboardOverview(
  userId: string,
): Promise<DashboardOverview> {
  const [
    resumeCounts,
    resumeScores,
    pairedRows,
    interviewCounts,
    evaluatedCount,
    interviewAverage,
    durationRows,
    latestResume,
    latestInterview,
    latestEvaluation,
    skillGaps,
    interviewWeaknesses,
    recommendationResumeRows,
    recommendationEvaluationRows,
    recentActivity,
  ] = await Promise.all([
    client.resume.groupBy({
      by: ["status"],
      where: { userId },
      _count: { _all: true },
    }),
    Promise.all([
      client.resume.aggregate({
        where: { userId, status: "finished", atsScore: { gte: 0, lte: 100 } },
        _avg: { atsScore: true },
      }),
      client.resume.aggregate({
        where: {
          userId,
          status: "finished",
          tailoredAtsScore: { not: null, gte: 0, lte: 100 },
        },
        _avg: { tailoredAtsScore: true },
      }),
    ]),
    client.$queryRaw<Array<{ average: number | string | null }>>(Prisma.sql`
      SELECT AVG(("tailoredAtsScore" - "atsScore")::double precision) AS average
      FROM "Resume"
      WHERE "userId" = ${userId} AND status = 'finished'
        AND "atsScore" BETWEEN 0 AND 100 AND "tailoredAtsScore" BETWEEN 0 AND 100
    `),
    client.interviewSession.groupBy({
      by: ["status"],
      where: { userId },
      _count: { _all: true },
    }),
    client.interviewEvaluation.count({
      where: { session: { userId }, status: "completed" },
    }),
    client.interviewEvaluation.aggregate({
      where: {
        session: { userId },
        status: "completed",
        overallScore: { not: null, gte: 0, lte: 100 },
      },
      _avg: { overallScore: true },
    }),
    client.$queryRaw<Array<{ seconds: number | string | null }>>(Prisma.sql`
      SELECT SUM(EXTRACT(EPOCH FROM ("endedAt" - "startedAt"))) AS seconds
      FROM "InterviewSession"
      WHERE "userId" = ${userId} AND status IN ('completed', 'abandoned') AND "endedAt" > "startedAt"
    `),
    client.resume.findFirst({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        status: true,
        atsScore: true,
        tailoredAtsScore: true,
        createdAt: true,
        updatedAt: true,
        suggestion: { select: { matchedSkills: true, missingSkills: true } },
      },
    }),
    client.interviewSession.findFirst({
      where: {
        userId,
        status: { in: ["in_progress", "completed", "abandoned"] },
        turns: { some: {} },
      },
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        position: true,
        companyName: true,
        interviewType: true,
        difficulty: true,
        status: true,
        startedAt: true,
        endedAt: true,
        evaluation: {
          select: {
            status: true,
            overallScore: true,
            performanceLevel: true,
            assessmentCoverage: true,
            completedAt: true,
          },
        },
      },
    }),
    client.interviewEvaluation.findFirst({
      where: { session: { userId }, status: "completed" },
      orderBy: [{ completedAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        sessionId: true,
        status: true,
        overallScore: true,
        performanceLevel: true,
        assessmentCoverage: true,
        completedAt: true,
        session: { select: { position: true, companyName: true } },
      },
    }),
    getSkillGaps(userId),
    getInterviewWeaknesses(userId),
    client.resume.findMany({
      where: { userId, status: "finished" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 50,
      select: {
        id: true,
        updatedAt: true,
        suggestion: {
          select: {
            projectRecommendation: true,
            projectSuggestionAdvice: true,
            analysis: true,
          },
        },
      },
    }),
    client.interviewEvaluation.findMany({
      where: { session: { userId }, status: "completed" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 50,
      select: {
        id: true,
        sessionId: true,
        updatedAt: true,
        weaknesses: true,
        recommendations: true,
      },
    }),
    fetchActivityPage(userId, { type: "all", range: "all", limit: 6 }),
  ]);

  const countBy = (
    rows: Array<{ status: string; _count: { _all: number } }>,
    status: string,
  ) => rows.find((row) => row.status === status)?._count._all ?? 0;
  const actualDuration = finiteNumber(durationRows[0]?.seconds);
  const originalAverage = resumeScores[0]._avg.atsScore;
  const tailoredAverage = resumeScores[1]._avg.tailoredAtsScore;
  const pairedAverage = finiteNumber(pairedRows[0]?.average);
  const recentSuggestion = latestResume?.suggestion[0];
  const matchedSkills = recentSuggestion?.matchedSkills ?? [];
  const missingSkills = asObject(recentSuggestion?.missingSkills);
  const trulyMissing = Array.isArray(missingSkills?.truly_missing)
    ? missingSkills.truly_missing.filter(
        (value): value is string =>
          typeof value === "string" && Boolean(value.trim()),
      )
    : [];
  const partialMissing = Array.isArray(missingSkills?.partially_supported)
    ? missingSkills.partially_supported.filter((value) =>
        asString(asObject(value)?.skill),
      ).length
    : 0;
  const interviewDuration = latestInterview
    ? actualInterviewDurationSeconds(
        latestInterview.status,
        latestInterview.startedAt,
        latestInterview.endedAt,
      )
    : null;

  return {
    summary: {
      totalResumeAnalyses: resumeCounts.reduce(
        (sum, row) => sum + row._count._all,
        0,
      ),
      completedResumeAnalyses: countBy(resumeCounts, "finished"),
      pendingResumeAnalyses: countBy(resumeCounts, "pending"),
      failedResumeAnalyses: countBy(resumeCounts, "failed"),
      totalInterviews: interviewCounts.reduce(
        (sum, row) => sum + row._count._all,
        0,
      ),
      completedInterviews: countBy(interviewCounts, "completed"),
      inProgressInterviews:
        countBy(interviewCounts, "in_progress") +
        countBy(interviewCounts, "created"),
      evaluatedInterviews: evaluatedCount,
      averageOriginalAtsScore: validScoreOrNull(originalAverage),
      averageTailoredAtsScore: validScoreOrNull(tailoredAverage),
      averageAtsImprovement: pairedAverage,
      averageInterviewScore: validScoreOrNull(
        interviewAverage._avg.overallScore,
      ),
      totalInterviewDurationSeconds:
        actualDuration === null ? null : Math.round(actualDuration),
    },
    latestResumeAnalysis: latestResume
      ? {
          id: latestResume.id,
          originalAtsScore:
            latestResume.status === "finished"
              ? validScoreOrNull(latestResume.atsScore)
              : null,
          tailoredAtsScore:
            latestResume.status === "finished"
              ? validScoreOrNull(latestResume.tailoredAtsScore)
              : null,
          atsImprovement:
            latestResume.status === "finished" &&
            isValidScore(latestResume.atsScore) &&
            isValidScore(latestResume.tailoredAtsScore)
              ? latestResume.tailoredAtsScore - latestResume.atsScore
              : null,
          status: latestResume.status,
          matchedSkillCount: matchedSkills.length,
          missingSkillCount: trulyMissing.length + partialMissing,
          createdAt: latestResume.createdAt.toISOString(),
          updatedAt: latestResume.updatedAt.toISOString(),
        }
      : null,
    latestInterview: latestInterview
      ? {
          id: latestInterview.id,
          position: latestInterview.position,
          companyName: latestInterview.companyName,
          interviewType: latestInterview.interviewType,
          difficulty: latestInterview.difficulty,
          status: latestInterview.status,
          evaluationStatus: latestInterview.evaluation?.status ?? null,
          actualDurationSeconds: interviewDuration,
          overallScore:
            latestInterview.evaluation?.status === "completed"
              ? validScoreOrNull(latestInterview.evaluation.overallScore)
              : null,
          performanceLevel:
            latestInterview.evaluation?.status === "completed"
              ? latestInterview.evaluation.performanceLevel
              : null,
          assessmentCoverage:
            latestInterview.evaluation?.status === "completed"
              ? validScoreOrNull(latestInterview.evaluation.assessmentCoverage)
              : null,
          createdAt: latestInterview.startedAt.toISOString(),
          completedAt:
            latestInterview.status === "completed" ||
            latestInterview.status === "abandoned"
              ? latestInterview.endedAt.toISOString()
              : null,
        }
      : null,
    latestAvailableEvaluation: latestEvaluation
      ? {
          id: latestEvaluation.id,
          sessionId: latestEvaluation.sessionId,
          position: latestEvaluation.session.position,
          companyName: latestEvaluation.session.companyName,
          status: latestEvaluation.status,
          overallScore:
            latestEvaluation.status === "completed"
              ? validScoreOrNull(latestEvaluation.overallScore)
              : null,
          performanceLevel:
            latestEvaluation.status === "completed"
              ? latestEvaluation.performanceLevel
              : null,
          assessmentCoverage:
            latestEvaluation.status === "completed"
              ? validScoreOrNull(latestEvaluation.assessmentCoverage)
              : null,
          completedAt:
            latestEvaluation.status === "completed"
              ? (latestEvaluation.completedAt?.toISOString() ?? null)
              : null,
        }
      : null,
    skillGaps,
    interviewWeaknesses,
    recommendations: collectRecommendations(
      recommendationResumeRows,
      recommendationEvaluationRows,
    ),
    recentActivity: recentActivity.items,
  };
}

type ResumeBucket = {
  bucket: string;
  total: number | string;
  completed: number | string;
  original_average: number | string | null;
  tailored_average: number | string | null;
  paired_improvement: number | string | null;
};
type InterviewBucket = {
  bucket: string;
  total: number | string;
  completed: number | string;
  evaluated: number | string;
  average_score: number | string | null;
};

export async function getDashboardAnalytics(
  userId: string,
  range: "7d" | "30d" | "90d" | "all",
): Promise<DashboardAnalytics> {
  const interval = intervalForRange(range);
  const start = rangeStart(range);
  const dateFilterResume = start
    ? Prisma.sql`AND r."createdAt" >= ${start}`
    : Prisma.empty;
  const dateFilterInterview = start
    ? Prisma.sql`AND s."startedAt" >= ${start}`
    : Prisma.empty;
  const resumePromise = client.$queryRaw<ResumeBucket[]>(Prisma.sql`
    SELECT to_char(date_trunc(${interval}, r."createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS bucket,
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE r.status = 'finished')::int AS completed,
      AVG(r."atsScore"::double precision) FILTER (WHERE r.status = 'finished' AND r."atsScore" BETWEEN 0 AND 100) AS original_average,
      AVG(r."tailoredAtsScore"::double precision) FILTER (WHERE r.status = 'finished' AND r."tailoredAtsScore" BETWEEN 0 AND 100) AS tailored_average,
      AVG((r."tailoredAtsScore" - r."atsScore")::double precision) FILTER (WHERE r.status = 'finished' AND r."atsScore" BETWEEN 0 AND 100 AND r."tailoredAtsScore" BETWEEN 0 AND 100) AS paired_improvement
    FROM "Resume" r WHERE r."userId" = ${userId} ${dateFilterResume}
    GROUP BY 1 ORDER BY 1 ASC
  `);
  const interviewPromise = client.$queryRaw<InterviewBucket[]>(Prisma.sql`
    SELECT to_char(date_trunc(${interval}, s."startedAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS bucket,
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE s.status = 'completed')::int AS completed,
      COUNT(*) FILTER (WHERE e.status = 'completed')::int AS evaluated,
      AVG(e."overallScore"::double precision) FILTER (WHERE e.status = 'completed' AND e."overallScore" BETWEEN 0 AND 100) AS average_score
    FROM "InterviewSession" s
    LEFT JOIN "InterviewEvaluation" e ON e."sessionId" = s.id
    WHERE s."userId" = ${userId} ${dateFilterInterview}
    GROUP BY 1 ORDER BY 1 ASC
  `);
  const typePromise = client.interviewSession.groupBy({
    by: ["interviewType", "difficulty"],
    where: { userId, ...(start ? { startedAt: { gte: start } } : {}) },
    _count: { _all: true },
  });
  const competencyPromise = client.$queryRaw<
    Array<{
      interview_type: InterviewType;
      difficulty: Difficulty;
      competency: string;
      average_score: number | string;
      sample_count: number | string;
    }>
  >(Prisma.sql`
    SELECT s."interviewType" AS interview_type, s.difficulty, scores.key AS competency,
      AVG(scores.value::double precision) AS average_score, COUNT(*)::int AS sample_count
    FROM "InterviewEvaluation" e
    JOIN "InterviewSession" s ON s.id = e."sessionId"
    CROSS JOIN LATERAL jsonb_each_text(
      CASE WHEN jsonb_typeof(e."dimensionScores") = 'object' THEN e."dimensionScores" ELSE '{}'::jsonb END
    ) AS scores(key, value)
    WHERE s."userId" = ${userId} AND e.status = 'completed'
      AND scores.value ~ '^[0-9]+([.][0-9]+)?$'
      AND scores.value::double precision BETWEEN 0 AND 100
      ${start ? Prisma.sql`AND s."startedAt" >= ${start}` : Prisma.empty}
    GROUP BY s."interviewType", s.difficulty, scores.key
    ORDER BY s."interviewType", s.difficulty, scores.key
  `);
  const [resumeRows, interviewRows, typeRows, competencyRows] =
    await Promise.all([
      resumePromise,
      interviewPromise,
      typePromise,
      competencyPromise,
    ]);

  const now = new Date();
  const firstBucket = [resumeRows[0]?.bucket, interviewRows[0]?.bucket]
    .filter(Boolean)
    .sort()[0];
  const allStart =
    range === "all" && firstBucket
      ? new Date(`${firstBucket}T00:00:00.000Z`)
      : start;
  const keys = buildBucketKeys(range, interval, allStart, now);
  const resumeByBucket = new Map(resumeRows.map((row) => [row.bucket, row]));
  const interviewByBucket = new Map(
    interviewRows.map((row) => [row.bucket, row]),
  );

  return {
    range,
    interval,
    from: allStart?.toISOString() ?? null,
    to: now.toISOString(),
    resumeSeries: keys.map((bucket) => {
      const row = resumeByBucket.get(bucket);
      return {
        bucket,
        total: Number(row?.total ?? 0),
        completed: Number(row?.completed ?? 0),
        averageOriginalAtsScore: finiteNumber(row?.original_average),
        averageTailoredAtsScore: finiteNumber(row?.tailored_average),
        averagePairedImprovement: finiteNumber(row?.paired_improvement),
      };
    }),
    interviewSeries: keys.map((bucket) => {
      const row = interviewByBucket.get(bucket);
      return {
        bucket,
        total: Number(row?.total ?? 0),
        completed: Number(row?.completed ?? 0),
        evaluated: Number(row?.evaluated ?? 0),
        averageScore: finiteNumber(row?.average_score),
      };
    }),
    interviewTypeDistribution: typeRows.map((row) => ({
      interviewType: row.interviewType,
      difficulty: row.difficulty,
      count: row._count._all,
    })),
    competencyAverages: competencyRows.map((row) => ({
      interviewType: row.interview_type,
      difficulty: row.difficulty,
      competency: row.competency,
      averageScore: Number(row.average_score),
      sampleCount: Number(row.sample_count),
    })),
  };
}

export async function getDashboardActivity(
  userId: string,
  query: ActivityQuery,
): Promise<DashboardActivityPage> {
  return fetchActivityPage(userId, query);
}
