import { create } from "zustand";

type AuthStore = {
  email: null | string;
  name: null | string;
  isAuthenticated: boolean;

  setEmail: (email: string) => void;
  setAuthenticated: (email?: string | null, name?: string | null) => void;
  clearAuthentication: () => void;
};

export const useAuthStore = create<AuthStore>()((set) => ({
  email: null,
  name: null,
  isAuthenticated: false,
  setEmail: (email: string) => set({ email }),
  setAuthenticated: (email = null, name = null) => set({ email, name, isAuthenticated: true }),
  clearAuthentication: () =>
    set({ email: null, name: null, isAuthenticated: false }),
}));
