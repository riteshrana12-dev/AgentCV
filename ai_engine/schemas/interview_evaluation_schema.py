"""Request and validated LLM output models for interview evaluation."""

from datetime import datetime
from typing import Any, Literal

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class InterviewTurn(StrictModel):
    idx: int = Field(ge=0, description="Turn index in the persisted transcript.")
    role: Literal["agent", "user"]
    text: str
    wasInterrupted: bool = False
    # The current Node evaluation query does not select tsMs.
    tsMs: int | None = None
    createdAt: datetime | None = None


class InterviewSession(StrictModel):
    id: str = Field(min_length=1)
    interviewMode: Literal["standard", "adaptive", "project"] = "standard"
    adaptiveContext: dict[str, Any] | None = None
    projectContext: dict[str, Any] | None = None
    learningTrack: str | None = None
    companyName: str | None = None
    position: str = Field(min_length=1)
    difficulty: Literal["intern","junior", "mid", "senior"]
    jd: str | None = None
    resumeText: str | None = None
    interviewType: Literal["technical", "behavioral", "mixed"]
    focusAreas: str | None = None
    status: Literal["created", "in_progress", "completed", "abandoned"]
    duration: int = Field(ge=1)
    startedAt: datetime
    endedAt: datetime
    turns: list[InterviewTurn] = Field(default_factory=list)

    @model_validator(mode="after")
    def adaptive_session_requires_context(self):
        if self.interviewMode == "adaptive":
            if not self.adaptiveContext or self.adaptiveContext.get("mode") != "adaptive":
                raise ValueError("Adaptive interview evaluation requires its saved adaptive context.")
        elif self.interviewMode == "project":
            if not self.projectContext:
                raise ValueError("Project interview evaluation requires its saved project context.")
        elif not (self.jd or "").strip():
            raise ValueError("Standard interview evaluation requires a job description.")
        return self


class InterviewEvaluationRequest(StrictModel):
    interviewSessionId: str = Field(min_length=1)
    interviewData: InterviewSession
    callbackUrl: AnyHttpUrl

    @model_validator(mode="after")
    def session_ids_must_match(self):
        if self.interviewSessionId != self.interviewData.id:
            raise ValueError("interviewSessionId must match interviewData.id")
        return self


Score = float | None


class DimensionScores(StrictModel):
    technicalAccuracy: Score = Field(ge=0, le=100)
    problemSolving: Score = Field(ge=0, le=100)
    communication: Score = Field(ge=0, le=100)
    answerRelevance: Score = Field(ge=0, le=100)
    depthOfKnowledge: Score = Field(ge=0, le=100)
    practicalApplication: Score = Field(ge=0, le=100)


class QuestionEvaluation(StrictModel):
    # References the persisted interviewer question turn.
    turnIndex: int = Field(ge=0)
    # References the candidate turn that answers this question, when present.
    answerTurnIndex: int | None = Field(ge=0)
    question: str
    questionType: Literal["primary", "follow_up", "clarification"]
    answered: bool
    score: Score = Field(ge=0, le=100)
    evidence: str | None
    feedback: str
    idealAnswerPoints: list[str]


class CompetencyEvaluation(StrictModel):
    competency: str
    score: Score = Field(ge=0, le=100)
    evidenceTurns: list[int]
    summary: str


class CommunicationAnalysis(StrictModel):
    clarity: Score = Field(ge=0, le=100)
    structure: Score = Field(ge=0, le=100)
    conciseness: Score = Field(ge=0, le=100)
    notes: str


class Strength(StrictModel):
    title: str
    detail: str
    evidenceTurns: list[int]


class Weakness(StrictModel):
    title: str
    detail: str
    evidenceTurns: list[int]
    severity: Literal["low", "medium", "high"]


class SpeechAnalytics(StrictModel):
    # Transcript-derived only. This project does not persist reliable
    # per-answer audio duration or acoustic timing data yet.
    fillerWordCount: int | None = Field(default=None, ge=0)
    averageAnswerWords: float | None = Field(default=None, ge=0)
    hedgingInstances: int | None = Field(default=None, ge=0)
    notes: str


class JobAlignmentAnalysis(StrictModel):
    coverage: Score = Field(ge=0, le=100)
    matchedRequirements: list[str]
    missingRequirements: list[str]
    notAssessed: list[str]
    summary: str


class ResumeClaimEvaluation(StrictModel):
    claim: str
    status: Literal["supported", "partially_supported", "not_assessed", "inconsistent"]
    evidenceTurns: list[int]
    note: str


class BehavioralAnalysis(StrictModel):
    situation: Score = Field(ge=0, le=100)
    task: Score = Field(ge=0, le=100)
    action: Score = Field(ge=0, le=100)
    result: Score = Field(ge=0, le=100)
    notes: str


class SystemDesignAnalysis(StrictModel):
    requirementsGathering: Score = Field(ge=0, le=100)
    architecture: Score = Field(ge=0, le=100)
    scalability: Score = Field(ge=0, le=100)
    tradeoffs: Score = Field(ge=0, le=100)
    notes: str


class TypeSpecificAnalysis(StrictModel):
    behavioralAnalysis: BehavioralAnalysis | None
    systemDesignAnalysis: SystemDesignAnalysis | None


class LearningRoadmapItem(StrictModel):
    skill: str
    priority: Literal["high", "medium", "low"]
    action: str


class Recommendations(StrictModel):
    roadmap: list[LearningRoadmapItem]
    practiceQuestions: list[str]
    nextSteps: list[str]


class InterviewEvaluationReport(StrictModel):
    """Validated report fields mapped to the InterviewEvaluation Prisma model."""

    overallScore: Score = Field(default=None, ge=0, le=100)
    performanceLevel: Literal[
        "exceptional", "strong", "competent", "developing", "insufficient_data"
    ] | None = None
    executiveSummary: str
    assessmentCoverage: Score = Field(default=None, ge=0, le=100)
    dimensionScores: DimensionScores
    totalQuestions: int = Field(default=0, ge=0)
    answeredQuestions: int = Field(default=0, ge=0)
    questionEvaluations: list[QuestionEvaluation]
    competencyEvaluations: list[CompetencyEvaluation]
    communicationAnalysis: CommunicationAnalysis
    strengths: list[Strength]
    weaknesses: list[Weakness]
    speechAnalytics: SpeechAnalytics
    jobAlignmentScore: Score = Field(ge=0, le=100)
    jobAlignmentAnalysis: JobAlignmentAnalysis | None
    resumeClaimEvaluations: list[ResumeClaimEvaluation] | None
    typeSpecificAnalysis: TypeSpecificAnalysis
    recommendations: Recommendations
    adaptiveProgress: dict[str, Any] | None = None

