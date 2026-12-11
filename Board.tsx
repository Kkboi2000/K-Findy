import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Hunt } from '../engine';
import type { Miss } from '../game/soloGame';
import { FoundLoop, MissMark, RevealRing } from './marks';

export type Tool = 'pencil' | 'zoom';

interface View {
  s: number;
  tx: number;
  ty: number;
}

interface Props {
  /** The two pictures as SVG markup. Vector art stays sharp at any zoom. */
  left: string;
  right: string;
  hunt: Hunt;
  found: number[];
  revealed: boolean;
  misses: Miss[];
  repeat: { id: number; at: number } | null;
  tool: Tool;
  markColor: string;
  /** Team mode: each found difference is circled in its finder's colour. */
  colorFor?: (id: number) => string | undefined;
  onTap: (x: number, y: number, tolerance: number) => void;
  onMissShown: (key: number) => void;
  onZoomChange?: (zoomed: boolean) => void;
  resetSignal?: number;
}

const MAX_ZOOM = 5;
const GAP = 12;
/** A tap within this many screen pixels of a difference still counts. */
const TAP_SLACK_PX = 18;

/** Pick side-by-side or stacked, whichever shows the pictures bigger. */
function fitPair(W: number, H: number, aspect: number) {
  const rowW = Math.max(0, Math.min((W - GAP) / 2, H * aspect));
  const colW = Math.max(0, Math.min(W, ((H - GAP) / 2) * aspect));
  return rowW >= colW ? { w: rowW, h: rowW / aspect, row: true } : { w: colW, h: colW / aspect, row: false };
}

export function Board(props: Props) {
  const { left, right, hunt, tool, onTap } = props;
  const areaRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ W: 0, H: 0 });
  const [view, setViewState] = useState<View>({ s: 1, tx: 0, ty: 0 });
  const [smooth, setSmooth] = useState(false);
  const viewRef = useRef(view);

  const fit = fitPair(area.W, area.H, hunt.width / hunt.height);
  const fitRef = useRef(fit);
  fitRef.current = fit;

  const setView = useCallback((v: View, animate = false) => {
    const { w, h } = fitRef.current;
    const s = Math.min(MAX_ZOOM, Math.max(1, v.s));
    const clamped = { s, tx: Math.min(0, Math.max(w - w * s, v.tx)), ty: Math.min(0, Math.max(h - h * s, v.ty)) };
    viewRef.current = clamped;
    setSmooth(animate);
    setViewState(clamped);
  }, []);

  useLayoutEffect(() => {
    const el = areaRef.current!;
    const ro = new ResizeObserver(([e]) => setArea({ W: e.contentRect.width, H: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => setView({ s: 1, tx: 0, ty: 0 }, true), [hunt, props.resetSignal, area.W, area.H, setView]);

  const { onZoomChange } = props;
  useEffect(() => onZoomChange?.(view.s > 1.01), [view.s, onZoomChange]);

  const zoomAt = useCallback((clientX: number, clientY: number, rect: DOMRect, factor: number, animate: boolean) => {
    const v = viewRef.current;
    const s = Math.min(MAX_ZOOM, Math.max(1, v.s * factor));
    const lx = (clientX - rect.left - v.tx) / v.s, ly = (clientY - rect.top - v.ty) / v.s;
    setView({ s, tx: clientX - rect.left - lx * s, ty: clientY - rect.top - ly * s }, animate);
  }, [setView]);

  /* ---------- gestures: tap, drag-to-pan, pinch, wheel ---------- */
  const g = useRef({
    pointers: new Map<number, { x: number; y: number }>(),
    rect: null as DOMRect | null,
    origin: null as null | { x: number; y: number; view: View },
    pinch: null as null | { dist: number; lx: number; ly: number; s: number },
    moved: false,
    t0: 0,
  });

  const handleTap = (clientX: number, clientY: number, rect: DOMRect) => {
    const v = viewRef.current;
    if (tool === 'zoom') {
      if (v.s >= MAX_ZOOM - 0.01) setView({ s: 1, tx: 0, ty: 0 }, true);
      else zoomAt(clientX, clientY, rect, 2, true);
      return;
    }
    const lx = (clientX - rect.left - v.tx) / v.s, ly = (clientY - rect.top - v.ty) / v.s;
    const toImage = hunt.width / rect.width;
    const scaleToImage = hunt.width / (fitRef.current.w * v.s);
    onTap(lx * toImage, ly * toImage, TAP_SLACK_PX * scaleToImage);
  };

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    const s = g.current;
    e.currentTarget.setPointerCapture(e.pointerId);
    s.rect = e.currentTarget.getBoundingClientRect();
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (s.pointers.size === 1) {
      s.moved = false;
      s.t0 = performance.now();
      s.origin = { x: e.clientX, y: e.clientY, view: viewRef.current };
    } else if (s.pointers.size === 2) {
      const [a, b] = [...s.pointers.values()];
      const v = viewRef.current;
      const mx = (a.x + b.x) / 2 - s.rect.left, my = (a.y + b.y) / 2 - s.rect.top;
      s.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, lx: (mx - v.tx) / v.s, ly: (my - v.ty) / v.s, s: v.s };
      s.moved = true;
    }
  };

  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const s = g.current;
    if (!s.pointers.has(e.pointerId) || !s.rect) return;
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (s.pointers.size >= 2 && s.pinch) {
      const [a, b] = [...s.pointers.values()];
      const scale = Math.min(MAX_ZOOM, Math.max(1, (s.pinch.s * Math.hypot(a.x - b.x, a.y - b.y)) / s.pinch.dist));
      const mx = (a.x + b.x) / 2 - s.rect.left, my = (a.y + b.y) / 2 - s.rect.top;
      setView({ s: scale, tx: mx - s.pinch.lx * scale, ty: my - s.pinch.ly * scale });
    } else if (s.pointers.size === 1 && s.origin) {
      const dx = e.clientX - s.origin.x, dy = e.clientY - s.origin.y;
      if (!s.moved && Math.hypot(dx, dy) > 7) s.moved = true;
      if (s.moved && s.origin.view.s > 1) setView({ ...s.origin.view, tx: s.origin.view.tx + dx, ty: s.origin.view.ty + dy });
    }
  };

  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    const s = g.current;
    const single = s.pointers.size === 1;
    s.pointers.delete(e.pointerId);
    if (s.pointers.size < 2) s.pinch = null;
    if (single && !s.moved && performance.now() - s.t0 < 600 && s.rect && e.type === 'pointerup') handleTap(e.clientX, e.clientY, s.rect);
    if (s.pointers.size === 1) {
      const [p] = [...s.pointers.values()];
      s.origin = { x: p.x, y: p.y, view: viewRef.current };
    }
  };

  const panelRefs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const el = e.currentTarget as HTMLDivElement;
      zoomAt(e.clientX, e.clientY, el.getBoundingClientRect(), Math.exp(-e.deltaY * 0.0018), false);
    };
    const els = panelRefs.current.filter(Boolean) as HTMLDivElement[];
    els.forEach((el) => el.addEventListener('wheel', onWheel, { passive: false }));
    return () => els.forEach((el) => el.removeEventListener('wheel', onWheel));
  }, [zoomAt, fit.w]);

  /* ---------- marks ---------- */
  const unit = hunt.width / (Math.max(1, fit.w) * view.s);
  const foundSet = new Set(props.found);
  const marks = (
    <svg viewBox={`0 0 ${hunt.width} ${hunt.height}`} preserveAspectRatio="none" className="panel-marks">
      {hunt.spots.filter((sp) => foundSet.has(sp.id)).map((sp) => (
        <FoundLoop key={sp.id} id={sp.id} box={sp.box} unit={unit} color={props.colorFor?.(sp.id) ?? props.markColor} nudge={props.repeat?.id === sp.id ? props.repeat.at : undefined} />
      ))}
      {props.revealed && hunt.spots.filter((sp) => !foundSet.has(sp.id)).map((sp) => <RevealRing key={sp.id} box={sp.box} unit={unit} />)}
      {props.misses.map((m) => <MissMark key={m.key} x={m.x} y={m.y} unit={unit} />)}
    </svg>
  );

  const layer = { width: fit.w, height: fit.h, transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.s})` };

  return (
    <div className="board" ref={areaRef}>
      {fit.w > 0 && (
        <div className="board-pair" style={{ flexDirection: fit.row ? 'row' : 'column', gap: GAP }}>
          {[left, right].map((svg, i) => (
            <div
              key={i}
              ref={(el) => (panelRefs.current[i] = el)}
              className={`panel tool-${tool}`}
              style={{ width: fit.w, height: fit.h }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              role="img"
              aria-label={i === 0 ? 'Original picture' : 'Changed picture'}
            >
              <div className={`panel-layer${smooth ? ' smooth' : ''}`} style={layer}>
                <div className="panel-art" dangerouslySetInnerHTML={{ __html: svg }} />
                {marks}
              </div>
            </div>
          ))}
        </div>
      )}
      {/* misses fade on their own; tell the game when they are gone */}
      <MissJanitor misses={props.misses} onMissShown={props.onMissShown} />
    </div>
  );
}

function MissJanitor({ misses, onMissShown }: { misses: Miss[]; onMissShown: (key: number) => void }) {
  const scheduled = useRef(new Map<number, number>());
  useEffect(() => {
    for (const m of misses) {
      if (!scheduled.current.has(m.key)) {
        scheduled.current.set(m.key, window.setTimeout(() => {
          scheduled.current.delete(m.key);
          onMissShown(m.key);
        }, 750));
      }
    }
  }, [misses, onMissShown]);
  useEffect(() => () => scheduled.current.forEach(clearTimeout), []);
  return null;
}
