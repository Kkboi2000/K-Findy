import { describe, expect, it } from 'vitest';
import type { Hunt } from '../src/engine';
import { judgeTap } from '../src/game/hit';
import { initialRound, MISS_LOCK_MS, roundReducer } from '../src/game/soloGame';

const hunt: Hunt = {
  photoId: 'test', width: 400, height: 300, seed: 1,
  spots: [
    { id: 0, kind: 'remove', box: { x: 50, y: 50, w: 30, h: 30 } },
    { id: 1, kind: 'resize', box: { x: 300, y: 200, w: 30, h: 30 } },
  ],
  changes: [],
};

describe('judgeTap', () => {
  it('counts taps inside or near a box, and ignores far ones', () => {
    expect(judgeTap(hunt.spots, new Set(), 60, 60, 0)).toEqual({ type: 'hit', id: 0 });
    expect(judgeTap(hunt.spots, new Set(), 45, 60, 8)).toEqual({ type: 'hit', id: 0 });
    expect(judgeTap(hunt.spots, new Set(), 200, 150, 8)).toEqual({ type: 'miss' });
  });
  it('treats a found spot as a repeat', () => {
    expect(judgeTap(hunt.spots, new Set([0]), 60, 60, 0)).toEqual({ type: 'repeat', id: 0 });
  });
});

describe('roundReducer', () => {
  const start = roundReducer(initialRound, { type: 'start', hunt, now: 0 });
  const tap = (s: typeof start, x: number, y: number, now: number) => roundReducer(s, { type: 'tap', x, y, tolerance: 4, now });

  it('never counts the same spot twice', () => {
    let s = tap(start, 60, 60, 100);
    s = tap(s, 61, 61, 200);
    s = tap(s, 62, 62, 300);
    expect(s.found).toEqual([0]);
    expect(s.missCount).toBe(0);
  });

  it('locks the pencil briefly after a miss', () => {
    let s = tap(start, 200, 150, 100);
    expect(s.missCount).toBe(1);
    s = tap(s, 60, 60, 100 + MISS_LOCK_MS - 1);
    expect(s.found).toEqual([]);
    s = tap(s, 60, 60, 100 + MISS_LOCK_MS + 1);
    expect(s.found).toEqual([0]);
  });

  it('clears the round when every spot is found', () => {
    let s = tap(start, 60, 60, 100);
    s = tap(s, 310, 210, 900);
    expect(s.phase).toBe('cleared');
    expect(s.endedAt).toBe(900);
    expect(tap(s, 200, 150, 1000)).toBe(s);
  });

  it('reveal ends the round without awarding spots', () => {
    const s = roundReducer(tap(start, 60, 60, 100), { type: 'reveal', now: 500 });
    expect(s.phase).toBe('revealed');
    expect(s.found).toEqual([0]);
  });
});
