import { create } from 'zustand';

export type ToastVariant = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  durationMs: number;
}

interface ToastStoreState {
  toasts: ToastItem[];
  push: (toast: Omit<ToastItem, 'id' | 'durationMs'> & { durationMs?: number }) => string;
  dismiss: (id: string) => void;
  success: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export const useToastStore = create<ToastStoreState>((set, get) => ({
  toasts: [],

  push: ({ variant, title, description, durationMs }) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const ttl = durationMs ?? (variant === 'error' || variant === 'warning' ? 5000 : 3200);
    const nextItem: ToastItem = {
      id,
      variant,
      title,
      ...(description ? { description } : {}),
      durationMs: ttl,
    };

    set((state) => ({
      toasts: [...state.toasts.slice(-3), nextItem],
    }));

    const timer = setTimeout(() => {
      get().dismiss(id);
    }, ttl);
    timers.set(id, timer);

    return id;
  },

  dismiss: (id) => {
    const existingTimer = timers.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timers.delete(id);
    }
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  success: (title, description) =>
    get().push({ variant: 'success', title, ...(description ? { description } : {}) }),
  info: (title, description) =>
    get().push({ variant: 'info', title, ...(description ? { description } : {}) }),
  warning: (title, description) =>
    get().push({ variant: 'warning', title, ...(description ? { description } : {}) }),
  error: (title, description) =>
    get().push({ variant: 'error', title, ...(description ? { description } : {}) }),
}));

export const toast = {
  success: (title: string, description?: string) =>
    useToastStore.getState().success(title, description),
  info: (title: string, description?: string) => useToastStore.getState().info(title, description),
  warning: (title: string, description?: string) =>
    useToastStore.getState().warning(title, description),
  error: (title: string, description?: string) =>
    useToastStore.getState().error(title, description),
};
