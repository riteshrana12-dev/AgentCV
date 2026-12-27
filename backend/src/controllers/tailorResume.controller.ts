import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import client from "../config/prismaClient";
import supabase from "../config/supabase";
import {
  privateStorageReference,
  resumeStoragePath,
} from "../services/resumeDocuments.service";

const ATS_SCORE_TIE_MARGIN = 3;

const tailorResumeSchema = z.object({
  resume_id: z.string(),
  ats_score: z.number(),
  tailored_ats_score: z.number(),
  score_delta: z.number().optional(),
  resume_recommendation: z
    .enum(["original", "tailored", "comparable"])
    .optional(),
  recommendation_reason: z.string().optional(),
  unsupported_claims: z
    .array(z.object({ claim: z.string(), reason: z.string() }))
    .optional(),
  supported_improvements: z
    .array(z.object({ improvement: z.string(), evidence: z.string() }))
    .optional(),
  tailored_formatting_alerts: z.array(z.string()).optional(),
  score_breakdown: z.record(z.string(), z.number()),
  tailored_score_breakdown: z.record(z.string(), z.number()),
  matched_skills: z.array(z.string()),

  // Missing skills is a dict with two arrays
  missing_skills: z.object({
    truly_missing: z.array(z.string()),
    partially_supported: z.array(
      z.object({
        skill: z.string(),
        related_experience: z.string(),
        gap: z.string(),
      }),
    ),
  }),

  // Weak verbs are structured objects
  weak_verbs: z.array(
    z.object({
      verb: z.string(),
      suggested_alternatives: z.array(z.string()),
    }),
  ),

  formatting_alerts: z.array(z.string()),
  requirement_analysis: z.array(
    z.object({
      requirement: z.string(),

      category: z.string(),

      importance: z.string(),

      candidate_match: z.string(),

      evidence_from_resume: z.array(z.string()),
    }),
  ),
  experience_evidence: z.array(
    z.object({
      id: z.string().regex(/^E[1-9][0-9]*$/),
      source: z.string(),

      relevant_requirement: z.string(),

      evidence: z.string(),

      relevance_score: z.number(),
    }),
  ),
  experience_dimensions: z.record(
    z.string(),
    z.object({
      score: z.number().int().min(0).max(100).nullable(),
      evidence_ids: z.array(z.string().regex(/^E[1-9][0-9]*$/)),
      reason: z.string(),
    }),
  ),
  tailored_experience_dimensions: z.record(
    z.string(),
    z.object({
      score: z.number().int().min(0).max(100).nullable(),
      evidence_ids: z.array(z.string().regex(/^E[1-9][0-9]*$/)),
      reason: z.string(),
    }),
  ),
  tailored_experience_evidence: z.array(
    z.object({
      id: z.string().regex(/^E[1-9][0-9]*$/),
      source: z.string(),
      relevant_requirement: z.string(),
      evidence: z.string(),
      relevance_score: z.number().int().min(0).max(100),
    }),
  ),
  experience_scoring_version: z.string().min(1),

  curation_signals: z.object({
    top_requirements: z.array(z.string()),

    strongest_candidate_evidence: z.array(z.string()),

    best_projects_to_highlight: z.array(z.string()),

    transferable_skills: z.array(
      z.object({
        jd_requirement: z.string(),

        candidate_skill: z.string(),

        reason: z.string(),
      }),
    ),

    skills_or_experiences_to_avoid_highlighting: z.array(z.string()),
  }),
  strategic_recommendation: z.string(),
  tailored_bullets: z.array(z.string()),
  project_recommendation_type: z.string(),
  project_advice_message: z.string(),
  cover_letter: z.string(),
  cold_email: z.string(),
  linkedin_message: z.string(),
  tailoredResumeUrlDocx: z.url(),
  tailoredResumeUrlPdf: z.url(),
});

const tailorResumeResult = async (req: Request, res: Response) => {
  try {
    if (req.body?.status === "failed") {
      const failure = z
        .object({
          resume_id: z.string().uuid(),
          status: z.literal("failed"),
          error_code: z.enum(["AI_UNAVAILABLE", "PROCESSING_FAILED"]),
          message: z.string().max(300),
        })
        .safeParse(req.body);

      if (!failure.success) {
        return res
          .status(400)
          .json({ error: "Invalid failure callback payload" });
      }

      const failed = await client.resume.updateMany({
        where: {
          id: failure.data.resume_id,
          status: "pending",
          retentionClaimedAt: null,
          createdAt: { gt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) },
        },
        data: { status: "failed", completedAt: new Date() },
      });
      return res.status(200).json({
        success: true,
        status: failed.count ? "failed" : "ignored",
      });
    }

    const parseResult = tailorResumeSchema.safeParse(req.body);

    if (!parseResult.success) {
      console.error("Validation failed:", parseResult.error.format());
      return res.status(400).json({ error: "Invalid payload" });
    }

    const {
      resume_id,
      ats_score,
      tailored_ats_score,
      score_delta,
      resume_recommendation,
      recommendation_reason,
      unsupported_claims,
      supported_improvements,
      tailored_formatting_alerts,
      tailored_score_breakdown,
      score_breakdown,
      matched_skills,
      missing_skills,
      weak_verbs,
      formatting_alerts,
      requirement_analysis,
      experience_evidence,
      experience_dimensions,
      tailored_experience_dimensions,
      tailored_experience_evidence,
      experience_scoring_version,
      curation_signals,
      strategic_recommendation,
      tailored_bullets,
      project_recommendation_type,
      project_advice_message,
      cover_letter,
      cold_email,
      linkedin_message,
      tailoredResumeUrlDocx,
      tailoredResumeUrlPdf,
    } = parseResult.data;

    const resolvedScoreDelta = score_delta ?? tailored_ats_score - ats_score;
    const resolvedUnsupportedClaims = unsupported_claims ?? [];
    const resolvedRecommendation = resolvedUnsupportedClaims.length
      ? "original"
      : (resume_recommendation ??
        (resolvedScoreDelta > ATS_SCORE_TIE_MARGIN
          ? "tailored"
          : resolvedScoreDelta < -ATS_SCORE_TIE_MARGIN
            ? "original"
            : "comparable"));
    const resolvedRecommendationReason =
      recommendation_reason ??
      (resolvedUnsupportedClaims.length
        ? `Use the original resume for now. The tailored version contains ${resolvedUnsupportedClaims.length} claim(s) that need evidence review.`
        : resolvedRecommendation === "tailored"
          ? `The tailored version scores ${resolvedScoreDelta} points higher under the shared scoring rubric.`
          : resolvedRecommendation === "original"
            ? `The original scores ${Math.abs(resolvedScoreDelta)} points higher under the shared scoring rubric.`
            : `The scores are within the ${ATS_SCORE_TIE_MARGIN}-point comparison margin and are best treated as comparable.`);
    const resolvedSupportedImprovements = supported_improvements ?? [];
    const resolvedTailoredFormattingAlerts = tailored_formatting_alerts ?? [];
    const publicExperienceEvidence = experience_evidence.map(
      ({ id: _id, ...evidence }) => evidence,
    );

    const analysis = {
      score_breakdown,
      tailored_score_breakdown,
      score_delta: resolvedScoreDelta,
      resume_recommendation: resolvedRecommendation,
      recommendation_reason: resolvedRecommendationReason,
      unsupported_claims: resolvedUnsupportedClaims,
      supported_improvements: resolvedSupportedImprovements,
      tailored_formatting_alerts: resolvedTailoredFormattingAlerts,
      weak_verbs,
      formatting_alerts,
      requirement_analysis,
      experience_evidence: publicExperienceEvidence,
      internal_experience_evaluation: {
        original: {
          dimensions: experience_dimensions,
          evidence: experience_evidence,
        },
        tailored: {
          dimensions: tailored_experience_dimensions,
          evidence: tailored_experience_evidence,
        },
        scoring_version: experience_scoring_version,
      },
      curation_signals,
      strategic_recommendation,
    } satisfies Prisma.InputJsonObject;

    const resumeResult = await client.$transaction(async (transaction) => {
      const completed = await transaction.resume.updateMany({
        where: {
          id: resume_id,
          status: "pending",
          retentionClaimedAt: null,
          createdAt: { gt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) },
        },
        data: {
          atsScore: ats_score,
          tailoredAtsScore: tailored_ats_score,
          tailoredResumeUrlPdf: privateStorageReference(tailoredResumeUrlPdf),
          tailoreResumeUrlDocx: privateStorageReference(tailoredResumeUrlDocx),
          status: "finished",
          completedAt: new Date(),
        },
      });

      if (!completed.count) return null;

      await transaction.suggestion.upsert({
        where: { resumeId: resume_id },
        update: {
          coverLetter: cover_letter,
          coldEmail: cold_email,
          linkedinMessage: linkedin_message,
          tailoredBulletsPoints: tailored_bullets,
          projectRecommendation: project_recommendation_type,
          projectSuggestionAdvice: project_advice_message,
          matchedSkills: matched_skills,
          missingSkills: missing_skills,
          analysis,
        },
        create: {
          resumeId: resume_id,
          coverLetter: cover_letter,
          coldEmail: cold_email,
          linkedinMessage: linkedin_message,
          tailoredBulletsPoints: tailored_bullets,
          projectRecommendation: project_recommendation_type,
          projectSuggestionAdvice: project_advice_message,
          matchedSkills: matched_skills,
          missingSkills: missing_skills,
          analysis,
        },
      });

      return transaction.resume.findUniqueOrThrow({
        where: { id: resume_id },
        select: { originalResumeUrl: true },
      });
    });

    if (!resumeResult) {
      const currentResume = await client.resume.findUnique({
        where: { id: resume_id },
        select: {
          retentionClaimedAt: true,
          createdAt: true,
          completedAt: true,
        },
      });
      if (
        !currentResume ||
        currentResume.retentionClaimedAt ||
        (currentResume.completedAt ?? currentResume.createdAt) <=
          new Date(Date.now() - 15 * 24 * 60 * 60 * 1000)
      ) {
        const generatedPaths = [
          resumeStoragePath(tailoredResumeUrlDocx),
          resumeStoragePath(tailoredResumeUrlPdf),
        ].filter((path): path is string => Boolean(path));
        if (generatedPaths.length) {
          const { error } = await supabase.storage
            .from("resumes")
            .remove(generatedPaths);
          if (error) {
            console.error(
              "Could not remove tailored files from an expired resume callback:",
              error.message,
            );
          }
        }
      }
      return res.status(200).json({ success: true, status: "ignored" });
    }

    return res.status(200).json({
      data: {
        success: true,
        ats_score,
        tailored_ats_score,
        score_delta: resolvedScoreDelta,
        resume_recommendation: resolvedRecommendation,
        recommendation_reason: resolvedRecommendationReason,
        unsupported_claims: resolvedUnsupportedClaims,
        supported_improvements: resolvedSupportedImprovements,
        tailored_formatting_alerts: resolvedTailoredFormattingAlerts,
        tailored_score_breakdown,
        score_breakdown,
        matched_skills,
        missing_skills,
        weak_verbs,
        formatting_alerts,
        tailored_bullets,
        requirement_analysis,
        experience_evidence: publicExperienceEvidence,
        curation_signals,
        strategic_recommendation,
        project_recommendation_type,
        project_advice_message,
        cover_letter,
        cold_email,
        linkedin_message,
        tailoredResumeUrlDocx: privateStorageReference(tailoredResumeUrlDocx),
        tailoredResumeUrlPdf: privateStorageReference(tailoredResumeUrlPdf),
        originalResumeUrl: resumeResult.originalResumeUrl,
      },
    });
  } catch (err: any) {
    if (err instanceof Error) {
      console.error("Validation failed:", err.message);
    }
    return res
      .status(400)
      .json({ error: "Invalid payload", details: err.errors ?? err });
  }
};

export default tailorResumeResult;
