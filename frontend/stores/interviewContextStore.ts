import { create } from "zustand";

type ContextStore = {
  companyName: string;
  resume: File | null;
  reusedInterviewId: string | null;
  reusedInterviewLabel: string;
  reusedResumeText: string;
  jd: string;
  position: string;
  interviewType: string;
  difficulty: string;
  duration: number;
  focusAreas: string;
  githubUsername: string;

  setCompanyName: (companyName: string) => void;
  setResume: (resume: File | null) => void;
  setReusedContext: (context: {
    id: string;
    label: string;
    resumeText: string;
    companyName: string;
    jd: string;
    position: string;
    interviewType: string;
    difficulty: string;
    duration: number;
    focusAreas: string;
    githubUsername: string;
  }) => void;
  clearReusedContext: () => void;
  setJd: (jd: string) => void;
  setPosition: (position: string) => void;
  setInterviewType: (interviewType: string) => void;
  setDifficulty: (difficulty: string) => void;
  setDuration: (duration: number) => void;
  setFocusAreas: (focusAreas: string) => void;
  setGitHubUsername: (githubUsername: string) => void;
};

export const useInterviewContextStore = create<ContextStore>()((set) => ({
  companyName: "",
  resume: null,
  reusedInterviewId: null,
  reusedInterviewLabel: "",
  reusedResumeText: "",
  jd: "",
  position: "",
  interviewType: "",
  difficulty: "",
  duration: 10,
  focusAreas: "",
  githubUsername: "",
  setCompanyName: (companyName: string) => set({ companyName }),
  setResume: (resume: File | null) =>
    set({
      resume,
      ...(resume
        ? {
            reusedInterviewId: null,
            reusedInterviewLabel: "",
            reusedResumeText: "",
          }
        : {}),
    }),
  setReusedContext: (context) =>
    set({
      companyName: context.companyName,
      resume: null,
      reusedInterviewId: context.id,
      reusedInterviewLabel: context.label,
      reusedResumeText: context.resumeText,
      jd: context.jd,
      position: context.position,
      interviewType: context.interviewType,
      difficulty: context.difficulty,
      duration: context.duration,
      focusAreas: context.focusAreas,
      githubUsername: context.githubUsername,
    }),
  clearReusedContext: () =>
    set({
      reusedInterviewId: null,
      reusedInterviewLabel: "",
      reusedResumeText: "",
    }),
  setJd: (jd: string) => set({ jd }),
  setPosition: (position: string) => set({ position }),
  setInterviewType: (interviewType: string) => set({ interviewType }),
  setDifficulty: (difficulty: string) => set({ difficulty }),
  setDuration: (duration: number) => set({ duration }),
  setFocusAreas: (focusAreas: string) => set({ focusAreas }),
  setGitHubUsername: (githubUsername: string) => set({ githubUsername }),
}));
