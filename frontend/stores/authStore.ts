import { create } from "zustand";

type AuthStore = {
  email: null | string;
  isAuthenticated: boolean;

  setEmail: (email: string) => void;
  setAuthenticated: (email?: string | null) => void;
  clearAuthentication: () => void;
};

export const useAuthStore = create<AuthStore>()((set) => ({
  email: null,
  isAuthenticated: false,
  setEmail: (email: string) => set({ email }),
  setAuthenticated: (email = null) => set({ email, isAuthenticated: true }),
  clearAuthentication: () =>
    set({ email: null, isAuthenticated: false }),
}));
