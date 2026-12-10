import { describe, expect, it } from 'vitest';
import { PHOTOS } from '../src/content/photos';
import { planHunt, rectOf, renderPhoto, type Rect } from '../src/engine';
import { pickPhotos } from '../src/game/playlist';

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const files = { photo: 'p.webp', edits: 'e.webp' };

describe('photo library', () => {
  it('has all 24 photos, each with enough ready-made differences', () => {
    expect(PHOTOS).toHaveLength(24);
    for (const p of PHOTOS) {
      expect(p.objects.length, p.id).toBeGreaterThanOrEqual(8);
      for (const o of p.objects) {
        for (const v of o.variants) {
          expect(['remove', 'recolor', 'resize']).toContain(v.kind);
          const [x, y, w, h] = v.at;
          expect(x >= 0 && y >= 0 && x + w <= p.width && y + h <= p.height, `${p.id}/${o.id} patch inside photo`).toBe(true);
          expect(v.from[0] + w <= p.atlas[0] && v.from[1] + h <= p.atlas[1], `${p.id}/${o.id} patch inside sheet`).toBe(true);
          const b = rectOf(v.box);
          expect(b.x >= x - 1 && b.y >= y - 1 && b.x + b.w <= x + w + 1 && b.y + b.h <= y + h + 1, `${p.id}/${o.id} answer inside patch`).toBe(true);
        }
      }
    }
  });
});

describe('planHunt', () => {
  it.each(PHOTOS.map((p) => [p.id, p] as const))('%s: always finds 3, 5 and 7 separate differences', (_, photo) => {
    for (const count of [3, 5, 7]) {
      for (let seed = 1; seed <= 40; seed++) {
        const hunt = planHunt(photo, { count, seed });
        expect(hunt.spots).toHaveLength(count);
        const objs = hunt.changes.map((c) => c.objectId);
        expect(new Set(objs).size).toBe(objs.length);
        for (let i = 0; i < hunt.spots.length; i++) for (let j = i + 1; j < hunt.spots.length; j++) expect(overlap(hunt.spots[i].box, hunt.spots[j].box)).toBe(false);
      }
    }
  });

  it('is reproducible from its seed, and different seeds differ', () => {
    const p = PHOTOS[0];
    expect(planHunt(p, { count: 5, seed: 9 })).toEqual(planHunt(p, { count: 5, seed: 9 }));
    expect(planHunt(p, { count: 5, seed: 10 }).changes).not.toEqual(planHunt(p, { count: 5, seed: 9 }).changes);
  });

  it('mixes missing, colour and size changes', () => {
    const kinds = PHOTOS.flatMap((p) => planHunt(p, { count: 7, seed: 3 }).spots.map((s) => s.kind));
    for (const k of ['remove', 'recolor', 'resize']) expect(kinds.filter((x) => x === k).length).toBeGreaterThan(kinds.length / 6);
  });
});

describe('renderPhoto', () => {
  it('draws the patches only on the changed side', () => {
    const p = PHOTOS[0];
    const hunt = planHunt(p, { count: 5, seed: 1 });
    const left = renderPhoto(p, files, hunt, 'left'), right = renderPhoto(p, files, hunt, 'right');
    expect(left.match(/e\.webp/g)).toBeNull();
    expect(right.match(/e\.webp/g)).toHaveLength(5);
    expect(left).toContain('p.webp');
  });
});

describe('pickPhotos', () => {
  it('picks 4 different photos and avoids recent ones', () => {
    const recent = PHOTOS.slice(0, 15).map((p) => p.id);
    for (let i = 0; i < 20; i++) {
      const pick = pickPhotos(PHOTOS, 4, recent);
      expect(new Set(pick.map((p) => p.id)).size).toBe(4);
      expect(pick.every((p) => !recent.includes(p.id))).toBe(true);
    }
  });
});
