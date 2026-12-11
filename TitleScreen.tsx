import { useMemo, useState } from 'react';
import logoMark from '../assets/logo-mark.png';
import { filesFor, PHOTOS } from '../content/photos';
import { rectOf, renderPhoto, type Hunt } from '../engine';
import { PHOTOS_PER_GAME, type SpotCount } from '../game/playlist';
import { useInstall } from '../lib/install';
import { readPref, readSavedRoom, writePref } from '../lib/recent';
import { ONLINE, PREVIEW } from '../online/client';
import { messageOf, rooms } from '../online/rooms';
import { DownloadIcon, PlayIcon, UserIcon, UsersIcon } from './icons';
import { loopPath } from './marks';
import { CIRCLE_COLORS, ColorPicker, SpotPicker } from './pickers';

type Panel = 'solo' | 'team' | null;

interface TitleProps {
  onSolo: (count: SpotCount) => void;
  /** Go into a team room (after it was created or joined). */
  onRoom: (roomId: string) => void;
  /** A message to show once, e.g. why you were taken out of a room. */
  notice?: string;
  /** A room code from an invite link. */
  inviteCode?: string;
}

export function TitleScreen({ onSolo, onRoom, notice, inviteCode }: TitleProps) {
  const [open, setOpen] = useState<Panel>(inviteCode ? 'team' : null);
  const [count, setCount] = useState<SpotCount>(() => (Number(readPref('spots', '5')) as SpotCount) || 5);
  const install = useInstall();
  const toggle = (p: Panel) => setOpen((o) => (o === p ? null : p));
  const pickCount = (n: SpotCount) => {
    setCount(n);
    writePref('spots', String(n));
  };

  return (
    <main className="title screen-enter">
      <div className="title-brand">
        <img className="title-mark" src={logoMark} alt="" width={400} height={330} />
        <h1 className="title-word">K-Findy</h1>
        <p className="title-tag">Two pictures. A few sneaky changes. Find them all.</p>
      </div>

      <Teaser />

      {notice && <p className="notice" role="status">{notice}</p>}

      <div className="title-actions">
        <div className="mode">
          <button className="btn btn-primary btn-hero" aria-expanded={open === 'solo'} aria-controls="solo-panel" onClick={() => toggle('solo')}>
            <UserIcon /> Play solo
          </button>
          {open === 'solo' && (
            <div className="mode-panel" id="solo-panel">
              <SpotPicker value={count} onChange={pickCount} />
              <button className="btn btn-primary" onClick={() => onSolo(count)}>
                <PlayIcon /> Start: {PHOTOS_PER_GAME} pictures
              </button>
            </div>
          )}
        </div>
        <div className="mode">
          <button className="btn btn-secondary btn-hero team-toggle" aria-expanded={open === 'team'} aria-controls="team-panel" onClick={() => toggle('team')}>
            <UsersIcon /> Play with friends
            <span className="signature" aria-label="Krit's vibe code">Krit’s vibe code</span>
          </button>
          {open === 'team' && <TeamPanel count={count} onCount={pickCount} onRoom={onRoom} inviteCode={inviteCode} />}
        </div>
      </div>

      <footer className="title-foot">
        {install.canPrompt && (
          <button className="btn btn-quiet" onClick={install.install}>
            <DownloadIcon /> Install K-Findy
          </button>
        )}
        {install.showIosHint && <p className="install-hint">To install on iPhone, tap Share, then Add to Home Screen.</p>}
      </footer>
    </main>
  );
}

function TeamPanel({ count, onCount, onRoom, inviteCode }: { count: SpotCount; onCount: (n: SpotCount) => void; onRoom: (roomId: string) => void; inviteCode?: string }) {
  const [name, setName] = useState(() => readPref('name', ''));
  const [color, setColor] = useState(() => readPref('circle', CIRCLE_COLORS[0]));
  const [joining, setJoining] = useState(!!inviteCode);
  const [code, setCode] = useState(inviteCode ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = useMemo(readSavedRoom, []);

  const pickColor = (c: string) => {
    setColor(c);
    writePref('circle', c);
  };
  const go = async (enter: () => Promise<{ room_id: string }>) => {
    if (!name.trim()) return setError('Type your name first.');
    setBusy(true);
    setError(null);
    try {
      onRoom((await enter()).room_id);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  const create = () => go(() => rooms.create(name, color, count));
  const join = () => (code.length === 5 ? go(() => rooms.join(code, name, color)) : setError('Room codes have 5 digits.'));

  return (
    <div className="mode-panel" id="team-panel">
      {ONLINE && saved && !joining && (
        <button className="btn btn-secondary rejoin" disabled={busy} onClick={() => onRoom(saved.id)}>
          Back to room {saved.code}
        </button>
      )}
      <label className="field">
        <span>Your name</span>
        <input value={name} onChange={(e) => { setName(e.target.value.slice(0, 20)); writePref('name', e.target.value.slice(0, 20)); }} placeholder="e.g. Krit" autoComplete="nickname" maxLength={20} />
      </label>
      <ColorPicker value={color} onChange={pickColor} disabled={busy} />
      {joining ? (
        <label className="field">
          <span>Room code</span>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 5))} onKeyDown={(e) => e.key === 'Enter' && join()} inputMode="numeric" autoComplete="off" placeholder="5 digits" className="code-input" />
        </label>
      ) : (
        <SpotPicker id="team-spots" value={count} onChange={onCount} disabled={busy} />
      )}
      <div className="team-buttons">
        {joining ? (
          <>
            <button className="btn btn-primary" disabled={!ONLINE || busy} onClick={join}>{busy ? 'Joining…' : 'Join room'}</button>
            <button className="btn btn-secondary" disabled={busy} onClick={() => { setJoining(false); setError(null); }}>Back</button>
          </>
        ) : (
          <>
            <button className="btn btn-primary" disabled={!ONLINE || busy} onClick={create}>{busy ? 'Opening…' : 'New game'}</button>
            <button className="btn btn-secondary" disabled={busy} onClick={() => { setJoining(true); setError(null); }}>Join game</button>
          </>
        )}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!ONLINE && (
        <p className="team-note">
          {PREVIEW ? 'This preview can’t reach the internet, so rooms only open on your GitHub Pages site.' : 'Rooms open once the game is connected to its Supabase project.'}
        </p>
      )}
    </div>
  );
}

/** The title's one moment: a corner of a real photo where something changed colour. */
function Teaser() {
  const t = useMemo(() => {
    const photo = PHOTOS.find((p) => p.id === 'helpful-hotel-check-in') ?? PHOTOS[0];
    if (!photo) return null;
    const obj = photo.objects.find((o) => o.variants.some((v) => v.kind === 'recolor')) ?? photo.objects[0];
    const vi = Math.max(0, obj.variants.findIndex((v) => v.kind === 'recolor'));
    const box = rectOf(obj.variants[vi].box);
    const hunt: Hunt = { photoId: photo.id, width: photo.width, height: photo.height, seed: 0, spots: [{ id: 0, kind: 'recolor', box }], changes: [{ objectId: obj.id, variant: vi }] };
    const w = Math.min(photo.width, Math.max(box.w, box.h) * 3.4), h = w * 0.75;
    const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
    const view = { x: clamp(box.x + box.w / 2 - w / 2, photo.width - w), y: clamp(box.y + box.h / 2 - h / 2, photo.height - h), w, h };
    const files = filesFor(photo);
    return { left: renderPhoto(photo, files, null, 'left', view), right: renderPhoto(photo, files, hunt, 'right', view), box, view, unit: w / 190 };
  }, []);
  if (!t) return null;
  const mark = (
    <svg viewBox={`${t.view.x} ${t.view.y} ${t.view.w} ${t.view.h}`} className="teaser-mark" aria-hidden="true">
      <path d={loopPath(t.box, 2, t.unit)} pathLength={1} strokeWidth={3 * t.unit} />
    </svg>
  );
  return (
    <div className="teaser" aria-hidden="true">
      <div className="teaser-card a"><div className="teaser-art" dangerouslySetInnerHTML={{ __html: t.left }} />{mark}</div>
      <div className="teaser-card b"><div className="teaser-art" dangerouslySetInnerHTML={{ __html: t.right }} />{mark}</div>
    </div>
  );
}
