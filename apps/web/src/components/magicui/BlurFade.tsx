import type { CSSProperties, ReactNode } from 'react';

interface BlurFadeProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  yOffset?: number;
}

/**
 * Magic UI BlurFade — smooth blur-to-crisp staggered entrance animation.
 */
export function BlurFade({
  children,
  className = '',
  delay = 0,
  duration = 420,
  yOffset = 8,
}: BlurFadeProps) {
  const style = {
    '--bf-delay': `${delay}ms`,
    '--bf-duration': `${duration}ms`,
    '--bf-y': `${yOffset}px`,
  } as CSSProperties;

  return (
    <div style={style} className={`animate-magic-blur-fade ${className}`}>
      {children}
    </div>
  );
}
