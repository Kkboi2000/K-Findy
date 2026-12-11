import { useCallback, useEffect, useState } from 'react';
import type { RoomState } from '../../online/rooms';
import { messageOf } from '../../online/rooms';
import type { LiveRoom } from '../../online/useRoom';
import { BackIcon, DoorIcon } from '../icons';

export interface TeamProps {
  live: LiveRoom;
  state: RoomState;
  onLeave: () => void;
}

/** Run a room action: one at a time, with a readable error, then refresh the room. */
export function useAction(refresh: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(messageOf(e));
      } finally {
        setBusy(false);
        refresh();
      }
    },
    [refresh],
  );
  return { busy, error, setError, act };
}

/** Leaving takes two taps, so a stray tap never drops you out of a game. */
export function LeaveButton({ onLeave }: { onLeave: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return armed ? (
    <button className="btn btn-quiet leave-armed" onClick={onLeave}>
      <DoorIcon /> Leave room
    </button>
  ) : (
    <button className="icon-btn" aria-label="Leave room" onClick={() => setArmed(true)}>
      <BackIcon />
    </button>
  );
}

export function LinkPill({ link }: { link: LiveRoom['link'] }) {
  return link === 'reconnecting' ? (
    <div className="link-pill" role="status">
      <span className="spinner small" aria-hidden="true" /> Reconnecting…
    </div>
  ) : null;
}

/** A short-lived message at the bottom of the screen. */
export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(onDone, 4000);
    return () => clearTimeout(t);
  }, [message, onDone]);
  return message ? (
    <p className="toast" role="alert">
      {message}
    </p>
  ) : null;
}
