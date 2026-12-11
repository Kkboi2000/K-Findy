import { useCallback, useEffect } from 'react';
import { forgetRoom, saveRoom } from '../../lib/recent';
import { rooms } from '../../online/rooms';
import { useRoom } from '../../online/useRoom';
import { TeamLobby } from './TeamLobby';
import { TeamPlay } from './TeamPlay';

/** One team room: the lobby, the game, and the results, kept live for everyone in it. */
export function TeamScreen({ roomId, onExit }: { roomId: string; onExit: (notice?: string) => void }) {
  const live = useRoom(roomId);
  const { state, problem } = live;

  useEffect(() => {
    if (state) saveRoom({ id: state.room.id, code: state.room.code });
    if (state === null) {
      forgetRoom(roomId);
      onExit('You’re no longer in that room. It may have closed, or the host removed you.');
    }
  }, [state, roomId, onExit]);

  const leave = useCallback(async () => {
    forgetRoom(roomId);
    try {
      await rooms.leave(roomId);
    } catch {
      /* offline: the room hands over or closes on its own later */
    }
    onExit();
  }, [roomId, onExit]);

  if (state === undefined) {
    return (
      <main className="summary screen-enter">
        {problem ? (
          <>
            <h1 className="opening-title">Can’t open the room</h1>
            <p className="summary-lead">{problem}</p>
          </>
        ) : (
          <>
            <span className="spinner" aria-label="Opening the room" />
            <p className="summary-lead">Opening the room…</p>
          </>
        )}
        <div className="summary-actions">
          <button className="btn btn-secondary" onClick={() => onExit()}>Back to start</button>
        </div>
      </main>
    );
  }
  if (state === null) return null;
  return state.room.status === 'playing' ? <TeamPlay live={live} state={state} onLeave={leave} /> : <TeamLobby live={live} state={state} onLeave={leave} />;
}
