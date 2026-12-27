import supabase from "../config/supabase";

const BUCKET = "resumes";

export function resumeStoragePath(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith(`storage://${BUCKET}/`)) {
    return value.slice(`storage://${BUCKET}/`.length);
  }

  try {
    const url = new URL(value);
    const markers = [
      `/object/public/${BUCKET}/`,
      `/object/sign/${BUCKET}/`,
      `/object/authenticated/${BUCKET}/`,
      `/render/image/public/${BUCKET}/`,
      `/render/image/sign/${BUCKET}/`,
    ];
    for (const marker of markers) {
      const index = url.pathname.indexOf(marker);
      if (index >= 0) {
        return decodeURIComponent(url.pathname.slice(index + marker.length));
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function deleteResumeDocuments(
  resumes: Array<{
    originalResumePath: string | null;
    originalResumeUrl: string | null;
    tailoredResumeUrlPdf: string | null;
    tailoreResumeUrlDocx: string | null;
  }>,
): Promise<void> {
  const paths = [
    ...new Set(
      resumes
        .flatMap((resume) => [
          resumeStoragePath(resume.originalResumePath),
          resumeStoragePath(resume.originalResumeUrl),
          resumeStoragePath(resume.tailoredResumeUrlPdf),
          resumeStoragePath(resume.tailoreResumeUrlDocx),
        ])
        .filter((path): path is string => Boolean(path)),
    ),
  ];
  if (!paths.length) return;

  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) throw new Error("RESUME_STORAGE_DELETE_FAILED");
}

export function privateStorageReference(value: string): string {
  const path = resumeStoragePath(value);
  return path ? `storage://${BUCKET}/${path}` : value;
}

export async function signedResumeUrl(path: string | null | undefined) {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 60 * 30);
  if (error) {
    console.error(
      "Could not create a signed resume document URL:",
      error.message,
    );
    return null;
  }
  return data.signedUrl;
}

export async function withSignedResumeDocuments<
  T extends {
    originalResumePath?: string | null;
    originalResumeUrl?: string | null;
    tailoredResumeUrlPdf?: string | null;
    tailoreResumeUrlDocx?: string | null;
  },
>(resume: T) {
  const [originalResumeUrl, tailoredResumeUrlPdf, tailoreResumeUrlDocx] =
    await Promise.all([
      signedResumeUrl(resume.originalResumePath),
      signedResumeUrl(resumeStoragePath(resume.tailoredResumeUrlPdf)),
      signedResumeUrl(resumeStoragePath(resume.tailoreResumeUrlDocx)),
    ]);

  return {
    ...resume,
    originalResumeUrl,
    tailoredResumeUrlPdf,
    tailoreResumeUrlDocx,
  };
}
