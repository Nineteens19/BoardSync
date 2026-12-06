import type { CSSProperties, ReactNode } from 'react';

interface AnimatedShinyTextProps {
  children: ReactNode;
  className?: string;
  shimmerWidth?: number;
}

/**
 * Magic UI AnimatedShinyText — subtle traveling metallic glint for status chips & micro-headers.
 */
export function AnimatedShinyText({
  children,
  className = '',
  shimmerWidth = 90,
}: AnimatedShinyTextProps) {
  return (
    <span
      style={{ '--shiny-width': `${shimmerWidth}px` } as CSSProperties}
      className={`animate-magic-shiny-text inline-flex items-center gap-1.5 bg-gradient-to-r from-transparent via-zinc-900/85 via-50% to-transparent bg-[length:var(--shiny-width)_100%] bg-clip-text bg-no-repeat text-zinc-600/85 dark:via-white/90 dark:text-zinc-300/80 ${className}`}
    >
      {children}
    </span>
  );
}
