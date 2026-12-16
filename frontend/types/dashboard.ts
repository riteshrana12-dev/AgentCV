export type DashboardActivityType = "resume" | "interview";

export type DashboardActivity = {
  id: string;
  sourceId: string;
  type: DashboardActivityType;
  title: string;
  companyName: string | null;
  position: string | null;
  status: string;
  score: number | null;
  createdAt: string;
  updatedAt: string;
};

export type DashboardRecommendation = {
  id: string;
  skill: string;
  priority: string | null;
  action: string;
  source: DashboardActivityType;
  sourceId: string;
  sourceRecordId: string;
  createdAt: string;
};

export type DashboardOverview = {
  summary: {
    totalResumeAnalyses: number;
    completedResumeAnalyses: number;
    pendingResumeAnalyses: number;
    failedResumeAnalyses: number;
    totalInterviews: number;
    completedInterviews: number;
    inProgressInterviews: number;
    evaluatedInterviews: number;
    averageOriginalAtsScore: number | null;
    averageTailoredAtsScore: number | null;
    averageAtsImprovement: number | null;
    averageInterviewScore: number | null;
    totalInterviewDurationSeconds: number | null;
  };
  latestResumeAnalysis: null | {
    id: string;
    originalAtsScore: number | null;
    tailoredAtsScore: number | null;
    atsImprovement: number | null;
    status: string;
    matchedSkillCount: number;
    missingSkillCount: number;
    createdAt: string;
    updatedAt: string;
  };
  latestInterview: null | {
    id: string;
    position: string;
    companyName: string | null;
    interviewType: string;
    difficulty: string;
    status: string;
    evaluationStatus: string | null;
    actualDurationSeconds: number | null;
    overallScore: number | null;
    performanceLevel: string | null;
    assessmentCoverage: number | null;
    createdAt: string;
    completedAt: string | null;
  };
  latestAvailableEvaluation: null | {
    id: string;
    sessionId: string;
    position: string;
    companyName: string | null;
    status: string;
    overallScore: number | null;
    performanceLevel: string | null;
    assessmentCoverage: number | null;
    completedAt: string | null;
  };
  skillGaps: Array<{
    skill: string;
    missingAnalyses: number;
    partiallySupportedAnalyses: number;
    occurrences: number;
    mostRecentAt: string;
    sourceAnalysisId: string;
  }>;
  interviewWeaknesses: Array<{
    title: string;
    occurrences: number;
    mostRecentAt: string;
    sessionId: string;
    sourceEvaluationId: string;
  }>;
  recommendations: DashboardRecommendation[];
  recentActivity: DashboardActivity[];
};

export type DashboardActivityPage = {
  items: DashboardActivity[];
  nextCursor: string | null;
  hasMore: boolean;
};

export type DashboardRange = "7d" | "30d" | "90d" | "all";

export type DashboardAnalytics = {
  range: DashboardRange;
  interval: "day" | "week" | "month";
  from: string | null;
  to: string;
  resumeSeries: Array<{
    bucket: string;
    total: number;
    completed: number;
    averageOriginalAtsScore: number | null;
    averageTailoredAtsScore: number | null;
    averagePairedImprovement: number | null;
  }>;
  interviewSeries: Array<{
    bucket: string;
    total: number;
    completed: number;
    evaluated: number;
    averageScore: number | null;
  }>;
  interviewTypeDistribution: Array<{ interviewType: string; difficulty: string; count: number }>;
  competencyAverages: Array<{
    interviewType: string;
    difficulty: string;
    competency: string;
    averageScore: number;
    sampleCount: number;
  }>;
};
