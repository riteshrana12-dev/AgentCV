import { Request, Response } from "express";
import { v4 as uuid } from "uuid";
import supabase from "../config/supabase";
import Client from "../config/prismaClient";
import api from "../config/api";
import { z } from "zod";
import { cancelResumeTailoringJob } from "../services/workflowCancellation.service";
import { getUsableGitHubAccessToken } from "../services/githubConnection.service";

const uploadResumeSchema = z.object({
  jd: z.string().max(3000).min(200),
  github_username: z.preprocess(
    (value) => (typeof value === "string" && !value.trim() ? undefined : value),
    z.string().trim().min(1).max(39).optional(),
  ),
});

export const uploadResume = async (req: Request, res: Response) => {
  let uploadedPath: string | null = null;
  let createdResumeId: string | null = null;
  try {
    const parsedData = uploadResumeSchema.safeParse(req.body);

    if (!parsedData.success) {
      return res.status(400).json({ error: parsedData.error.issues });
    }

    const { jd, github_username } = parsedData.data;

    if (github_username) {
      let connection: Awaited<ReturnType<typeof getUsableGitHubAccessToken>> = null;
      try {
        connection = await getUsableGitHubAccessToken(req.userId!);
      } catch (error) {
        console.warn("Could not verify GitHub connection for resume enrichment:", error);
        return res.status(503).json({
          success: false,
          message: "GitHub connection could not be verified. Reconnect and try again.",
        });
      }
      if (!connection) {
        return res.status(403).json({
          success: false,
          message: "Connect a valid GitHub account to include GitHub project context.",
        });
      }
      if (github_username.toLowerCase() !== connection.githubUsername.toLowerCase()) {
        return res.status(403).json({
          success: false,
          message: "Use the username from your connected GitHub account.",
        });
      }
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({
        success: false,
        message: "No file uploaded",
      });
    }

    const isPdf =
      file.mimetype === "application/pdf" &&
      file.buffer.subarray(0, 5).toString() === "%PDF-";
    const isDocx =
      file.mimetype ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
      file.buffer.subarray(0, 2).toString() === "PK";
    if (!isPdf && !isDocx) {
      return res.status(400).json({
        success: false,
        message:
          "The uploaded file does not match a supported PDF or DOCX document.",
      });
    }

    const safeOriginalName =
      file.originalname
        .split(/[\\/]/)
        .pop()
        ?.replace(/[^\w.() -]/g, "_") || "resume";
    const fileName = `original/${uuid()}-${safeOriginalName}`;
    uploadedPath = fileName;
    const { error } = await supabase.storage
      .from("resumes")
      .upload(fileName, file.buffer, {
        contentType: file.mimetype,
        upsert: false,
      });

    if (error) {
      return res.status(400).json({
        success: false,
        message: "Could not store this resume right now. Please try again.",
      });
    }

    // Keep only the storage path in the database. User-facing URLs are short-lived
    // signed URLs created after an ownership check by the history/report APIs.
    const storedResumeReference = `storage://resumes/${fileName}`;

    const resume = await Client.resume.create({
      data: {
        userId: req.userId!,
        originalResumePath: fileName,
        originalResumeUrl: storedResumeReference,
        fileName: file.originalname,
        fileSize: file.size,
        fileType: file.mimetype,
        jd,
        tailoredResumeUrlPdf: "",
        tailoreResumeUrlDocx: "",
        atsScore: 0,
        tailoredAtsScore: 0,
        status: "pending",
      },
    });
    createdResumeId = resume.id;

    await api.post("/resume/tailor_resume", {
      storage_path: fileName,
      file_name: file.originalname,
      jd,
      include_github_context: Boolean(github_username),
      resume_id: resume.id,
      callback_url: `${process.env.NODEJS_HOST}/api/v1/resume/tailor_resume_callback`,
    });

    return res.status(202).json({
      message: "Resume accepted and tailoring has been queued.",
      data: {
        success: true,
        resumeId: resume.id,
      },
    });
  } catch (error: any) {
    console.error(
      "Error creating resume analysis job:",
      error?.message ?? "unknown error",
    );
    if (createdResumeId) {
      await cancelResumeTailoringJob(createdResumeId);
      await Client.resume
        .updateMany({
          where: {
            id: createdResumeId,
            userId: req.userId!,
            status: "pending",
            retentionClaimedAt: null,
          },
          data: { status: "failed", completedAt: new Date() },
        })
        .catch(() => undefined);
    }
    if (uploadedPath) {
      await supabase.storage
        .from("resumes")
        .remove([uploadedPath])
        .catch(() => undefined);
    }
    return res.status(500).json({
      success: false,
      message:
        "The analysis could not be started. Check the file and try again.",
    });
  }
};
