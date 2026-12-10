import type { Hunt } from '../engine';
import { judgeTap } from './hit';

export interface Miss {
  key: number;
  x: number;
  y: number;
}

export type Phase = 'loading' | 'playing' | 'cleared' | 'revealed';

export interface RoundState {
  phase: Phase;
  hunt: Hunt | null;
  found: number[];
  misses: Miss[];
  missCount: number;
  /** Taps are ignored until this time, after a miss, to stop spam-tapping. */
  lockedUntil: number;
  lastRepeat: { id: number; at: number } | null;
  startedAt: number;
  endedAt: number | null;
}

export type RoundAction =
  | { type: 'load' }
  | { type: 'start'; hunt: Hunt; now: number }
  | { type: 'tap'; x: number; y: number; tolerance: number; now: number }
  | { type: 'reveal'; now: number }
  | { type: 'forgetMiss'; key: number };

export const MISS_LOCK_MS = 450;

export const initialRound: RoundState = {
  phase: 'loading',
  hunt: null,
  found: [],
  misses: [],
  missCount: 0,
  lockedUntil: 0,
  lastRepeat: null,
  startedAt: 0,
  endedAt: null,
};

export function roundReducer(state: RoundState, action: RoundAction): RoundState {
  switch (action.type) {
    case 'load':
      return { ...initialRound };
    case 'start':
      return { ...initialRound, phase: 'playing', hunt: action.hunt, startedAt: action.now };
    case 'tap': {
      if (state.phase !== 'playing' || !state.hunt || action.now < state.lockedUntil) return state;
      const result = judgeTap(state.hunt.spots, new Set(state.found), action.x, action.y, action.tolerance);
      if (result.type === 'repeat') return { ...state, lastRepeat: { id: result.id, at: action.now } };
      if (result.type === 'miss') {
        return {
          ...state,
          misses: [...state.misses, { key: action.now + Math.random(), x: action.x, y: action.y }],
          missCount: state.missCount + 1,
          lockedUntil: action.now + MISS_LOCK_MS,
        };
      }
      const found = [...state.found, result.id];
      const cleared = found.length === state.hunt.spots.length;
      return { ...state, found, phase: cleared ? 'cleared' : 'playing', endedAt: cleared ? action.now : null };
    }
    case 'reveal':
      if (state.phase !== 'playing') return state;
      return { ...state, phase: 'revealed', endedAt: action.now };
    case 'forgetMiss':
      return { ...state, misses: state.misses.filter((m) => m.key !== action.key) };
  }
}
