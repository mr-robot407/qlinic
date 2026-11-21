import { useMemo } from 'react';
import { qrMatrix } from '../lib/qr';

/** Always black on white with a 4-module quiet zone, whatever the theme, so every phone camera reads it. */
export function Qr({ text, label }: { text: string; label: string }) {
  const { d, n } = useMemo(() => {
    const m = qrMatrix(text);
    return { n: m.length + 8, d: m.flatMap((row, r) => row.map((on, c) => (on ? `M${c + 4} ${r + 4}h1v1h-1z` : ''))).join('') };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${n} ${n}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
