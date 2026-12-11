import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { filesFor, photoById } from '../../content/photos';
import { renderPhoto, type Hunt } from '../../engine';
import { judgeTap } from '../../game/hit';
import { MISS_LOCK_MS, type Miss } from '../../game/soloGame';
import { findsIn, huntFor, scoreboard } from '../../game/teamGame';
import { buzz } from '../../lib/feel';
import { preload } from '../../lib/preload';
import { messageOf, rooms } from '../../online/rooms';
import { Board, type Tool } from '../Board';
import { BulbIcon, FitIcon, MagnifierIcon, NextIcon, PencilIcon } from '../icons';
import { Celebration, Clock } from '../PlayScreen';
import { LeaveButton, LinkPill, Toast, useAction, type TeamProps } from './shared';

interface Ready {
  round: number;
  hunt: Hunt;
  title: string;
  left: string;
  right: string;
}

/**
 * A team picture: everyone hunts the same differences at once. Each tap is judged on the
 * device for instant feedback, then claimed on the server, which has the final word
 * (and settles who was first when two people tap the same spot).
 */
export function TeamPlay({ live, state, onLeave }: TeamProps) {
  const { room, players } = state;
  const round = room.round_index;
  const plan = room.rounds[round];
  const me = players.find((p) => p.me);
  const host = players.find((p) => p.is_admin);
  const isHost = !!me?.is_admin;
  const lastPicture = round + 1 >= room.rounds.length;

  const [ready, setReady] = useState<Ready | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('pencil');
  const [zoomed, setZoomed] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [pending, setPending] = useState<ReadonlyMap<number, string>>(() => new Map());
  const [misses, setMisses] = useState<Miss[]>([]);
  const [repeat, setRepeat] = useState<{ id: number; at: number } | null>(null);
  const [clock, setClock] = useState<{ from: number; to: number | null }>({ from: 0, to: null });
  const [celebrating, setCelebrating] = useState(false);
  const { busy, error, setError, act } = useAction(live.refresh);
  const lockedUntil = useRef(0);

  // Load this picture. The seed rebuilds the same differences the host's app chose.
  const seed = plan?.seed;
  useEffect(() => {
    let alive = true;
    setReady(null);
    setLoadError(null);
    setPending(new Map());
    setMisses([]);
    setRepeat(null);
    setCelebrating(false);
    const built = huntFor(plan);
    if (!built) {
      setLoadError('This picture doesn’t match your copy of K-Findy. Close the app fully, reopen it, and join again.');
      return;
    }
    const files = filesFor(built.photo);
    Promise.all([preload(files.photo), preload(files.edits)]).then(
      () => {
        if (!alive) return;
        setReady({ round, hunt: built.hunt, title: built.photo.title, left: renderPhoto(built.photo, files, built.hunt, 'left'), right: renderPhoto(built.photo, files, built.hunt, 'right') });
        setClock({ from: performance.now(), to: null });
      },
      () => alive && setLoadError('This picture could not load. Check your connection.'),
    );
    return () => {
      alive = false;
    };
    // The plan object is new on every refresh; round and seed identify the picture.
  }, [round, seed]);

  // Warm up the next picture while this one is played.
  const nextId = room.rounds[round + 1]?.photoId;
  useEffect(() => {
    const next = nextId ? photoById(nextId) : undefined;
    if (!next) return;
    const f = filesFor(next);
    preload(f.photo).catch(() => undefined);
    preload(f.edits).catch(() => undefined);
  }, [nextId]);

  const found = useMemo(() => findsIn(state.finds, round), [state.finds, round]);
  const total = plan?.spots.length ?? room.spot_count;
  const cleared = found.size >= total;
  const phase = cleared ? 'cleared' : room.revealed ? 'revealed' : 'playing';
  const shown = useMemo(() => [...new Set([...found.keys(), ...pending.keys()])], [found, pending]);
  const colorFor = useCallback((id: number) => found.get(id)?.color ?? pending.get(id), [found, pending]);

  useEffect(() => {
    if (phase !== 'playing') setClock((c) => (c.from && c.to === null ? { ...c, to: performance.now() } : c));
  }, [phase]);

  // Celebrate once when the team clears a picture.
  const celebrated = useRef(-1);
  useEffect(() => {
    if (!ready || !cleared || celebrated.current === round) return;
    celebrated.current = round;
    buzz([18, 60, 18, 60, 40]);
    setCelebrating(true);
    const t = window.setTimeout(() => setCelebrating(false), 2400);
    return () => clearTimeout(t);
  }, [ready, cleared, round]);

  const onTap = useCallback(
    (x: number, y: number, tolerance: number) => {
      if (!ready || ready.round !== round || phase !== 'playing' || !me) return;
      const now = performance.now();
      if (now < lockedUntil.current) return;
      const result = judgeTap(ready.hunt.spots, new Set(shown), x, y, tolerance);
      if (result.type === 'repeat') {
        setRepeat({ id: result.id, at: now });
        return;
      }
      if (result.type === 'miss') {
        lockedUntil.current = now + MISS_LOCK_MS;
        setMisses((m) => [...m, { key: now + Math.random(), x, y }]);
        buzz([30, 40, 30]);
        return;
      }
      const id = result.id;
      buzz(15);
      setPending((p) => new Map(p).set(id, me.color));
      const drop = () =>
        setPending((p) => {
          const n = new Map(p);
          n.delete(id);
          return n;
        });
      rooms.claim(room.id, round, x, y, tolerance).then(
        (res) => {
          if (res.result !== 'hit') drop();
          if (res.result === 'taken') setRepeat({ id, at: performance.now() });
          live.refresh();
        },
        (e) => {
          drop();
          setError(messageOf(e));
        },
      );
    },
    [ready, round, phase, me, shown, room.id, live, setError],
  );

  const onMissShown = useCallback((key: number) => setMisses((m) => m.filter((x) => x.key !== key)), []);

  // Dev-only hook so automated tests can tap real answers. Removed from production builds.
  useEffect(() => {
    if (import.meta.env.DEV && ready) (window as unknown as { __kfindy: unknown }).__kfindy = { hunt: ready.hunt, round, room: room.id };
  }, [ready, round, room.id]);

  const roundTop = scoreboard(state, round)[0];
  const teamTotals = useMemo(() => new Map(scoreboard(state).map((s) => [s.player?.id, s.found])), [state]);

  return (
    <main className="play team-play screen-enter">
      <header className="play-bar">
        <LeaveButton onLeave={onLeave} />
        <div className="play-title">
          <strong>{total} spots</strong>
          <span>
            Picture {round + 1} of {room.rounds.length} · Room {room.code}
          </span>
        </div>
        <ol className="spot-dots" aria-label={`${found.size} of ${total} differences found`}>
          {Array.from({ length: total }, (_, i) => {
            const c = found.get(i)?.color;
            return <li key={i} className={c ? 'on' : undefined} style={c ? { ['--dot' as string]: c } : undefined} />;
          })}
        </ol>
        <Clock from={clock.from} to={clock.to} running={phase === 'playing' && !!ready} />
      </header>

      <ul className="scoreline" aria-label="Players">
        {players.map((p) => (
          <li key={p.id} className={live.link === 'live' && !p.me && !live.online.has(p.id) ? 'away' : undefined} style={{ ['--c' as string]: p.color }}>
            <i className="dot" aria-hidden="true" />
            <span>{p.me ? 'You' : p.name}</span>
            <b>{teamTotals.get(p.id) ?? 0}</b>
          </li>
        ))}
      </ul>

      <section key={`${round}-${seed}`} className="board-area stage-in">
        {loadError && (
          <div className="board-message">
            <p>{loadError}</p>
          </div>
        )}
        {!loadError && !ready && (
          <div className="board-message">
            <span className="spinner" aria-label="Loading picture" />
          </div>
        )}
        {ready && (
          <Board
            left={ready.left}
            right={ready.right}
            hunt={ready.hunt}
            found={shown}
            revealed={phase === 'revealed'}
            misses={misses}
            repeat={repeat}
            tool={tool}
            markColor={me?.color ?? '#ffd23f'}
            colorFor={colorFor}
            onTap={onTap}
            onMissShown={onMissShown}
            onZoomChange={setZoomed}
            resetSignal={resetSignal}
          />
        )}
        {celebrating && <Celebration title="Team found them all!" detail={roundTop && roundTop.found ? `${roundTop.player?.me ? 'You' : roundTop.name} found ${roundTop.found}` : 'Every difference found'} />}
      </section>

      <footer className="tool-bar">
        <div className="tool-switch" role="radiogroup" aria-label="Tool">
          <button role="radio" aria-label="Zoom" aria-checked={tool === 'zoom'} className={tool === 'zoom' ? 'on' : ''} onClick={() => setTool('zoom')}>
            <MagnifierIcon /> <span>Zoom</span>
          </button>
          <button role="radio" aria-label="Pencil" aria-checked={tool === 'pencil'} className={tool === 'pencil' ? 'on' : ''} onClick={() => setTool('pencil')}>
            <PencilIcon /> <span>Pencil</span>
          </button>
        </div>
        {zoomed && (
          <button className="icon-btn" onClick={() => setResetSignal((n) => n + 1)} aria-label="Zoom out to fit">
            <FitIcon />
          </button>
        )}
        <div className="tool-spacer" />
        {isHost ? (
          phase === 'playing' ? (
            <button className="btn btn-quiet" aria-label="Show answers" disabled={busy || !ready} onClick={() => act(() => rooms.reveal(room.id))}>
              <BulbIcon /> <span>Show answers</span>
            </button>
          ) : (
            <button className="btn btn-primary" disabled={busy} onClick={() => act(() => rooms.next(room.id))}>
              {lastPicture ? 'See results' : 'Next picture'} <NextIcon />
            </button>
          )
        ) : (
          phase !== 'playing' && <span className="wait-note">{host ? `${host.name} moves on when ready` : 'Waiting for the host'}</span>
        )}
      </footer>
      <p className="credit">{ready?.title ?? ''}</p>
      <LinkPill link={live.link} />
      <Toast message={error} onDone={() => setError(null)} />
    </main>
  );
}
