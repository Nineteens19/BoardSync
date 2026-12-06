import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToastStore, type ToastVariant } from '../stores/toast.store.js';

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; iconWrap: string; bar: string }
> = {
  success: {
    container:
      'border-emerald-200 bg-white/95 text-slate-900 shadow-lg shadow-emerald-950/10 dark:border-emerald-800 dark:bg-slate-900/95 dark:text-white',
    iconWrap: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400',
    bar: 'bg-emerald-500',
  },
  info: {
    container:
      'border-indigo-200 bg-white/95 text-slate-900 shadow-lg shadow-indigo-950/10 dark:border-indigo-800 dark:bg-slate-900/95 dark:text-white',
    iconWrap: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400',
    bar: 'bg-indigo-500',
  },
  warning: {
    container:
      'border-amber-300 bg-white/95 text-slate-900 shadow-lg shadow-amber-950/10 dark:border-amber-800 dark:bg-slate-900/95 dark:text-white',
    iconWrap: 'bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400',
    bar: 'bg-amber-500',
  },
  error: {
    container:
      'border-rose-300 bg-white/95 text-slate-900 shadow-lg shadow-rose-950/10 dark:border-rose-800 dark:bg-slate-900/95 dark:text-white',
    iconWrap: 'bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400',
    bar: 'bg-rose-500',
  },
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  if (variant === 'success') return <CheckCircle2 className="h-4 w-4" />;
  if (variant === 'warning') return <AlertTriangle className="h-4 w-4" />;
  if (variant === 'error') return <XCircle className="h-4 w-4" />;
  return <Info className="h-4 w-4" />;
}

export function ToastViewport() {
  const { toasts, dismiss } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed left-1/2 top-4 z-[100] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col gap-2.5"
    >
      {toasts.map((item) => {
        const style = VARIANT_STYLES[item.variant];
        return (
          <div
            key={item.id}
            role="status"
            data-testid={`toast-${item.variant}`}
            className={`animate-toast-in pointer-events-auto relative overflow-hidden rounded-xl border backdrop-blur-md ${style.container}`}
          >
            <div className="flex items-start gap-3 px-4 py-3">
              <div
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${style.iconWrap}`}
              >
                <ToastIcon variant={item.variant} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold leading-snug">{item.title}</div>
                {item.description && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {item.description}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Close notification"
                className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Animated countdown progress bar */}
            <div className="h-0.5 w-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`animate-toast-progress h-full origin-left ${style.bar}`}
                style={{ animationDuration: `${item.durationMs}ms` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
