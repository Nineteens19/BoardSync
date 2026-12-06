import { useCallback, useRef, useState, type HTMLAttributes, type PointerEvent, type ReactNode } from 'react';

interface MagicCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  gradientColor?: string;
  gradientSize?: number;
  className?: string;
}

/**
 * Magic UI MagicCard — tactile container with subtle pointer-tracking radial spotlight
 * and crisp hairline elevation.
 */
export function MagicCard({
  children,
  gradientColor = 'rgba(0, 114, 206, 0.08)',
  gradientSize = 240,
  className = '',
  onPointerMove,
  onPointerLeave,
  ...rest
}: MagicCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const handlePointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const rect = cardRef.current?.getBoundingClientRect();
      if (rect) {
        setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      }
      onPointerMove?.(e);
    },
    [onPointerMove],
  );

  const handlePointerLeave = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      setPos(null);
      onPointerLeave?.(e);
    },
    [onPointerLeave],
  );

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`group relative overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_24px_-18px_rgba(0,114,206,0.14)] transition-all duration-200 hover:border-cerulean-200 hover:shadow-[0_2px_8px_rgba(0,114,206,0.08),0_12px_28px_-16px_rgba(0,114,206,0.18)] dark:border-zinc-800/90 dark:bg-zinc-900/95 dark:hover:border-cerulean-500/40 ${className}`}
      {...rest}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-[inherit] transition-opacity duration-300"
        style={{
          opacity: pos ? 1 : 0,
          background: pos
            ? `radial-gradient(${gradientSize}px circle at ${pos.x}px ${pos.y}px, ${gradientColor}, transparent 75%)`
            : 'none',
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
