import type { Rect } from '../engine';

/**
 * The pencil marks drawn on the pictures. Sizes are in image pixels;
 * `unit` converts one screen pixel into image pixels so strokes stay the
 * same thickness however far you zoom.
 */
export function loopPath(b: Rect, seed: number, unit: number): string {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const rx = b.w * 0.62 + 6 * unit, ry = b.h * 0.62 + 6 * unit;
  const pts: string[] = [];
  const steps = 56;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const a = -0.9 + t * Math.PI * 2 * 1.1;
    const grow = 0.95 + t * 0.12;
    const wobble = 1 + 0.045 * Math.sin(3 * a + seed) + 0.025 * Math.sin(5 * a + seed * 2.3);
    pts.push(`${(cx + Math.cos(a) * rx * grow * wobble).toFixed(1)} ${(cy + Math.sin(a) * ry * grow * wobble).toFixed(1)}`);
  }
  return `M${pts.join(' L')}`;
}

export function FoundLoop({ box, id, unit, color, nudge }: { box: Rect; id: number; unit: number; color: string; nudge?: number }) {
  return (
    <g key={nudge} className={nudge ? 'mark-nudge' : undefined} style={{ transformOrigin: `${box.x + box.w / 2}px ${box.y + box.h / 2}px` }}>
      <path d={loopPath(box, id * 1.7 + 0.4, unit)} pathLength={1} className="mark-loop" stroke={color} strokeWidth={3.6 * unit} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

export function RevealRing({ box, unit }: { box: Rect; unit: number }) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const r = Math.max(box.w, box.h) * 0.66 + 6 * unit;
  return (
    <g className="mark-reveal" style={{ transformOrigin: `${cx}px ${cy}px` }}>
      <circle cx={cx} cy={cy} r={r} className="mark-underlay" strokeWidth={8 * unit} fill="none" />
      <circle cx={cx} cy={cy} r={r} strokeWidth={4.5 * unit} strokeDasharray={`${14 * unit} ${7 * unit}`} strokeLinecap="round" fill="none" />
    </g>
  );
}

export function MissMark({ x, y, unit, onDone }: { x: number; y: number; unit: number; onDone?: () => void }) {
  const s = 11 * unit;
  return (
    <g className="mark-miss" style={{ transformOrigin: `${x}px ${y}px` }} onAnimationEnd={onDone}>
      <path d={`M${x - s} ${y - s} L${x + s} ${y + s} M${x + s} ${y - s} L${x - s} ${y + s}`} className="mark-underlay" strokeWidth={8 * unit} strokeLinecap="round" fill="none" />
      <path d={`M${x - s} ${y - s} L${x + s} ${y + s} M${x + s} ${y - s} L${x - s} ${y + s}`} strokeWidth={4.5 * unit} strokeLinecap="round" fill="none" />
    </g>
  );
}
