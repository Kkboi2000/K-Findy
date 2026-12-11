import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { signedIn } from './client';
import { messageOf, rooms, type RoomState } from './rooms';

export type Link = 'connecting' | 'live' | 'reconnecting';

export interface LiveRoom {
  /** undefined while loading; null once you are not in the room (left, removed, or it closed). */
  state: RoomState | null | undefined;
  /** Player ids with the room open right now. */
  online: ReadonlySet<string>;
  link: Link;
  problem: string | null;
  /** Ask the server again now (after your own action, so the screen never waits for the echo). */
  refresh: () => void;
}

/** Channels being closed, by topic: a new one on the same topic must wait (see subscribe). */
const closing = new Map<string, Promise<unknown>>();
const POLL_MS = 5000;

/**
 * Keeps one room in sync. The server's room_state is the single source of truth: any change
 * event just means "ask again", which also covers events Supabase can't filter (deletes).
 * Requests are coalesced, and polling only happens while the live connection is down.
 */
export function useRoom(roomId: string): LiveRoom {
  const [state, setState] = useState<RoomState | null | undefined>(undefined);
  const [online, setOnline] = useState<ReadonlySet<string>>(() => new Set());
  const [link, setLink] = useState<Link>('connecting');
  const [problem, setProblem] = useState<string | null>(null);
  const refreshRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const topic = `room:${roomId}`;
    let alive = true;
    let sb: SupabaseClient | null = null;
    let channel: RealtimeChannel | null = null;
    let timer = 0;
    let poll = 0;
    let running = false;
    let again = false;
    let live = false;

    const load = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const s = await rooms.state(roomId);
        if (!alive) return;
        setState(s);
        setProblem(null);
        if (s && !channel) void subscribe(s);
      } catch (e) {
        if (alive) setProblem(messageOf(e));
      } finally {
        running = false;
        if (again && alive) {
          again = false;
          void load();
        }
      }
    };
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(load, 60);
    };
    refreshRef.current = refresh;

    let polling = false;
    const setLive = (on: boolean) => {
      live = on;
      setLink(on ? 'live' : 'reconnecting');
      if (on && polling) {
        window.clearInterval(poll);
        polling = false;
      } else if (!on && !polling) {
        poll = window.setInterval(() => document.visibilityState === 'visible' && refresh(), POLL_MS);
        polling = true;
      }
    };

    const subscribe = async (s: RoomState) => {
      sb ??= await signedIn();
      await closing.get(topic);
      if (!alive || channel) return;
      const me = s.players.find((p) => p.me);
      channel = sb.channel(topic, { config: { presence: { key: me?.id ?? 'guest' } } });
      const ch = channel;
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${roomId}` }, refresh)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'finds', filter: `room_id=eq.${roomId}` }, refresh)
        // Deletes carry only the row's id and can't be filtered, so check whose they are.
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'rooms' }, (p) => (p.old as { id?: string })?.id === roomId && refresh())
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'players' }, refresh)
        .on('presence', { event: 'sync' }, () => alive && setOnline(new Set(Object.keys(ch.presenceState()))))
        .subscribe((status) => {
          if (!alive) return;
          if (status === 'SUBSCRIBED') {
            setLive(true);
            refresh(); // catch anything that changed while connecting
            void ch.track({ since: Date.now() });
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            setLive(false);
          }
        });
    };

    const onWake = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', refresh);
    void load();
    // If the live connection hasn't come up after a while, fall back to gentle polling.
    const fallback = window.setTimeout(() => alive && !live && setLive(false), 8000);

    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.clearTimeout(fallback);
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', refresh);
      if (sb && channel) {
        const done = sb.removeChannel(channel).catch(() => undefined).finally(() => closing.delete(topic));
        closing.set(topic, done);
      }
    };
  }, [roomId]);

  const refresh = useCallback(() => refreshRef.current(), []);
  return { state, online, link, problem, refresh };
}
