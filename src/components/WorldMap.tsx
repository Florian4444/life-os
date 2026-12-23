import { Earth, Globe2, ZoomIn, ZoomOut } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useIsMobile } from '../lib/hooks';
import { COUNTRIES, COUNTRY, type ContinentId } from '../lib/countries';
import { MAP, MAP_COLS as COLS, MAP_ROWS as ROWS } from '../lib/world-map';
import { Select } from './controls';
import { Seg } from './ui';

// Carte du monde en pixels. Les coordonnées sont celles des pixels de la carte (MAP_COLS de large).

interface Shape { land: string; border: string; size: number; box: [number, number, number, number] }

const GRID: (string | null)[] = [];
for (const line of MAP.trim().split('\n')) {
  const row: (string | null)[] = [];
  for (const [, code, n] of line.matchAll(/([A-Z]{2}|-)(\d+)/g)) for (let i = 0; i < +n; i++) row.push(code === '-' ? null : code);
  while (row.length < COLS) row.push(null);
  GRID.push(...row);
}
export const at = (x: number, y: number) => (x < 0 || y < 0 || x >= COLS || y >= ROWS ? null : GRID[y * COLS + x]);

export const SHAPES = new Map<string, Shape>();
for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
  const code = at(x, y);
  if (!code) continue;
  let s = SHAPES.get(code);
  if (!s) SHAPES.set(code, s = { land: '', border: '', size: 0, box: [x, y, x + 1, y + 1] });
  if (at(x - 1, y) !== code) {
    let n = 1;
    while (at(x + n, y) === code) n++;
    s.land += `M${x} ${y}h${n}v1h${-n}z`;
  }
  // Frontière : seulement entre deux pays, la côte garde ses pixels entiers.
  if (at(x + 1, y) && at(x + 1, y) !== code) s.border += `M${x + 1} ${y}v1`;
  if (at(x, y + 1) && at(x, y + 1) !== code) s.border += `M${x} ${y + 1}h1`;
  s.size++;
  s.box = [Math.min(s.box[0], x), Math.min(s.box[1], y), Math.max(s.box[2], x + 1), Math.max(s.box[3], y + 1)];
}
const BORDERS = [...SHAPES.values()].map((s) => s.border).join('');
/** Pays d'un ou deux pixels : grossis à l'écran pour rester visibles et cliquables. */
export const TINY = COUNTRIES.filter((c) => (SHAPES.get(c.code)?.size ?? 0) <= 2);
export const center = (code: string): [number, number] => { const [a, b, c, d] = SHAPES.get(code)!.box; return [(a + c) / 2, (b + d) / 2]; };

export type Region = 'world' | ContinentId;
export const REGIONS: { id: Region; label: string; frame: string[] }[] = [
  { id: 'world', label: 'Monde', frame: [] },
  { id: 'europe', label: 'Europe', frame: ['IS', 'PT', 'GR', 'FI', 'UA', 'CY'] },
  { id: 'africa', label: 'Afrique', frame: ['TN', 'SN', 'ZA', 'SO', 'MU'] },
  { id: 'asia', label: 'Asie', frame: ['TR', 'JP', 'ID', 'KZ'] },
  { id: 'north', label: 'Amérique du Nord', frame: ['CA', 'MX', 'PA', 'BB'] },
  { id: 'south', label: 'Amérique du Sud', frame: ['CO', 'CL', 'BR'] },
  { id: 'oceania', label: 'Océanie', frame: ['AU', 'NZ', 'PG', 'VU'] },
];

interface View { x: number; y: number; zoom: number }
const WORLD: View = { x: COLS / 2, y: ROWS / 2, zoom: 1 };
const MAX_ZOOM = 16;

const Lands = memo(function Lands({ visited }: { visited: ReadonlySet<string> }) {
  return <>{[...SHAPES].map(([code, s]) => <path key={code} d={s.land} className={visited.has(code) ? 'land on' : 'land'} />)}<path d={BORDERS} className="borders" /></>;
});

/** À la souris, un clic coche le pays. Au doigt, un appui le désigne et un bouton confirme : les pays sont petits. */
export function WorldMap({ visited, onToggle, onGlobe }: { visited: ReadonlySet<string>; onToggle: (code: string) => void; onGlobe: () => void }) {
  const mobile = useIsMobile();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [region, setRegion] = useState<Region>('world');
  const [view, setView] = useState<View>(WORLD);
  const [tip, setTip] = useState<{ code: string; x: number; y: number } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const frame = useRef(0);
  const live = useRef(view);
  live.current = view;

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(frame.current); };
  }, []);

  const fit = Math.min(size.w / COLS, size.h / ROWS) || 1; // taille d'un pixel de la carte, en pixels d'écran, sans zoom
  const clamp = useCallback((v: View): View => {
    const zoom = Math.max(1, Math.min(MAX_ZOOM, v.zoom));
    const [w, h] = [size.w / fit / zoom / 2, size.h / fit / zoom / 2];
    const inside = (c: number, half: number, max: number) => (half * 2 >= max ? max / 2 : Math.max(half, Math.min(max - half, c)));
    return { zoom, x: inside(v.x, w, COLS), y: inside(v.y, h, ROWS) };
  }, [size, fit]);

  const glide = (to: View) => {
    cancelAnimationFrame(frame.current);
    const [a, b] = [live.current, clamp(to)];
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setView(b); return; }
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / 420));
      const e = 1 - (1 - p) ** 3;
      const mix = (m: number, n: number) => m + (n - m) * e;
      setView(p === 1 ? b : { x: mix(a.x, b.x), y: mix(a.y, b.y), zoom: mix(a.zoom, b.zoom) });
      if (p < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };
  const show = (r: Region) => {
    setRegion(r);
    setTip(null);
    const b = REGIONS.find((x) => x.id === r)!.frame.map((c) => SHAPES.get(c)!.box);
    if (!b.length) { glide(WORLD); return; }
    const [x1, y1, x2, y2] = [Math.min(...b.map((q) => q[0])), Math.min(...b.map((q) => q[1])), Math.max(...b.map((q) => q[2])), Math.max(...b.map((q) => q[3]))];
    glide({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, zoom: Math.min(size.w / fit / (x2 - x1 + 6), size.h / fit / (y2 - y1 + 6)) });
  };
  const v = clamp(view);
  const px = fit * v.zoom; // taille d'un pixel de la carte à l'écran
  const [left, topY] = [v.x - size.w / px / 2, v.y - size.h / px / 2];
  const local = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  /** Pays sous le pointeur ; sinon le petit pays le plus proche, avec une tolérance plus large au doigt. */
  const find = (p: { x: number; y: number }, touch: boolean): string | null => {
    const [x, y] = [left + p.x / px, topY + p.y / px];
    const reach = (touch ? 14 : 6) / px;
    let near: { code: string; d: number } | null = null;
    for (const c of TINY) {
      const [cx, cy] = center(c.code);
      const d = Math.hypot(cx - x, cy - y);
      if (d < reach && (!near || d < near.d)) near = { code: c.code, d };
    }
    const under = at(Math.floor(x), Math.floor(y));
    // Au milieu d'un grand pays, un petit voisin ne prend le clic que s'il est vraiment sous le pointeur.
    if (near && (!under || near.code === under || near.d * px < 6)) return near.code;
    if (under || !touch) return under;
    for (let r = 1; r <= Math.ceil(reach); r++) for (let i = -r; i <= r; i++) for (const [dx, dy] of [[i, -r], [i, r], [-r, i], [r, i]]) {
      const c = at(Math.floor(x) + dx, Math.floor(y) + dy);
      if (c) return c;
    }
    return null;
  };

  const zoomAt = (factor: number, p: { x: number; y: number }, from: View = live.current) => {
    const z = Math.max(1, Math.min(MAX_ZOOM, from.zoom * factor));
    const c = clamp(from);
    // Le point sous le curseur (ou entre les doigts) reste à sa place.
    const k = 1 / (fit * c.zoom) - 1 / (fit * z);
    return clamp({ zoom: z, x: c.x + (p.x - size.w / 2) * k, y: c.y + (p.y - size.h / 2) * k });
  };

  // Pincement du pavé tactile ou Ctrl + molette ; la molette seule continue de faire défiler la page.
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  wheel.current = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    cancelAnimationFrame(frame.current);
    setView(zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.01), local(e)));
  };
  useEffect(() => {
    const el = box.current!;
    const on = (e: WheelEvent) => wheel.current(e);
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);

  /* Glisser pour se déplacer, pincer pour zoomer. */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ view: View; x: number; y: number; gap: number; moved: boolean } | null>(null);
  const begin = () => {
    const f = [...fingers.current.values()];
    if (!f.length) { start.current = null; return; }
    const m = f.length > 1 ? { x: (f[0].x + f[1].x) / 2, y: (f[0].y + f[1].y) / 2 } : f[0];
    start.current = { view: clamp(live.current), ...m, gap: f.length > 1 ? Math.hypot(f[0].x - f[1].x, f[0].y - f[1].y) : 0, moved: f.length > 1 || !!start.current?.moved };
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(frame.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!fingers.current.size) start.current = null;
    fingers.current.set(e.pointerId, local(e));
    begin();
  };
  const move = (e: PointerEvent) => {
    const p = local(e);
    const s = start.current;
    if (!fingers.current.has(e.pointerId) || !s) {
      if (e.pointerType !== 'mouse') return;
      const code = find(p, false);
      setTip(code ? { code, ...p } : null);
      return;
    }
    fingers.current.set(e.pointerId, p);
    const f = [...fingers.current.values()];
    const m = f.length > 1 ? { x: (f[0].x + f[1].x) / 2, y: (f[0].y + f[1].y) / 2 } : f[0];
    if (!s.moved && Math.hypot(m.x - s.x, m.y - s.y) < 6) return;
    if (!s.moved) { s.moved = true; setTip(null); setDragging(true); }
    const base = f.length > 1 && s.gap > 10 ? zoomAt(Math.hypot(f[0].x - f[1].x, f[0].y - f[1].y) / s.gap, s, s.view) : s.view;
    const k = fit * base.zoom;
    setView(clamp({ zoom: base.zoom, x: base.x - (m.x - s.x) / k, y: base.y - (m.y - s.y) / k }));
  };
  const up = (e: PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return;
    const s = start.current;
    if (fingers.current.size) { begin(); return; }
    setDragging(false);
    start.current = null;
    if (e.type !== 'pointerup' || !s || s.moved) return;
    const touch = e.pointerType !== 'mouse';
    const code = find(local(e), touch);
    if (touch) setPicked(code);
    else if (code) onToggle(code);
  };

  const mark = tip?.code ?? picked;
  const small = useMemo(() => new Set(TINY.map((c) => c.code)), []);
  const dot = (code: string, min: number) => { const [cx, cy] = center(code); const s = Math.max(1, min / px); return `M${cx - s / 2} ${cy - s / 2}h${s}v${s}h${-s}z`; };
  const options = REGIONS.map((r) => ({ id: r.id, label: r.label }));

  const zoomButtons = (
    <div className="map-zoom" role="group" aria-label="Zoom">
      <button type="button" className="btn icon" onClick={() => glide(zoomAt(1.8, { x: size.w / 2, y: size.h / 2 }))} disabled={v.zoom >= MAX_ZOOM - 0.01} aria-label="Zoomer" title="Zoomer"><ZoomIn size={17} /></button>
      <button type="button" className="btn icon" onClick={() => glide(zoomAt(1 / 1.8, { x: size.w / 2, y: size.h / 2 }))} disabled={v.zoom <= 1.01} aria-label="Dézoomer" title="Dézoomer"><ZoomOut size={17} /></button>
      <button type="button" className="btn icon" onClick={() => show('world')} disabled={v.zoom <= 1.01} aria-label="Voir le monde entier" title="Voir le monde entier"><Earth size={17} /></button>
      <button type="button" className="btn icon" onClick={onGlobe} aria-label="Voir le globe" title="Voir le globe"><Globe2 size={17} /></button>
    </div>
  );
  return (
    <section className="card world" aria-label="Carte du monde">
      <div className="world-head">
        {mobile ? <Select label="Zone affichée" value={region} options={options} onChange={show} /> : <Seg label="Zone affichée" value={region} options={options} onChange={show} />}
        {!mobile && zoomButtons}
      </div>
      <div className={`world-map ${v.zoom > 1.01 ? 'zoomed' : ''} ${dragging ? 'dragging' : ''} ${mark ? 'aim' : ''}`} ref={box}>
        <svg role="img" aria-label={`Carte du monde, ${visited.size ? 'pays visités en violet' : 'aucun pays coché'}. La liste sous la carte permet de cocher au clavier.`}
          viewBox={`${left} ${topY} ${size.w / px || 1} ${size.h / px || 1}`} width={size.w} height={size.h}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setTip(null)}>
          <Lands visited={visited} />
          {TINY.filter((c) => px < (visited.has(c.code) ? 6 : 3)).map((c) => <path key={c.code} d={dot(c.code, visited.has(c.code) ? 6 : 3)} className={visited.has(c.code) ? 'land on' : 'land'} />)}
          {mark && SHAPES.has(mark) && <path d={small.has(mark) && px < 9 ? dot(mark, 9) : SHAPES.get(mark)!.land} className={`aimed ${visited.has(mark) ? 'on' : ''}`} />}
        </svg>
        {tip && <MapTip code={tip.code} x={tip.x} y={tip.y} width={size.w} on={visited.has(tip.code)} />}
        {mobile && zoomButtons}
      </div>
      <MapFoot picked={picked} visited={visited} onToggle={onToggle} hint={mobile ? 'Touchez un pays pour le choisir' : 'Cliquez sur un pays pour le cocher, glissez pour vous déplacer'} />
    </section>
  );
}

export function MapTip({ code, x, y, width, on }: { code: string; x: number; y: number; width: number; on: boolean }) {
  return (
    <div className="map-tip" style={{ left: Math.max(90, Math.min(width - 90, x)), top: y }} data-below={y < 70 || undefined}>
      <strong>{COUNTRY.get(code)?.name}</strong><span>{on ? 'Visité' : 'Cliquer pour cocher'}</span>
    </div>
  );
}

/** Sous la carte ou le globe : la légende, ou le pays choisi au doigt et son bouton. */
export function MapFoot({ picked, visited, onToggle, hint }: { picked: string | null; visited: ReadonlySet<string>; onToggle: (code: string) => void; hint: string }) {
  const sel = picked ? COUNTRY.get(picked) : undefined;
  const on = !!sel && visited.has(sel.code);
  return (
    <div className="world-foot">
      {sel ? (
        <div className="picked" role="status">
          <span className="grow"><strong>{sel.name}</strong><span className="tiny muted">{on ? 'Visité' : 'Pas encore visité'}</span></span>
          <button type="button" className={`btn ${on ? '' : 'primary'}`} onClick={() => onToggle(sel.code)}>{on ? 'Retirer' : 'Marquer comme visité'}</button>
        </div>
      ) : (
        <>
          <span className="key"><i className="on" />Visité</span>
          <span className="key"><i />À découvrir</span>
          <span className="tiny muted hint">{hint}</span>
        </>
      )}
    </div>
  );
}
