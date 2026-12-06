import type { CSSProperties } from 'react';

interface BorderBeamProps {
  className?: string;
  size?: number;
  duration?: number;
  delay?: number;
  borderWidth?: number;
  radius?: number;
  colorFrom?: string;
  colorTo?: string;
}

/**
 * Magic UI BorderBeam — subtle specular light beam gliding smoothly along a card border.
 * Tuned to cool architectural zinc/sky tones by default rather than loud neon gradients.
 */
export function BorderBeam({
  className = '',
  size = 180,
  duration = 11,
  delay = 0,
  borderWidth = 1.5,
  radius = 16,
  colorFrom = '#71717a',
  colorTo = '#18181b',
}: BorderBeamProps) {
  const style = {
    '--beam-duration': `${duration}s`,
    '--beam-delay': `${delay}s`,
    '--beam-radius': `${radius}px`,
    borderWidth: `${borderWidth}px`,
    maskClip: 'padding-box, border-box',
    WebkitMaskClip: 'padding-box, border-box',
    maskComposite: 'intersect',
    WebkitMaskComposite: 'source-in',
    maskImage: 'linear-gradient(transparent, transparent), linear-gradient(#000, #000)',
    WebkitMaskImage: 'linear-gradient(transparent, transparent), linear-gradient(#000, #000)',
  } as CSSProperties;

  return (
    <div
      aria-hidden="true"
      style={style}
      className={`pointer-events-none absolute inset-0 rounded-[inherit] border border-transparent ${className}`}
    >
      <div
        className="animate-magic-border-beam absolute aspect-square"
        style={{
          width: `${size}px`,
          background: `linear-gradient(to left, ${colorFrom}, ${colorTo}, transparent)`,
        }}
      />
    </div>
  );
}
