import type { EditKind, Photo, Rect } from './photo';
import { rectOf } from './photo';
import { mulberry32, shuffle, type Rng } from './random';

export interface Spot {
  id: number;
  kind: EditKind;
  box: Rect;
}

/** Which version of which object appears in the changed picture. */
export interface Change {
  objectId: string;
  variant: number;
}

export interface Hunt {
  photoId: string;
  width: number;
  height: number;
  seed: number;
  spots: Spot[];
  changes: Change[];
}

/**
 * Bump when planHunt would choose differently for the same seed. Team games rely on every
 * player's app turning the same seed into the same differences.
 */
export const PLAN_VERSION = 1;

const GAP = 16;
const apart = (a: Rect, b: Rect) =>
  a.x + a.w + GAP <= b.x || b.x + b.w + GAP <= a.x || a.y + a.h + GAP <= b.y || b.y + b.h + GAP <= a.y;

/** Prefer kinds the hunt has used least, so a round mixes missing, colour and size. */
function rank(kinds: EditKind[], used: Record<EditKind, number>, rng: Rng) {
  return kinds
    .map((k, i) => ({ i, score: 1 / (1 + used[k]) + rng() * 0.4 }))
    .sort((a, b) => b.score - a.score)
    .map((e) => e.i);
}

/** Choose which objects change, and how. The same seed always gives the same hunt. */
export function planHunt(photo: Photo, { count, seed }: { count: number; seed: number }): Hunt {
  const rng = mulberry32(seed);
  const used: Record<EditKind, number> = { remove: 0, recolor: 0, resize: 0 };
  const spots: Spot[] = [];
  const changes: Change[] = [];
  for (const obj of shuffle(rng, photo.objects)) {
    if (spots.length === count) break;
    for (const v of rank(obj.variants.map((x) => x.kind), used, rng)) {
      const variant = obj.variants[v];
      const box = rectOf(variant.box);
      if (!spots.every((s) => apart(s.box, box))) continue;
      used[variant.kind]++;
      spots.push({ id: spots.length, kind: variant.kind, box });
      changes.push({ objectId: obj.id, variant: v });
      break;
    }
  }
  return { photoId: photo.id, width: photo.width, height: photo.height, seed, spots, changes };
}
