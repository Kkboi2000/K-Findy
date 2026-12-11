import { SET_VERSION } from '../content/photos';
import type { EditKind, Rect } from '../engine';
import type { SpotCount } from '../game/playlist';
import { callMessage, isAuthFailure, OnlineError, resetSignIn, signedIn } from './client';

export type RoomStatus = 'lobby' | 'playing' | 'finished';

/** One picture of a team game, as the host's app sent it. Answer boxes are in photo pixels. */
export interface RoundPlan {
  photoId: string;
  seed: number;
  width: number;
  height: number;
  spots: { id: number; kind: EditKind; box: Rect }[];
}

export interface Room {
  id: string;
  code: string;
  status: RoomStatus;
  spot_count: SpotCount;
  set_version: string;
  rounds: RoundPlan[];
  round_index: number;
  revealed: boolean;
  updated_at: string;
}

export interface RoomPlayer {
  id: string;
  name: string;
  color: string;
  is_admin: boolean;
  me: boolean;
}

export interface RoomFind {
  round: number;
  spot: number;
  player_id: string | null;
  color: string;
}

export interface RoomState {
  room: Room;
  players: RoomPlayer[];
  finds: RoomFind[];
}

export type ClaimResult = { result: 'hit' | 'taken'; spot: number } | { result: 'miss' | 'locked' | 'closed' };

export interface Entered {
  room_id: string;
  code: string;
}

/** Call one of the game's database functions; they check on the server who is asking. */
async function call<T>(fn: string, args: Record<string, unknown>, retry = true): Promise<T> {
  const sb = await signedIn();
  const { data, error, status } = await sb.rpc(fn, args);
  if (!error) return data as T;
  if (retry && isAuthFailure({ ...error, status })) {
    await resetSignIn();
    return call<T>(fn, args, false);
  }
  throw new OnlineError(callMessage(error));
}

export const rooms = {
  create: (name: string, color: string, spots: SpotCount) =>
    call<Entered>('create_room', { p_name: name, p_color: color, p_spots: spots, p_version: SET_VERSION }),
  join: (code: string, name: string, color: string) =>
    call<Entered>('join_room', { p_code: code, p_name: name, p_color: color, p_version: SET_VERSION }),
  /** Null when you are not (or no longer) in the room. */
  state: (room: string) => call<RoomState | null>('room_state', { p_room: room }),
  setMe: (room: string, name: string | null, color: string | null) => call<void>('set_me', { p_room: room, p_name: name, p_color: color }),
  setSpots: (room: string, spots: SpotCount) => call<void>('set_spots', { p_room: room, p_spots: spots }),
  start: (room: string, rounds: RoundPlan[]) => call<void>('start_game', { p_room: room, p_rounds: rounds }),
  claim: (room: string, round: number, x: number, y: number, tolerance: number) =>
    call<ClaimResult>('claim_spot', { p_room: room, p_round: round, p_x: x, p_y: y, p_tol: tolerance }),
  reveal: (room: string) => call<void>('reveal', { p_room: room }),
  next: (room: string) => call<void>('next_round', { p_room: room }),
  remove: (room: string, player: string) => call<void>('remove_player', { p_room: room, p_player: player }),
  leave: (room: string) => call<void>('leave_room', { p_room: room }),
};

export const messageOf = (e: unknown) => (e instanceof OnlineError ? e.message : 'Something went wrong. Please try again.');
