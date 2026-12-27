export type JsonRecord = Record<string, unknown>;

export type ResumeProgressStage = {
  id: string;
  label: string;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
};

export type ResumeProgressEvent = {
  analysisId: string;
  jobId?: string | null;
  sequence: number;
  status: "queued" | "processing" | "completed" | "failed" | "connection_error";
  stage?: string | null;
  message?: string;
  timestamp?: string;
  progress?: number;
  stages: ResumeProgressStage[];
  result?: unknown;
  errorCode?: string;
};

export type ResumeResult = {
  id?: string;
  status?: string;
  fileName?: string;
  fileType?: string;
  jd?: string;
  createdAt?: string;
  expiresAt?: string;
  updatedAt?: string;
  originalResumeUrl?: string;
  tailoredResumeUrlPdf?: string;
  tailoredResumeUrlDocx?: string;
  atsScore?: number;
  tailoredAtsScore?: number;
  suggestion: JsonRecord;
  analysis: JsonRecord;
};

export function asRecord(value: unknown): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

export function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

export function asStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function normalizeResumeResult(value: unknown): ResumeResult {
  const root = asRecord(value);
  const source = asRecord(root.data ?? root);
  const suggestions = source.suggestion;
  const suggestion = Array.isArray(suggestions)
    ? asRecord(suggestions[0])
    : asRecord(suggestions);
  const analysis = asRecord(source.analysis ?? suggestion.analysis);

  return {
    id: asString(source.id ?? source.resumeId),
    status: asString(source.status),
    fileName: asString(source.fileName ?? source.file_name),
    fileType: asString(source.fileType ?? source.file_type),
    jd: asString(source.jd),
    createdAt: asString(source.createdAt ?? source.created_at),
    expiresAt: asString(source.expiresAt ?? source.expires_at),
    updatedAt: asString(source.updatedAt ?? source.updated_at),
    originalResumeUrl: asString(
      source.originalResumeUrl ?? source.original_resume_url,
    ),
    tailoredResumeUrlPdf: asString(
      source.tailoredResumeUrlPdf ?? source.tailored_resume_url_pdf,
    ),
    tailoredResumeUrlDocx: asString(
      source.tailoreResumeUrlDocx ??
        source.tailoredResumeUrlDocx ??
        source.tailored_resume_url_docx,
    ),
    atsScore: asNumber(source.atsScore ?? source.ats_score),
    tailoredAtsScore: asNumber(
      source.tailoredAtsScore ?? source.tailored_ats_score,
    ),
    suggestion,
    analysis,
  };
}
