const DAY_MS = 24 * 60 * 60 * 1000;

export const RESUME_RETENTION_DAYS = 15;
export const INTERVIEW_RETENTION_DAYS = 30;

function addRetentionDays(anchor: Date, days: number): Date {
  return new Date(anchor.getTime() + days * DAY_MS);
}

export function getResumeExpiresAt(input: {
  completedAt: Date | null;
  createdAt: Date;
}): Date {
  return addRetentionDays(input.completedAt ?? input.createdAt, RESUME_RETENTION_DAYS);
}

type EvaluationRetentionInput = {
  completedAt: Date | null;
  createdAt: Date;
} | null;

function sessionExpiry(session: {
  status: string;
  startedAt: Date;
  endedAt: Date | null;
}): Date {
  const anchor = ["completed", "abandoned"].includes(session.status)
    ? session.endedAt ?? session.startedAt
    : session.startedAt;
  return addRetentionDays(anchor, INTERVIEW_RETENTION_DAYS);
}

function earlierDate(first: Date, second: Date): Date {
  return first <= second ? first : second;
}

export function getInterviewExpiresAt(
  session: {
    status: string;
    startedAt: Date;
    endedAt: Date | null;
  },
  evaluation: EvaluationRetentionInput,
): Date {
  const expiresAt = sessionExpiry(session);
  if (!evaluation) return expiresAt;
  const evaluationExpiresAt = addRetentionDays(
    evaluation.completedAt ?? evaluation.createdAt,
    INTERVIEW_RETENTION_DAYS,
  );
  return earlierDate(expiresAt, evaluationExpiresAt);
}

export function getEvaluationExpiresAt(input: {
  completedAt: Date | null;
  createdAt: Date;
}, session?: {
  status: string;
  startedAt: Date;
  endedAt: Date | null;
} | null): Date {
  const anchor = input.completedAt ?? input.createdAt;
  const evaluationExpiresAt = addRetentionDays(anchor, INTERVIEW_RETENTION_DAYS);
  return session
    ? earlierDate(evaluationExpiresAt, sessionExpiry(session))
    : evaluationExpiresAt;
}

export function getRoadmapExpiresAt(input: {
  completedAt: Date | null;
  generatedAt: Date | null;
  createdAt: Date;
  sourceEvaluation?: {
    completedAt: Date | null;
    createdAt: Date;
    session?: {
      status: string;
      startedAt: Date;
      endedAt: Date | null;
    } | null;
  } | null;
}): Date {
  const roadmapExpiry = addRetentionDays(
    input.completedAt ?? input.generatedAt ?? input.createdAt,
    INTERVIEW_RETENTION_DAYS,
  );
  if (!input.sourceEvaluation) return roadmapExpiry;

  const sourceExpiry = addRetentionDays(
    input.sourceEvaluation.completedAt ?? input.sourceEvaluation.createdAt,
    INTERVIEW_RETENTION_DAYS,
  );
  const sourceSessionExpiry = input.sourceEvaluation.session
    ? sessionExpiry(input.sourceEvaluation.session)
    : sourceExpiry;
  return earlierDate(roadmapExpiry, earlierDate(sourceExpiry, sourceSessionExpiry));
}
