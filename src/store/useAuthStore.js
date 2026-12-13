import { create } from "zustand";

export const useAuthStore = create((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: false,
  targetLanguage: "Tiếng Anh",
  currentLevel: "A1",

  setUser: (user) =>
    set({
      user,
      isAuthenticated: !!user,
      currentLevel: user?.currentLevel || "A1",
      targetLanguage: user?.targetLanguage || "English",
    }),
  updateUserProfile: (profile) =>
    set((state) => ({
      user: {
        ...(state.user || {}),
        ...profile,
      },
    })),
  setLoading: (isLoading) => set({ isLoading }),
  setTargetLanguage: (targetLanguage) => set({ targetLanguage }),
  setCurrentLevel: (currentLevel) =>
    set((state) => ({
      currentLevel,
      user: state.user ? { ...state.user, currentLevel } : null,
    })),
  logout: () =>
    set({
      user: null,
      isAuthenticated: false,
      currentLevel: "A1",
      targetLanguage: "English",
    }),
}));

