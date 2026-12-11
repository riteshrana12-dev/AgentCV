import { create } from "zustand";

type ContextStore = {
  companyName: string;
  resume: File | null;
  jd: string;
  position: string;
  interviewType: string;
  difficulty: string;
  duration: number;
  focusAreas: string;
  githubUsername: string;

  setCompanyName: (companyName: string) => void;
  setResume: (resume: File | null) => void;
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
  jd: "",
  position: "",
  interviewType: "",
  difficulty: "",
  duration: 10,
  focusAreas: "",
  githubUsername: "",
  setCompanyName: (companyName: string) => set({ companyName }),
  setResume: (resume: File | null) => set({ resume }),
  setJd: (jd: string) => set({ jd }),
  setPosition: (position: string) => set({ position }),
  setInterviewType: (interviewType: string) => set({ interviewType }),
  setDifficulty: (difficulty: string) => set({ difficulty }),
  setDuration: (duration: number) => set({ duration }),
  setFocusAreas: (focusAreas: string) => set({ focusAreas }),
  setGitHubUsername: (githubUsername: string) => set({ githubUsername }),
}));
