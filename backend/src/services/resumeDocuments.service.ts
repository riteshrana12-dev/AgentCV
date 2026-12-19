import supabase from "../config/supabase";

const BUCKET = "resumes";

function storagePath(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith(`storage://${BUCKET}/`)) {
    return value.slice(`storage://${BUCKET}/`.length);
  }

  try {
    const url = new URL(value);
    const marker = `/object/public/${BUCKET}/`;
    const index = url.pathname.indexOf(marker);
    if (index < 0) return null;
    return decodeURIComponent(url.pathname.slice(index + marker.length));
  } catch {
    return null;
  }
}

export function privateStorageReference(value: string): string {
  const path = storagePath(value);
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
      signedResumeUrl(storagePath(resume.tailoredResumeUrlPdf)),
      signedResumeUrl(storagePath(resume.tailoreResumeUrlDocx)),
    ]);

  return {
    ...resume,
    originalResumeUrl,
    tailoredResumeUrlPdf,
    tailoreResumeUrlDocx,
  };
}
