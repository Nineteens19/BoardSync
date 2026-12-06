import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToastStore, type ToastVariant } from '../stores/toast.store.js';

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; iconWrap: string; bar: string }
> = {
  success: {
    container:
      'border-zinc-200/90 bg-white/92 text-zinc-950 shadow-[0_12px_32px_-12px_rgba(24,24,27,0.2)] dark:border-zinc-800 dark:bg-zinc-900/92 dark:text-white',
    iconWrap: 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400',
    bar: 'bg-emerald-500',
  },
  info: {
    container:
      'border-zinc-200/90 bg-white/95 text-zinc-950 shadow-[0_12px_32px_-12px_rgba(0,114,206,0.2)] dark:border-zinc-800 dark:bg-zinc-900/95 dark:text-white',
    iconWrap: 'bg-cerulean-50 text-cerulean-700 dark:bg-cerulean-500/20 dark:text-cerulean-300',
    bar: 'bg-cerulean-600 dark:bg-cerulean-400',
  },
  warning: {
    container:
      'border-amber-200/90 bg-white/92 text-zinc-950 shadow-[0_12px_32px_-12px_rgba(24,24,27,0.2)] dark:border-amber-900/70 dark:bg-zinc-900/92 dark:text-white',
    iconWrap: 'bg-amber-500/12 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400',
    bar: 'bg-amber-500',
  },
  error: {
    container:
      'border-rose-200/90 bg-white/92 text-zinc-950 shadow-[0_12px_32px_-12px_rgba(24,24,27,0.2)] dark:border-rose-900/70 dark:bg-zinc-900/92 dark:text-white',
    iconWrap: 'bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400',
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
            className={`animate-toast-in pointer-events-auto relative overflow-hidden rounded-2xl border backdrop-blur-xl ${style.container}`}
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
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {item.description}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Close notification"
                className="shrink-0 rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Animated countdown progress bar */}
            <div className="h-0.5 w-full bg-zinc-100 dark:bg-zinc-800">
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
