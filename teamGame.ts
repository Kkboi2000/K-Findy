import { photoById } from '../content/photos';
import { planHunt, randomSeed, type Hunt, type Photo } from '../engine';
import type { RoomFind, RoomPlayer, RoomState, RoundPlan } from '../online/rooms';
import type { SpotCount } from './playlist';

/**
 * The host's app picks each picture's differences, as in solo. It sends the seed (so every
 * player's app draws the same differences) and the answer boxes (so the server can check claims).
 */
export function planRounds(photos: Photo[], count: SpotCount, seed: () => number = randomSeed): RoundPlan[] {
  return photos.map((photo) => {
    const s = seed();
    const hunt = planHunt(photo, { count, seed: s });
    return { photoId: photo.id, seed: s, width: hunt.width, height: hunt.height, spots: hunt.spots.map(({ id, kind, box }) => ({ id, kind, box })) };
  });
}

/**
 * Rebuild a picture's differences from its seed. Returns null if this app's photos would
 * draw something different from the answers the server holds (an out-of-date app).
 */
export function huntFor(plan: RoundPlan | undefined): { photo: Photo; hunt: Hunt } | null {
  const photo = plan && photoById(plan.photoId);
  if (!plan || !photo || !Array.isArray(plan.spots)) return null;
  const hunt = planHunt(photo, { count: plan.spots.length, seed: plan.seed });
  const close = (a: number, b: number) => Math.abs(a - b) < 0.01;
  const same =
    hunt.spots.length === plan.spots.length &&
    hunt.spots.every((s, i) => {
      const t = plan.spots[i]?.box;
      return t && plan.spots[i].id === s.id && close(t.x, s.box.x) && close(t.y, s.box.y) && close(t.w, s.box.w) && close(t.h, s.box.h);
    });
  return same ? { photo, hunt } : null;
}

/** Who found which difference in one picture, by spot id. */
export function findsIn(finds: RoomFind[], round: number): Map<number, RoomFind> {
  return new Map(finds.filter((f) => f.round === round).map((f) => [f.spot, f]));
}

export const spotsIn = (state: RoomState, round: number) => state.room.rounds[round]?.spots.length ?? state.room.spot_count;

/** Every difference in the current picture has been found. */
export const isCleared = (state: RoomState) => findsIn(state.finds, state.room.round_index).size >= spotsIn(state, state.room.round_index);

/** Pictures where the team found everything. */
export function clearedRounds(state: RoomState): number {
  return state.room.rounds.filter((_, i) => findsIn(state.finds, i).size >= spotsIn(state, i)).length;
}

export interface Score {
  player: RoomPlayer | null;
  name: string;
  color: string;
  found: number;
}

/** Differences found per player, most first. Finds by players who have left are grouped. */
export function scoreboard(state: RoomState, round?: number): Score[] {
  const here = new Set(state.players.map((p) => p.id));
  const counts = new Map<string, number>();
  for (const f of state.finds) {
    if (round !== undefined && f.round !== round) continue;
    const key = f.player_id && here.has(f.player_id) ? f.player_id : 'gone';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const rows: Score[] = state.players.map((p) => ({ player: p, name: p.name, color: p.color, found: counts.get(p.id) ?? 0 }));
  const gone = counts.get('gone');
  if (gone) rows.push({ player: null, name: 'Players who left', color: '#93abcc', found: gone });
  return rows.sort((a, b) => b.found - a.found);
}

/** A friendly line about who did best, or null when nobody found anything. */
export function leader(rows: Score[]): string | null {
  const [a, b] = rows;
  if (!a || a.found === 0) return null;
  if (b && b.found === a.found) return 'A tie at the top!';
  return `${a.player?.me ? 'You' : a.name} found the most.`;
}
