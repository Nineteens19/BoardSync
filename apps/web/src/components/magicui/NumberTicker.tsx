import { useEffect, useRef, useState } from 'react';

interface NumberTickerProps {
  value: number;
  decimalPlaces?: number;
  durationMs?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

/**
 * Magic UI NumberTicker — smooth ease-out numeric counter with tabular-nums alignment.
 */
export function NumberTicker({
  value,
  decimalPlaces = 0,
  durationMs = 550,
  prefix = '',
  suffix = '',
  className = '',
}: NumberTickerProps) {
  const [display, setDisplay] = useState(value);
  const prevValueRef = useRef(0);

  useEffect(() => {
    const startVal = prevValueRef.current;
    const endVal = Number.isFinite(value) ? value : 0;
    if (startVal === endVal) {
      setDisplay(endVal);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Cubic ease-out for crisp tactile settle
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startVal + (endVal - startVal) * eased;
      setDisplay(current);

      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        prevValueRef.current = endVal;
        setDisplay(endVal);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frameId);
      prevValueRef.current = endVal;
    };
  }, [value, durationMs]);

  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).format(Number.isFinite(display) ? display : 0);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
