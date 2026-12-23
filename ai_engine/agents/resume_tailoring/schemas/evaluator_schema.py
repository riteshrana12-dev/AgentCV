"""Pydantic response schema for the initial ATS evaluation node."""

from typing import Literal

from ai_engine.schemas.llm_base import LLMResultModel
from ai_engine.agents.resume_tailoring.schemas.experience_evaluation import (
    ExperienceEvidenceResponse,
)


class PartiallySupportedSkill(LLMResultModel):
    skill: str
    related_experience: str
    gap: str


class MissingSkills(LLMResultModel):
    truly_missing: list[str]
    partially_supported: list[PartiallySupportedSkill]


class RequirementAnalysisItem(LLMResultModel):
    requirement: str
    category: str
    importance: Literal["high", "medium", "low"]
    candidate_match: Literal["strong", "partial", "missing"]
    evidence_from_resume: list[str]


class WeakVerbItem(LLMResultModel):
    verb: str
    suggested_alternatives: list[str]


class RedFlagItem(LLMResultModel):
    issue: str
    severity: Literal["high", "medium", "low"]
    evidence: str
    recommendation: str


class TransferableSkill(LLMResultModel):
    jd_requirement: str
    candidate_skill: str
    reason: str


class CurationSignals(LLMResultModel):
    top_requirements: list[str]
    strongest_candidate_evidence: list[str]
    best_projects_to_highlight: list[str]
    transferable_skills: list[TransferableSkill]
    skills_or_experiences_to_avoid_highlighting: list[str]


class ResumeAnalysis(ExperienceEvidenceResponse):
    requirement_analysis: list[RequirementAnalysisItem]
    matched_skills: list[str]
    missing_skills: MissingSkills
    weak_verbs: list[WeakVerbItem]
    red_flags: list[RedFlagItem]
    curation_signals: CurationSignals
    strategic_recommendation: str
