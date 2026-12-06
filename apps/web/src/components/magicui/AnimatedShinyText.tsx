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
      className={`animate-magic-shiny-text inline-flex items-center gap-1.5 bg-gradient-to-r from-transparent via-cerulean-700/85 via-50% to-transparent bg-[length:var(--shiny-width)_100%] bg-clip-text bg-no-repeat text-cerulean-900/80 dark:via-cerulean-300 dark:text-cerulean-100/90 ${className}`}
    >
      {children}
    </span>
  );
}
