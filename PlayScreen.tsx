import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { filesFor } from '../content/photos';
import { planHunt, randomSeed, renderPhoto, type Hunt } from '../engine';
import type { Playlist } from '../game/playlist';
import { initialRound, roundReducer } from '../game/soloGame';
import { buzz } from '../lib/feel';
import { Board, type Tool } from './Board';
import { BackIcon, BulbIcon, FitIcon, MagnifierIcon, NextIcon, PencilIcon } from './icons';

interface Prepared {
  left: string;
  right: string;
  hunt: Hunt;
}

interface Tally {
  cleared: number;
  revealed: number;
  misses: number;
  ms: number;
}

const SOLO_COLOR = '#ffd23f';
const CELEBRATE_MS = 1700;
const FADE_MS = 650;

const preload = (src: string) =>
  new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = reject;
    img.src = src;
  });

/** Load the photo and its edits sheet, then pick a fresh set of differences. */
async function prepare(playlist: Playlist, index: number): Promise<Prepared> {
  const photo = playlist.photos[index];
  const files = filesFor(photo);
  await Promise.all([preload(files.photo), preload(files.edits)]);
  const hunt = planHunt(photo, { count: playlist.count, seed: randomSeed() });
  return { hunt, left: renderPhoto(photo, files, hunt, 'left'), right: renderPhoto(photo, files, hunt, 'right') };
}

export function PlayScreen({ playlist, onExit, onReplay }: { playlist: Playlist; onExit: () => void; onReplay: () => void }) {
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState<Prepared | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, dispatch] = useReducer(roundReducer, initialRound);
  const [tool, setTool] = useState<Tool>('pencil');
  const [zoomed, setZoomed] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [stage, setStage] = useState<'in' | 'celebrate' | 'out'>('in');
  const [tally, setTally] = useState<Tally>({ cleared: 0, revealed: 0, misses: 0, ms: 0 });
  const [finished, setFinished] = useState(false);
  const next = useRef<Promise<Prepared> | null>(null);
  const photo = playlist.photos[index];
  const total = playlist.photos.length;

  useEffect(() => {
    let alive = true;
    dispatch({ type: 'load' });
    setReady(null);
    setError(null);
    const work = next.current ?? prepare(playlist, index);
    next.current = null;
    work.then(
      (p) => {
        if (!alive) return;
        setReady(p);
        setStage('in');
        dispatch({ type: 'start', hunt: p.hunt, now: performance.now() });
        if (index + 1 < total) next.current = prepare(playlist, index + 1);
      },
      () => alive && setError('This picture could not load. Check your connection, or skip it.'),
    );
    return () => {
      alive = false;
    };
  }, [playlist, index, total]);

  const advance = useCallback(() => {
    setStage('out');
    window.setTimeout(() => {
      if (index + 1 < total) setIndex((i) => i + 1);
      else setFinished(true);
    }, FADE_MS);
  }, [index, total]);

  // Round over: tally it, celebrate a clear, then move on.
  useEffect(() => {
    if (state.phase !== 'cleared' && state.phase !== 'revealed') return;
    const ms = (state.endedAt ?? 0) - state.startedAt;
    setTally((t) => ({
      cleared: t.cleared + (state.phase === 'cleared' ? 1 : 0),
      revealed: t.revealed + (state.phase === 'revealed' ? 1 : 0),
      misses: t.misses + state.missCount,
      ms: t.ms + ms,
    }));
    if (state.phase === 'cleared') {
      buzz([18, 60, 18, 60, 40]);
      setStage('celebrate');
      const t = window.setTimeout(advance, CELEBRATE_MS);
      return () => clearTimeout(t);
    }
  }, [state.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const onTap = useCallback((x: number, y: number, tolerance: number) => {
    dispatch({ type: 'tap', x, y, tolerance, now: performance.now() });
  }, []);

  // Haptics follow the outcome of each tap.
  const foundCount = state.found.length;
  useEffect(() => { if (foundCount) buzz(15); }, [foundCount]);
  useEffect(() => { if (state.missCount) buzz([30, 40, 30]); }, [state.missCount]);

  // Dev-only hook so automated tests can tap real answers. Removed from production builds.
  useEffect(() => {
    if (import.meta.env.DEV && ready) (window as unknown as { __kfindy: unknown }).__kfindy = { hunt: ready.hunt };
  }, [ready]);

  const onMissShown = useCallback((key: number) => dispatch({ type: 'forgetMiss', key }), []);

  if (finished) return <Summary tally={tally} onExit={onExit} onReplay={onReplay} />;

  const spots = ready?.hunt.spots.length ?? playlist.count;
  return (
    <main className="play screen-enter">
      <header className="play-bar">
        <button className="icon-btn" onClick={onExit} aria-label="Leave game">
          <BackIcon />
        </button>
        <div className="play-title">
          <strong>{playlist.count} spots</strong>
          <span>
            Picture {index + 1} of {total}
          </span>
        </div>
        <ol className="spot-dots" aria-label={`${foundCount} of ${spots} differences found`}>
          {Array.from({ length: spots }, (_, i) => (
            <li key={i} className={i < foundCount ? 'on' : undefined} />
          ))}
        </ol>
        <Clock from={state.startedAt} to={state.endedAt} running={state.phase === 'playing'} />
      </header>

      <section className={`board-area stage-${stage}`}>
        {error && (
          <div className="board-message">
            <p>{error}</p>
            <button className="btn btn-secondary" onClick={advance}>Skip picture</button>
          </div>
        )}
        {!error && !ready && <div className="board-message"><span className="spinner" aria-label="Loading picture" /></div>}
        {ready && state.hunt && (
          <Board
            left={ready.left}
            right={ready.right}
            hunt={ready.hunt}
            found={state.found}
            revealed={state.phase === 'revealed'}
            misses={state.misses}
            repeat={state.lastRepeat}
            tool={tool}
            markColor={SOLO_COLOR}
            onTap={onTap}
            onMissShown={onMissShown}
            onZoomChange={setZoomed}
            resetSignal={resetSignal}
          />
        )}
        {stage === 'celebrate' && <Celebration ms={(state.endedAt ?? 0) - state.startedAt} misses={state.missCount} />}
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
        {state.phase === 'revealed' ? (
          <button className="btn btn-primary" onClick={advance}>
            {index + 1 < total ? 'Next picture' : 'See results'} <NextIcon />
          </button>
        ) : (
          <button className="btn btn-quiet" aria-label="Show answers" onClick={() => dispatch({ type: 'reveal', now: performance.now() })} disabled={state.phase !== 'playing'}>
            <BulbIcon /> <span>Show answers</span>
          </button>
        )}
      </footer>
      <p className="credit">{photo.title}</p>
    </main>
  );
}

function Clock({ from, to, running }: { from: number; to: number | null; running: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  const ms = from ? (to ?? performance.now()) - from : 0;
  return <time className="clock">{formatTime(ms)}</time>;
}

export function formatTime(ms: number) {
  const sec = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

const CHEERS = ['Eagle eyes!', 'All found!', 'Nothing gets past you.', 'Spotless!', 'Sharp eyes!'];
const CONFETTI = ['#ffd23f', '#ff6b6b', '#5fe3b5', '#d6e5f8', '#9d8cff'];

function Celebration({ ms, misses }: { ms: number; misses: number }) {
  const [cheer] = useState(() => CHEERS[Math.floor(Math.random() * CHEERS.length)]);
  const [bits] = useState(() =>
    Array.from({ length: 36 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.25,
      drift: (Math.random() - 0.5) * 160,
      spin: (Math.random() - 0.5) * 900,
      color: CONFETTI[i % CONFETTI.length],
      w: 6 + Math.random() * 8,
    })),
  );
  return (
    <div className="celebrate" role="status">
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.left}%`, background: b.color, width: b.w, animationDelay: `${b.delay}s`, ['--drift' as string]: `${b.drift}px`, ['--spin' as string]: `${b.spin}deg` }} />
      ))}
      <div className="celebrate-card">
        <strong>{cheer}</strong>
        <span>
          {formatTime(ms)}, {misses === 0 ? 'no misses' : misses === 1 ? '1 miss' : `${misses} misses`}
        </span>
      </div>
    </div>
  );
}

function Summary({ tally, onExit, onReplay }: { tally: Tally; onExit: () => void; onReplay: () => void }) {
  const played = tally.cleared + tally.revealed;
  return (
    <main className="summary screen-enter">
      <h1>{tally.revealed === 0 ? 'Clean sweep!' : 'Game complete'}</h1>
      <p className="summary-lead">
        You found every difference in {tally.cleared} of {played} {played === 1 ? 'picture' : 'pictures'}.
      </p>
      <dl className="summary-stats">
        <div><dt>Time</dt><dd>{formatTime(tally.ms)}</dd></div>
        <div><dt>Misses</dt><dd>{tally.misses}</dd></div>
        <div><dt>Answers shown</dt><dd>{tally.revealed}</dd></div>
      </dl>
      <div className="summary-actions">
        <button className="btn btn-primary" onClick={onReplay}>Play 4 new pictures</button>
        <button className="btn btn-secondary" onClick={onExit}>Back to start</button>
      </div>
    </main>
  );
}
