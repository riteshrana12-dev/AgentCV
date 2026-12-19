import client from "../config/prismaClient";

export async function bulkDeleteHistory(
  userId: string,
  interviewIds: string[],
  resumeIds: string[],
) {
  return client.$transaction(async (tx) => {
    const interviews = interviewIds.length
      ? await tx.interviewSession.deleteMany({
          where: { id: { in: interviewIds }, userId },
        })
      : { count: 0 };

    if (resumeIds.length) {
      // Preserve interviews that used one of these resumes, matching single-delete behavior.
      await tx.interviewSession.updateMany({
        where: { resumeId: { in: resumeIds }, userId },
        data: { resumeId: null },
      });
    }
    const resumes = resumeIds.length
      ? await tx.resume.deleteMany({ where: { id: { in: resumeIds }, userId } })
      : { count: 0 };

    return {
      deletedInterviewCount: interviews.count,
      deletedResumeCount: resumes.count,
    };
  });
}
