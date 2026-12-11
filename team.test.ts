import { describe, expect, it } from 'vitest';
import { PHOTOS, SET_VERSION } from '../src/content/photos';
import { mulberry32 } from '../src/engine';
import { clearedRounds, findsIn, huntFor, isCleared, leader, planRounds, scoreboard } from '../src/game/teamGame';
import type { RoomState } from '../src/online/rooms';

/** What the server sends back is JSON: plans must survive the round trip unchanged. */
const viaServer = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe('team rounds', () => {
  it('every player rebuilds exactly the differences the host planned', () => {
    const rng = mulberry32(7);
    for (const count of [3, 5, 7] as const) {
      const plans = viaServer(planRounds(PHOTOS.slice(0, 12), count, () => Math.floor(rng() * 2 ** 31)));
      for (const plan of plans) {
        const built = huntFor(plan);
        expect(built, plan.photoId).not.toBeNull();
        expect(built!.hunt.spots.map((s) => s.box)).toEqual(plan.spots.map((s) => s.box));
        expect(built!.hunt.changes).toHaveLength(count);
      }
    }
  });

  it('a picture this app would draw differently is refused, not shown wrong', () => {
    const [plan] = viaServer(planRounds([PHOTOS[0]], 5, () => 99));
    expect(huntFor({ ...plan, seed: 100 })).toBeNull();
    expect(huntFor({ ...plan, photoId: 'not-a-photo' })).toBeNull();
    expect(huntFor(undefined)).toBeNull();
  });

  it('the version stamp names the planner and the photo set', () => {
    expect(SET_VERSION).toMatch(new RegExp(`^p\\d+-${PHOTOS.length}-[0-9a-z]+$`));
  });
});

const player = (id: string, name: string, color: string, extra = {}) => ({ id, name, color, is_admin: false, me: false, ...extra });

function room(finds: RoomState['finds'], players = [player('a', 'Krit', '#ff4d6d', { is_admin: true, me: true }), player('b', 'Bea', '#4d7cff')]): RoomState {
  const spots = [0, 1, 2].map((id) => ({ id, kind: 'remove' as const, box: { x: id * 100, y: 0, w: 50, h: 50 } }));
  return {
    room: {
      id: 'r', code: '12345', status: 'playing', spot_count: 3, set_version: SET_VERSION, round_index: 0, revealed: false, updated_at: '',
      rounds: [0, 1].map((i) => ({ photoId: PHOTOS[i].id, seed: i, width: 1000, height: 600, spots })),
    },
    players,
    finds,
  };
}

describe('team scores', () => {
  const f = (round: number, spot: number, player_id: string | null, color = '#fff') => ({ round, spot, player_id, color });

  it('counts finds per player, most first, and groups players who left', () => {
    const s = room([f(0, 0, 'b'), f(0, 1, 'b'), f(0, 2, 'a'), f(1, 0, 'gone-player'), f(1, 1, null)]);
    const rows = scoreboard(s);
    expect(rows.map((r) => [r.name, r.found])).toEqual([['Bea', 2], ['Players who left', 2], ['Krit', 1]]);
    expect(scoreboard(s, 1).find((r) => r.name === 'Players who left')?.found).toBe(2);
  });

  it('knows when a picture is cleared, and how many were', () => {
    expect(isCleared(room([f(0, 0, 'a'), f(0, 1, 'b')]))).toBe(false);
    const all = room([f(0, 0, 'a'), f(0, 1, 'b'), f(0, 2, 'b')]);
    expect(isCleared(all)).toBe(true);
    expect(clearedRounds(all)).toBe(1);
    expect(findsIn(all.finds, 0).get(2)?.player_id).toBe('b');
  });

  it('names the leader, a tie, or nobody', () => {
    expect(leader(scoreboard(room([f(0, 0, 'b')])))).toBe('Bea found the most.');
    expect(leader(scoreboard(room([f(0, 0, 'a')])))).toBe('You found the most.');
    expect(leader(scoreboard(room([f(0, 0, 'a'), f(0, 1, 'b')])))).toBe('A tie at the top!');
    expect(leader(scoreboard(room([])))).toBeNull();
  });
});
