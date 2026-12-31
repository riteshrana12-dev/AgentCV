import client from "../config/prismaClient";
import { Prisma } from "@prisma/client";
import { INTERVIEW_RETENTION_DAYS } from "./retentionPolicy.service";
import { consumeDailyAiInterviewQuota } from "./interviewUsageLimit.service";

const REQUIRED_EVALUATIONS = 3;
const MAX_EVALUATIONS = 4;
const MIN_ANSWERED_QUESTIONS = 3;
const MIN_ASSESSMENT_COVERAGE = 50;
const MAX_TEXT_LENGTH = 2_000;

function historyCutoff(now: Date): Date {
  return new Date(now.getTime() - INTERVIEW_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

type JsonRecord = Record<string, unknown>;

function asRecords(value: unknown): JsonRecord[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is JsonRecord =>
          item !== null && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, MAX_TEXT_LENGTH)
    : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asIndex(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function questionEvidence(evaluation: JsonRecord, turns: Array<{ idx: number; role: string; text: string; wasInterrupted: boolean }>) {
  const turnByIndex = new Map(turns.map((turn) => [turn.idx, turn]));
  const questionEvaluations = asRecords(evaluation.questionEvaluations)
    .filter((item) => item.answered === true && asNumber(item.score) !== null)
    .sort((a, b) => (asNumber(a.score) ?? 100) - (asNumber(b.score) ?? 100))
    .slice(0, 3);

  return questionEvaluations.map((item) => {
    const questionIndex = asIndex(item.turnIndex);
    const answerIndex = asIndex(item.answerTurnIndex);
    const questionTurn = questionIndex === null ? undefined : turnByIndex.get(questionIndex);
    const answerTurn = answerIndex === null ? undefined : turnByIndex.get(answerIndex);
    return {
      turnIndex: questionIndex,
      answerTurnIndex: answerIndex,
      question: asString(questionTurn?.text) ?? asString(item.question),
      candidateAnswer: asString(answerTurn?.text),
      score: asNumber(item.score),
      feedback: asString(item.feedback),
      evidence: asString(item.evidence),
      wasInterrupted: answerTurn?.wasInterrupted ?? false,
    };
  });
}

const eligibleInterviewWhere = (
  userId: string,
  now = new Date(),
): Prisma.InterviewSessionWhereInput => ({
  userId,
  interviewMode: "standard" as const,
  status: "completed" as const,
  endedAt: { gt: historyCutoff(now) },
  evaluation: {
    is: {
      status: "completed" as const,
      answeredQuestions: { gte: MIN_ANSWERED_QUESTIONS },
      assessmentCoverage: { gte: MIN_ASSESSMENT_COVERAGE },
      OR: [
        { completedAt: { gt: historyCutoff(now) } },
        {
          completedAt: null,
          createdAt: { gt: historyCutoff(now) },
        },
      ],
    },
  },
});

export async function getAdaptiveInterviewEligibility(
  userId: string,
  now = new Date(),
) {
  const eligibleEvaluations = await client.interviewSession.count({
    where: eligibleInterviewWhere(userId, now),
  });

  return {
    eligible: eligibleEvaluations >= REQUIRED_EVALUATIONS,
    requiredEvaluations: REQUIRED_EVALUATIONS,
    eligibleEvaluations,
  };
}

export async function prepareAdaptiveInterviewContext(
  userId: string,
  input: { durationMinutes: number; learningTrack?: string },
) {
  const now = new Date();
  const where = eligibleInterviewWhere(userId, now);
  const eligibility = await getAdaptiveInterviewEligibility(userId, now);
  if (!eligibility.eligible) {
    return {
      eligible: false as const,
      requiredEvaluations: eligibility.requiredEvaluations,
      eligibleEvaluations: eligibility.eligibleEvaluations,
    };
  }

  const interviews = await client.interviewSession.findMany({
    where,
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    take: MAX_EVALUATIONS,
    select: {
      id: true,
      position: true,
      interviewType: true,
      difficulty: true,
      startedAt: true,
      turns: {
        orderBy: { idx: "asc" },
        select: { idx: true, role: true, text: true, wasInterrupted: true },
      },
      evaluation: {
        select: {
          id: true,
          overallScore: true,
          assessmentCoverage: true,
          answeredQuestions: true,
          totalQuestions: true,
          questionEvaluations: true,
          competencyEvaluations: true,
          strengths: true,
          weaknesses: true,
          completedAt: true,
        },
      },
    },
  });

  const evaluationIds = interviews.flatMap((interview) =>
    interview.evaluation ? [interview.evaluation.id] : [],
  );
  const roadmaps = await client.learningRoadmap.findMany({
    where: {
      userId,
      generationStatus: "completed",
      sourceEvaluationId: { in: evaluationIds },
      OR: [
        { completedAt: { gt: historyCutoff(now) } },
        {
          completedAt: null,
          generatedAt: { gt: historyCutoff(now) },
        },
        {
          completedAt: null,
          generatedAt: null,
          createdAt: { gt: historyCutoff(now) },
        },
      ],
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: MAX_EVALUATIONS,
    select: {
      id: true,
      sourceEvaluationId: true,
      title: true,
      summary: true,
      status: true,
      generatedAt: true,
      goals: {
        orderBy: { sortOrder: "asc" },
        take: 8,
        select: {
          skill: true,
          title: true,
          rationale: true,
          evidence: true,
          priority: true,
          status: true,
          steps: {
            orderBy: { sortOrder: "asc" },
            take: 8,
            select: { type: true, title: true, description: true, status: true },
          },
        },
      },
    },
  });

  const history = interviews.map((interview) => {
    const evaluation = interview.evaluation;
    if (!evaluation) return null;
    const evaluationData = evaluation as unknown as JsonRecord;
    return {
      interviewId: interview.id,
      evaluationId: evaluation.id,
      position: interview.position,
      interviewType: interview.interviewType,
      difficulty: interview.difficulty,
      completedAt: evaluation.completedAt?.toISOString() ?? null,
      overallScore: evaluation.overallScore,
      assessmentCoverage: evaluation.assessmentCoverage,
      answeredQuestions: evaluation.answeredQuestions,
      totalQuestions: evaluation.totalQuestions,
      competencies: asRecords(evaluation.competencyEvaluations).map((item) => ({
        competency: asString(item.competency),
        score: asNumber(item.score),
        summary: asString(item.summary),
        evidenceTurns: Array.isArray(item.evidenceTurns)
          ? item.evidenceTurns.filter((index): index is number => asIndex(index) !== null)
          : [],
      })),
      strengths: asRecords(evaluation.strengths).map((item) => ({
        title: asString(item.title),
        detail: asString(item.detail),
        evidenceTurns: Array.isArray(item.evidenceTurns)
          ? item.evidenceTurns.filter((index): index is number => asIndex(index) !== null)
          : [],
      })),
      weaknesses: asRecords(evaluation.weaknesses).map((item) => ({
        title: asString(item.title),
        detail: asString(item.detail),
        severity: asString(item.severity),
        evidenceTurns: Array.isArray(item.evidenceTurns)
          ? item.evidenceTurns.filter((index): index is number => asIndex(index) !== null)
          : [],
      })),
      questionEvidence: questionEvidence(evaluationData, interview.turns),
    };
  }).filter((item): item is NonNullable<typeof item> => item !== null);

  return {
    eligible: true as const,
    context: {
      mode: "adaptive" as const,
      durationMinutes: input.durationMinutes,
      learningTrack: input.learningTrack ?? null,
      sourceInterviewCount: history.length,
      interviews: history,
      roadmaps: roadmaps.map((roadmap) => ({
        id: roadmap.id,
        sourceEvaluationId: roadmap.sourceEvaluationId,
        title: roadmap.title,
        summary: roadmap.summary,
        status: roadmap.status,
        generatedAt: roadmap.generatedAt?.toISOString() ?? null,
        goals: roadmap.goals.map((goal) => ({
          skill: goal.skill,
          title: goal.title,
          rationale: goal.rationale,
          evidence: goal.evidence,
          priority: goal.priority,
          status: goal.status,
          steps: goal.steps,
        })),
      })),
    },
  };
}

export async function createAdaptiveInterviewSession(
  userId: string,
  input: { durationMinutes: number; learningTrack?: string },
) {
  const prepared = await prepareAdaptiveInterviewContext(userId, input);
  if (!prepared.eligible) return prepared;

  const context = prepared.context;
  const storedContext = {
    mode: "adaptive",
    duration_minutes: context.durationMinutes,
    learning_track: context.learningTrack,
    sourceInterviewCount: context.sourceInterviewCount,
    interviews: context.interviews,
    roadmaps: context.roadmaps,
  };
  await consumeDailyAiInterviewQuota(userId);
  const session = await client.interviewSession.create({
    data: {
      userId,
      interviewMode: "adaptive",
      adaptiveContext: storedContext as Prisma.InputJsonObject,
      learningTrack: input.learningTrack ?? null,
      position: input.learningTrack?.trim() || "Adaptive practice",
      difficulty: "mid",
      interviewType: "mixed",
      duration: input.durationMinutes,
      jd: "",
      resumeText: null,
      companyName: null,
      focusAreas: input.learningTrack ?? "",
      status: "created",
    },
    select: { id: true },
  });

  return { eligible: true as const, sessionId: session.id, context };
}
