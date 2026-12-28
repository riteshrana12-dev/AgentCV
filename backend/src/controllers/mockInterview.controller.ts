import type { Request, Response } from "express";
import { z } from "zod";
import FormData from "form-data";
import api from "../config/api";
import Client from "../config/prismaClient";
import { startInterviewGithubContextPreparation } from "../services/interviewGithubContext.service";

const interviewSessionSchema = z.object({
  companyName: z.string().min(2).max(100),
  position: z.string().min(2).max(100),
  difficulty: z.enum(["intern", "junior", "mid", "senior"]),
  interviewType: z.enum(["technical", "behavioral", "mixed"]),
  focusAreas: z.string().max(500).default(""),
  duration: z.coerce.number().min(10).max(30),
  jd: z.string().min(200).max(5000),
  githubUsername: z.preprocess(
    (value) => (typeof value === "string" && !value.trim() ? undefined : value),
    z.string().trim().min(2).max(30).optional(),
  ),
});

export const mockInterview = async (req: Request, res: Response) => {
  const parsedData = interviewSessionSchema.safeParse({
    ...req.body,
    duration: Number(req.body.duration),
  });

  if (!parsedData.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid interview session payload.",
      error: parsedData.error.issues,
    });
  }

  const file = req.file;
  if (!file) {
    return res.status(400).json({
      success: false,
      message: "No file uploaded.",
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

  try {
    const data = parsedData.data;
    const session = await Client.interviewSession.create({
      data: {
        userId: req.userId!,
        companyName: data.companyName,
        position: data.position,
        difficulty: data.difficulty,
        resumeText: "",
        jd: data.jd,
        interviewType: data.interviewType,
        focusAreas: data.focusAreas,
        duration: data.duration,
        githubUsername: data?.githubUsername,
        status: "created",
      },
    });

    const formData = new FormData();
    formData.append("resume", file.buffer, {
      filename: file.originalname,
      contentType: file.mimetype,
    });
    formData.append("jd", data.jd);
    formData.append("sessionId", session.id);

    const response = await api.post("/interview/create-session", formData, {
      headers: {
        ...formData.getHeaders(),
        "x-worker-secret": process.env.WORKER_SECRET,
      },
    });
    const aiContext = response.data as {
      resumeText: string;
      parseJd: string;
    };

    await Client.interviewSession.update({
      where: { id: session.id },
      data: { resumeText: aiContext.resumeText, jd: aiContext.parseJd },
    });

    await startInterviewGithubContextPreparation(session.id, {
      mode: "standard",
      resume_text: aiContext.resumeText,
      jd_text: aiContext.parseJd,
      position: data.position,
      company_name: data.companyName,
      difficulty: data.difficulty,
      interview_type: data.interviewType,
      focus_areas: data.focusAreas,
      duration_minutes: data.duration,
      githubUsername: data.githubUsername ?? "",
    });

    return res.status(200).json({
      success: true,
      sessionId: session.id,
      message: "Session Context creation is successful.",
    });
  } catch (error: any) {
    const detail =
      error?.response?.data?.detail ||
      error?.response?.data?.message ||
      error?.response?.data?.error ||
      error?.message ||
      "Unknown error";

    return res.status(error?.response?.status || 500).json({
      success: false,
      message: "Error uploading resume",
      error: detail,
    });
  }
};
