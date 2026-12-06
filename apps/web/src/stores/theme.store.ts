import { create } from 'zustand';

interface ThemeState {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  applyTheme: () => void;
}

const initialTheme: 'light' | 'dark' =
  typeof window !== 'undefined' && window.localStorage.getItem('boardsync_theme') === 'dark'
    ? 'dark'
    : 'light';

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: initialTheme,
  toggleTheme: () => {
    const next = get().theme === 'light' ? 'dark' : 'light';
    window.localStorage.setItem('boardsync_theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    set({ theme: next });
  },
  applyTheme: () => {
    document.documentElement.classList.toggle('dark', get().theme === 'dark');
  },
}));
