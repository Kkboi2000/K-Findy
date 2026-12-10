import { useMemo, useState } from 'react';
import logoMark from '../assets/logo-mark.png';
import { filesFor, PHOTOS } from '../content/photos';
import { rectOf, renderPhoto, type Hunt } from '../engine';
import { PHOTOS_PER_GAME, SPOT_COUNTS, type SpotCount } from '../game/playlist';
import { useInstall } from '../lib/install';
import { readPref, writePref } from '../lib/recent';
import { DownloadIcon, PlayIcon, UserIcon, UsersIcon } from './icons';
import { loopPath } from './marks';

/** Circle colours a player can pick in Team mode. */
export const CIRCLE_COLORS = ['#ff4d6d', '#ff9f1c', '#ffd23f', '#3ddc97', '#2ec4f1', '#4d7cff', '#9d6bff', '#ff6bd6'];

type Panel = 'solo' | 'team' | null;

export function TitleScreen({ onSolo }: { onSolo: (count: SpotCount) => void }) {
  const [open, setOpen] = useState<Panel>(null);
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
          {open === 'team' && <TeamPanel count={count} onCount={pickCount} />}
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

function SpotPicker({ value, onChange }: { value: SpotCount; onChange: (n: SpotCount) => void }) {
  return (
    <div className="picker">
      <span className="picker-label" id="spots-label">Differences per picture</span>
      <div className="spots" role="radiogroup" aria-labelledby="spots-label">
        {SPOT_COUNTS.map((n) => (
          <button key={n} role="radio" aria-checked={value === n} className={value === n ? 'on' : ''} onClick={() => onChange(n)}>
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function TeamPanel({ count, onCount }: { count: SpotCount; onCount: (n: SpotCount) => void }) {
  const [name, setName] = useState(() => readPref('name', ''));
  const [color, setColor] = useState(() => readPref('circle', CIRCLE_COLORS[0]));
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');
  const pickColor = (c: string) => {
    setColor(c);
    writePref('circle', c);
  };
  return (
    <div className="mode-panel" id="team-panel">
      <label className="field">
        <span>Your name</span>
        <input value={name} onChange={(e) => { setName(e.target.value.slice(0, 16)); writePref('name', e.target.value.slice(0, 16)); }} placeholder="e.g. Krit" autoComplete="nickname" />
      </label>
      <div className="picker">
        <span className="picker-label" id="color-label">Your circle colour</span>
        <div className="swatches" role="radiogroup" aria-labelledby="color-label">
          {CIRCLE_COLORS.map((c) => (
            <button key={c} role="radio" aria-checked={color === c} aria-label={`Colour ${c}`} className={color === c ? 'on' : ''} style={{ ['--swatch' as string]: c }} onClick={() => pickColor(c)} />
          ))}
        </div>
      </div>
      {joining ? (
        <label className="field">
          <span>Room code</span>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 5))} inputMode="numeric" placeholder="5 digits" className="code-input" />
        </label>
      ) : (
        <SpotPicker value={count} onChange={onCount} />
      )}
      <div className="team-buttons">
        <button className="btn btn-primary" disabled>New game</button>
        <button className="btn btn-secondary" onClick={() => setJoining((j) => !j)}>{joining ? 'Back' : 'Join game'}</button>
      </div>
      <p className="team-note">Rooms open once the game is connected to its Supabase project.</p>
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
