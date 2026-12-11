import { useEffect, useState } from 'react';
import { PHOTOS } from '../../content/photos';
import { PHOTOS_PER_GAME, pickPhotos } from '../../game/playlist';
import { clearedRounds, leader, planRounds, scoreboard } from '../../game/teamGame';
import { readRecent, rememberPlayed } from '../../lib/recent';
import { rooms, type RoomPlayer, type RoomState } from '../../online/rooms';
import { CloseIcon, CrownIcon, PlayIcon, ShareIcon } from '../icons';
import { ColorPicker, SpotPicker } from '../pickers';
import { LeaveButton, LinkPill, useAction, type TeamProps } from './shared';

/** The room before a game, and between games (with the results on top). */
export function TeamLobby({ live, state, onLeave }: TeamProps) {
  const { room, players } = state;
  const me = players.find((p) => p.me);
  const host = players.find((p) => p.is_admin);
  const isHost = !!me?.is_admin;
  const finished = room.status === 'finished';
  const { busy, error, act } = useAction(live.refresh);

  const start = () =>
    act(async () => {
      const photos = pickPhotos(PHOTOS, PHOTOS_PER_GAME, readRecent());
      await rooms.start(room.id, planRounds(photos, room.spot_count));
      rememberPlayed(photos.map((p) => p.id));
    });

  return (
    <main className="lobby screen-enter">
      <header className="lobby-bar">
        <LeaveButton onLeave={onLeave} />
        <RoomCode code={room.code} />
        <InviteButton code={room.code} />
      </header>

      {finished && <Results state={state} />}

      <section className="card" aria-labelledby="players-title">
        <h2 className="card-title" id="players-title">
          Players <span>{players.length} of 8</span>
        </h2>
        <PlayerList players={players} online={live.online} presence={live.link === 'live'} canRemove={isHost && !busy} onRemove={(id) => act(() => rooms.remove(room.id, id))} />
      </section>

      {me && (
        <section className="card">
          <ColorPicker id="lobby-color" value={me.color} taken={players.filter((p) => !p.me).map((p) => p.color)} disabled={busy} onChange={(c) => act(() => rooms.setMe(room.id, null, c))} />
        </section>
      )}

      {isHost ? (
        <section className="card host-card">
          <SpotPicker id="lobby-spots" value={room.spot_count} disabled={busy} onChange={(n) => n !== room.spot_count && act(() => rooms.setSpots(room.id, n))} />
          <button className="btn btn-primary btn-wide" disabled={busy} onClick={start}>
            <PlayIcon /> {finished ? `Play ${PHOTOS_PER_GAME} new pictures` : `Start: ${PHOTOS_PER_GAME} pictures`}
          </button>
          {players.length === 1 && <p className="hint">Share the room code so friends can join. You can also start on your own.</p>}
        </section>
      ) : (
        <p className="lobby-wait" role="status">
          <span className="dots" aria-hidden="true"><i /><i /><i /></span>
          Waiting for {host?.name ?? 'the host'} to start {finished ? 'another game' : 'the game'}
        </p>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}
      <LinkPill link={live.link} />
    </main>
  );
}

function RoomCode({ code }: { code: string }) {
  return (
    <div className="room-code">
      <span>Room code</span>
      <strong aria-label={`Room code ${code.split('').join(' ')}`}>
        {code.split('').map((d, i) => (
          <b key={i} aria-hidden="true">{d}</b>
        ))}
      </strong>
    </div>
  );
}

/** Share a link that opens K-Findy with the code already filled in. */
function InviteButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(t);
  }, [copied]);
  const invite = async () => {
    const url = `${location.origin}${location.pathname}?room=${code}`;
    const text = `Join my K-Findy game! Room code ${code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'K-Findy', text, url });
      else {
        await navigator.clipboard.writeText(`${text}: ${url}`);
        setCopied(true);
      }
    } catch {
      /* share sheet closed */
    }
  };
  return (
    <button className="btn btn-quiet invite" onClick={invite} aria-label="Invite friends">
      <ShareIcon /> <span>{copied ? 'Link copied' : 'Invite'}</span>
    </button>
  );
}

function PlayerList({ players, online, presence, canRemove, onRemove }: { players: RoomPlayer[]; online: ReadonlySet<string>; presence: boolean; canRemove: boolean; onRemove: (id: string) => void }) {
  return (
    <ul className="players">
      {players.map((p) => {
        const away = presence && !p.me && !online.has(p.id);
        return (
          <li key={p.id} className={away ? 'away' : undefined} style={{ ['--c' as string]: p.color }}>
            <i className="dot" aria-hidden="true" />
            <span className="pname">
              {p.name}
              {p.me && <em> (you)</em>}
            </span>
            {p.is_admin && (
              <span className="tag host-tag">
                <CrownIcon /> Host
              </span>
            )}
            {away && <span className="tag">away</span>}
            {canRemove && !p.me && <RemoveButton name={p.name} onRemove={() => onRemove(p.id)} />}
          </li>
        );
      })}
    </ul>
  );
}

function RemoveButton({ name, onRemove }: { name: string; onRemove: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return armed ? (
    <button className="remove armed" onClick={onRemove}>Remove {name}?</button>
  ) : (
    <button className="remove" aria-label={`Remove ${name}`} onClick={() => setArmed(true)}>
      <CloseIcon />
    </button>
  );
}

function Results({ state }: { state: RoomState }) {
  const rows = scoreboard(state);
  const total = state.room.rounds.reduce((n, r) => n + r.spots.length, 0);
  const pictures = state.room.rounds.length;
  const cleared = clearedRounds(state);
  return (
    <section className="results" aria-labelledby="results-title">
      <h1 id="results-title">{cleared === pictures ? 'Clean sweep!' : 'Game over'}</h1>
      <p className="summary-lead">
        Together you found {state.finds.length} of {total} differences. {leader(rows) ?? ''}
      </p>
      <ol className="podium">
        {rows.map((r) => (
          <li key={r.player?.id ?? 'gone'} style={{ ['--c' as string]: r.color }}>
            <span className="rank">{1 + rows.filter((o) => o.found > r.found).length}</span>
            <i className="dot" aria-hidden="true" />
            <span className="pname">
              {r.name}
              {r.player?.me && <em> (you)</em>}
            </span>
            <b>{r.found}</b>
          </li>
        ))}
      </ol>
    </section>
  );
}
