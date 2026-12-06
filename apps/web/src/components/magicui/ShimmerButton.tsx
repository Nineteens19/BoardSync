import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ShimmerButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: 'obsidian' | 'subtle';
}

/**
 * Magic UI ShimmerButton — tactile retro-futuristic Cerulean CTA button
 * with a refined white specular sheen sweep.
 */
export function ShimmerButton({
  children,
  className = '',
  variant = 'obsidian',
  disabled,
  ...rest
}: ShimmerButtonProps) {
  const baseClass =
    variant === 'obsidian'
      ? 'bg-cerulean-600 text-white shadow-[0_1px_2px_rgba(0,76,135,0.28),inset_0_1px_0_rgba(255,255,255,0.26)] hover:bg-cerulean-700 dark:bg-cerulean-600 dark:text-white dark:shadow-[0_2px_10px_-2px_rgba(14,165,233,0.4),inset_0_1px_0_rgba(255,255,255,0.25)] dark:hover:bg-cerulean-500'
      : 'border border-zinc-200 bg-white text-zinc-900 shadow-2xs hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800';

  return (
    <button
      disabled={disabled}
      className={`group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl font-semibold transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-55 ${baseClass} ${className}`}
      {...rest}
    >
      {!disabled && variant === 'obsidian' && (
        <span
          aria-hidden="true"
          className="animate-magic-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent"
        />
      )}
      <span className="relative z-10 inline-flex items-center justify-center gap-2">{children}</span>
    </button>
  );
}
