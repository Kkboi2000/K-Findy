import type { Rect } from '../engine';

export type TapResult = { type: 'hit'; id: number } | { type: 'repeat'; id: number } | { type: 'miss' };

interface Target {
  id: number;
  box: Rect;
}

/** Distance from a point to a rectangle's edge (0 when inside). */
export function distanceToBox(x: number, y: number, b: Rect): number {
  const dx = Math.max(b.x - x, 0, x - (b.x + b.w));
  const dy = Math.max(b.y - y, 0, y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

/**
 * Decide what a tap means. `tolerance` is in image pixels and is added around
 * every answer box, so fingers on small screens are treated fairly.
 * Tapping an already-found spot is a "repeat" and never counts again.
 */
export function judgeTap(targets: Target[], found: ReadonlySet<number>, x: number, y: number, tolerance: number): TapResult {
  let best: Target | null = null;
  let bestDist = Infinity;
  for (const t of targets) {
    const d = distanceToBox(x, y, t.box);
    if (d <= tolerance && d < bestDist) {
      best = t;
      bestDist = d;
    }
  }
  if (!best) return { type: 'miss' };
  return found.has(best.id) ? { type: 'repeat', id: best.id } : { type: 'hit', id: best.id };
}
