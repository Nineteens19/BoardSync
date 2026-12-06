import { useId } from 'react';

interface GridPatternProps {
  width?: number;
  height?: number;
  squares?: Array<[number, number]>;
  className?: string;
}

/**
 * Magic UI GridPattern — architectural hairline grid with subtle pulsing highlight cells.
 */
export function GridPattern({
  width = 44,
  height = 44,
  squares = [
    [1, 1],
    [3, 2],
    [5, 1],
    [2, 5],
    [6, 4],
    [4, 7],
    [8, 3],
    [1, 8],
    [7, 7],
  ],
  className = '',
}: GridPatternProps) {
  const id = useId();

  return (
    <svg
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full fill-cerulean-400/15 stroke-cerulean-400/20 ${className}`}
    >
      <defs>
        <pattern id={id} width={width} height={height} patternUnits="userSpaceOnUse">
          <path d={`M.5 ${height}V.5H${width}`} fill="none" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" strokeWidth={0} fill={`url(#${id})`} />
      {squares.length > 0 && (
        <svg x={0} y={0} className="overflow-visible">
          {squares.map(([x, y], idx) => (
            <rect
              key={`${x}-${y}-${idx}`}
              strokeWidth={0}
              width={width - 1}
              height={height - 1}
              x={x * width + 1}
              y={y * height + 1}
              className="animate-magic-grid-pulse"
              style={{ animationDelay: `${(idx % 5) * 0.9}s` }}
            />
          ))}
        </svg>
      )}
    </svg>
  );
}
