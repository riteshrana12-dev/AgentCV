import { create } from "zustand";

type ResumeStore = {
  resume: File | null;
  jd: string;
  githubUsername: string;

  setResume: (resume: File | null) => void;
  setJd: (jd: string) => void;
  setGithubUsername: (githubUsername: string) => void;
};

export const useResumeStore = create<ResumeStore>()((set) => ({
  resume: null,
  jd: "",
  githubUsername: "",

  setResume: (resume: File | null) => set({ resume }),
  setJd: (jd: string) => set({ jd }),
  setGithubUsername: (githubUsername: string) => set({ githubUsername }),
}));
