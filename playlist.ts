import type { Photo } from '../engine';
import { shuffle, type Rng } from '../engine';

export type SpotCount = 3 | 5 | 7;
export const SPOT_COUNTS: SpotCount[] = [3, 5, 7];
export const PHOTOS_PER_GAME = 4;

/** A game: a few photos played one after another. */
export interface Playlist {
  count: SpotCount;
  photos: Photo[];
}

/** Pick photos at random, preferring ones not seen in recent games. */
export function pickPhotos(all: Photo[], n: number, recent: string[], rng: Rng = Math.random): Photo[] {
  const fresh = shuffle(rng, all.filter((p) => !recent.includes(p.id)));
  const seen = shuffle(rng, all.filter((p) => recent.includes(p.id)));
  return [...fresh, ...seen].slice(0, n);
}
