import { create } from "zustand";

type AuthStore = {
  email: null | string;
  accessToken: string;
  isAuthenticated: boolean;

  setEmail: (email: string) => void;
  setAccessToken: (token: string) => void;
};

export const useAuthStore = create<AuthStore>()((set) => ({
  email: null,
  accessToken: "",
  isAuthenticated: false,
  setEmail: (email: string) => set({ email }),
  setAccessToken: (token: string) =>
    set({ accessToken: token, isAuthenticated: true }),
}));
