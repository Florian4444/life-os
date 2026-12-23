import { Earth, Map as MapIcon, Pause, Play, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { CONTINENTS, COUNTRIES, type ContinentId } from '../lib/countries';
import { fromMap, homeView, landDots, pick, spin, toMap, toVec, turn, type Dots, type View } from '../lib/globe';
import { useIsMobile } from '../lib/hooks';
import { Select } from './controls';
import { Seg } from './ui';
import { MapFoot, MapTip, REGIONS, SHAPES, TINY, at, center, type Region } from './WorldMap';

// Globe de verre en points. Tout est dessiné sur un canevas ; React ne gère que les boutons, l'infobulle et le pays choisi.

const FOCUS: Record<ContinentId, View> = {
  europe: { lon: 14, lat: 52, zoom: 3 }, africa: { lon: 18, lat: 3, zoom: 1.6 }, asia: { lon: 88, lat: 32, zoom: 1.5 },
  north: { lon: -96, lat: 42, zoom: 1.5 }, south: { lon: -60, lat: -20, zoom: 1.7 }, oceania: { lon: 148, lat: -20, zoom: 1.8 },
};
const MAX_ZOOM = 10;
const PLACES = new Map([...SHAPES.keys()].map((c) => [c, fromMap(...center(c))]));
const SPOTS = TINY.map((c) => ({ code: c.code, v: toVec(...PLACES.get(c.code)!) }));
const STEPS = [1.7, 1.2, 0.8];
const cache = new Map<number, Dots>();
const dotsFor = (step: number) => { let d = cache.get(step); if (!d) cache.set(step, d = landDots(step, at, PLACES)); return d; };
/** L'anneau : une tour par pays, rangées par continent, avec un espace entre deux continents. */
const RING: (string | null)[] = CONTINENTS.flatMap((k) => [...COUNTRIES.filter((c) => c.continent === k.id && !c.territory).map((c) => c.code), null, null, null]);

interface Ink { accent: string; land: string; text: string; bg: string; dark: boolean }
/** Couleur `#rrggbb` rendue transparente, `a` en pour cent. */
const veil = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a / 100})`; };
/** Un point dessiné une fois puis recopié : bien plus léger que des milliers de cercles à chaque image. */
const stamps = new Map<string, HTMLCanvasElement>();
const stamp = (color: string, r: number) => {
  const key = `${color} ${r}`;
  let s = stamps.get(key);
  if (!s) {
    if (stamps.size > 300) stamps.clear();
    s = document.createElement('canvas');
    s.width = s.height = Math.ceil(r) * 2 + 2;
    const c = s.getContext('2d')!;
    c.fillStyle = color;
    c.beginPath(); c.arc(s.width / 2, s.width / 2, r, 0, 7); c.fill();
    stamps.set(key, s);
  }
  return s;
};
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Globe({ visited, onToggle, onFlat, stats }: { visited: ReadonlySet<string>; onToggle: (code: string) => void; onFlat: () => void; stats: { label: string; value: ReactNode }[] }) {
  const mobile = useIsMobile();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [home] = useState(() => homeView([...visited].flatMap((c) => (PLACES.has(c) ? [PLACES.get(c)!] : []))));
  const view = useRef<View>(home);
  const size = useRef({ w: 0, h: 0 });
  const ink = useRef<Ink | null>(null);
  const frame = useRef(0);
  const [region, setRegion] = useState<Region>('world');
  const [zoom, setZoom] = useState(1); // pour les boutons ; la position exacte vit dans `view`
  const [tip, setTip] = useState<{ code: string; x: number; y: number } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [turning, setTurning] = useState(() => !calm());
  const mark = tip?.code ?? picked;

  /** Centre et rayon du globe à l'écran. Agrandi, il se recentre et l'anneau s'efface. */
  const place = () => {
    const { w, h } = size.current;
    const base = Math.min(w * 0.385, h * 0.375);
    const t = Math.min(1, (view.current.zoom - 1) * 2);
    const y0 = h * 0.47;
    return { cx: w / 2, cy: y0 + (h / 2 - y0) * t, r: base * view.current.zoom, ring: 1 - t };
  };

  const draw = () => {
    const el = canvas.current;
    const c = el?.getContext('2d');
    const { w, h } = size.current;
    if (!el || !c || !w) return;
    if (!ink.current) {
      const s = getComputedStyle(document.documentElement);
      const v = (n: string) => s.getPropertyValue(n).trim();
      ink.current = { accent: v('--accent'), land: v('--globe-land'), text: v('--text'), bg: v('--globe-core'), dark: document.documentElement.dataset.theme !== 'light' };
    }
    const k = ink.current;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) { el.width = Math.round(w * ratio); el.height = Math.round(h * ratio); }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, w, h);
    const { cx, cy, r, ring } = place();
    const glow = (x: number, y: number, r0: number, r1: number, stops: [number, number][], color: string) => {
      const g = c.createRadialGradient(x, y, r0, x, y, r1);
      for (const [o, a] of stops) g.addColorStop(o, veil(color, a));
      c.fillStyle = g;
    };

    // Anneau : cercles au sol et tours. `front` : la moitié devant le globe.
    const [rx, ry, gy] = [r * 1.24, r * 0.3, cy + r * 0.86];
    const floor = (front: boolean) => {
      if (ring <= 0.01) return;
      c.save();
      c.strokeStyle = k.accent;
      c.lineWidth = 1;
      for (const [q, a] of [[1.06, 0.42], [0.92, 0.22], [0.5, 0.3]]) { c.globalAlpha = a * ring * (front ? 1 : 0.6); c.beginPath(); c.ellipse(cx, gy, rx * q, ry * q, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); c.stroke(); }
      const bar = Math.max(1.6, (rx * 2 * Math.PI) / RING.length * 0.5);
      RING.forEach((code, i) => {
        if (!code) return;
        const a = (i / RING.length) * Math.PI * 2 - view.current.lon * (Math.PI / 180);
        const depth = Math.sin(a);
        if (depth > 0 !== front) return;
        const on = visited.has(code);
        const near = 0.72 + 0.28 * depth;
        const [x, y, bw, bh] = [cx + Math.cos(a) * rx, gy + depth * ry, bar * near * (on ? 1.5 : 1), r * (on ? 0.24 : 0.075) * near];
        c.fillStyle = k.accent;
        c.globalAlpha = ring * (on ? 0.62 : k.dark ? 0.3 : 0.34) * (front ? 1 : 0.55);
        c.fillRect(x - bw / 2, y - bh, bw, bh);
        if (on) { c.fillStyle = k.dark ? k.text : k.accent; c.globalAlpha = ring * (front ? 0.95 : 0.5); c.fillRect(x - bw / 2, y - bh, bw, 2); }
      });
      c.restore();
    };
    floor(false);

    // Sphère de verre : halo, corps translucide, bord lumineux.
    glow(cx, cy, r * 0.96, r * 1.2, [[0, k.dark ? 34 : 24], [1, 0]], k.accent);
    c.beginPath(); c.arc(cx, cy, r * 1.2, 0, Math.PI * 2); c.moveTo(cx + r, cy); c.arc(cx, cy, r, 0, Math.PI * 2, true); c.fill();
    c.beginPath(); c.arc(cx, cy, r, 0, 7);
    c.fillStyle = k.bg; c.fill();
    glow(cx, cy, r * 0.3, r, [[0, 2], [0.7, k.dark ? 10 : 7], [1, k.dark ? 40 : 28]], k.accent); c.fill();

    // Points des terres, du fond vers l'avant ; ceux de l'autre côté se devinent à travers.
    const gap = (step: number) => r * step * (Math.PI / 180);
    const step = STEPS.find((s) => gap(s) <= 5.2) ?? STEPS.at(-1)!;
    const { xyz, code } = dotsFor(step);
    const turnTo = spin(view.current);
    const rad = Math.max(0.9, gap(step) * 0.36);
    const lots = new Map<string, number[]>();
    const put = (key: string, x: number, y: number) => { const l = lots.get(key); if (l) l.push(x, y); else lots.set(key, [x, y]); };
    for (let i = 0; i < code.length; i++) {
      const [x, y, z] = turnTo(xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]);
      const [px, py] = [cx + x * r, cy - y * r];
      if (px < -rad || py < -rad || px > w + rad || py > h + rad) continue;
      const kind = code[i] === mark ? 'aim' : visited.has(code[i]) ? 'on' : 'off';
      put(z < 0 ? `back ${kind}` : `${z < 0.22 ? 'edge' : 'face'} ${kind}`, px, py);
    }
    const dots = (l: number[], q: number) => {
      const s = stamp(String(c.fillStyle), Math.ceil(q * ratio * 4) / 4);
      const d = s.width / ratio;
      for (let i = 0; i < l.length; i += 2) c.drawImage(s, l[i] - d / 2, l[i + 1] - d / 2, d, d);
    };
    const color = { off: k.land, on: k.accent, aim: k.text };
    for (const side of ['back', 'edge', 'face'] as const) for (const kind of ['off', 'on', 'aim'] as const) {
      const l = lots.get(`${side} ${kind}`);
      if (!l) continue;
      c.fillStyle = color[kind];
      if (side !== 'back' && kind === 'on') { c.globalAlpha = 0.22; dots(l, rad * 2); }
      c.globalAlpha = side === 'back' ? (kind === 'off' ? 0.16 : 0.32) : side === 'edge' ? 0.6 : 1;
      dots(l, side === 'back' ? rad * 0.8 : kind === 'off' ? rad : rad * 1.18);
    }
    // Les tout petits pays gardent une taille visible.
    for (const s of SPOTS) {
      const [x, y, z] = turnTo(...s.v);
      const kind = s.code === mark ? 'aim' : visited.has(s.code) ? 'on' : 'off';
      if (z < 0.05 || (kind === 'off' && rad >= 1.5)) continue;
      c.fillStyle = color[kind]; c.globalAlpha = 1;
      dots([cx + x * r, cy - y * r], Math.max(rad, kind === 'aim' ? 4 : kind === 'on' ? 3 : 1.5));
    }
    c.globalAlpha = 1;
    // Reflet et liseré.
    if (ring > 0.01) { c.beginPath(); c.arc(cx, cy, r, 0, 7); glow(cx - r * 0.42, cy - r * 0.52, 0, r * 0.75, [[0, (k.dark ? 13 : 55) * ring], [1, 0]], '#ffffff'); c.fill(); }
    c.beginPath(); c.arc(cx, cy, r, 0, 7); c.strokeStyle = k.accent; c.globalAlpha = k.dark ? 0.6 : 0.45; c.lineWidth = 1.2; c.stroke(); c.globalAlpha = 1;
    floor(true);
  };
  const paint = useRef(draw);
  paint.current = draw;
  useEffect(() => { paint.current(); }, [visited, mark, mobile]);

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => { size.current = { w: el.clientWidth, h: el.clientHeight }; paint.current(); });
    ro.observe(el);
    const theme = new MutationObserver(() => { ink.current = null; paint.current(); });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { ro.disconnect(); theme.disconnect(); cancelAnimationFrame(frame.current); };
  }, []);

  // Rotation lente, tant que rien n'est touché et que le globe est à l'écran.
  const still = !turning || !!tip || !!picked || dragging;
  useEffect(() => {
    if (still) return;
    let [id, last, seen] = [0, 0, true];
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    io.observe(box.current!);
    const tick = (t: number) => {
      id = requestAnimationFrame(tick);
      if (t - last < 32) return;
      const dt = Math.min(100, t - last);
      last = t;
      if (!seen) return;
      view.current = { ...view.current, lon: view.current.lon + (dt / 1000) * 5 / view.current.zoom };
      paint.current();
    };
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); io.disconnect(); };
  }, [still]);

  const set = (v: View) => {
    view.current = { lon: v.lon, lat: Math.max(-80, Math.min(80, v.lat)), zoom: Math.max(1, Math.min(MAX_ZOOM, v.zoom)) };
    setZoom(view.current.zoom);
    paint.current();
  };
  const glide = (to: View) => {
    cancelAnimationFrame(frame.current);
    setTurning(false);
    setTip(null);
    const a = view.current;
    const d = turn(a.lon, to.lon);
    const end = { ...to, zoom: Math.max(1, Math.min(MAX_ZOOM, to.zoom)) };
    if (calm()) { set(end); return; }
    let t0 = 0;
    const step = (t: number) => {
      t0 ||= t;
      const p = Math.min(1, (t - t0) / 650);
      const e = 1 - (1 - p) ** 3;
      set({ lon: a.lon + d * e, lat: a.lat + (to.lat - a.lat) * e, zoom: a.zoom * (end.zoom / a.zoom) ** e });
      if (p < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };
  const show = (id: Region) => { setRegion(id); glide(id === 'world' ? { ...view.current, lat: 18, zoom: 1 } : FOCUS[id]); };
  const local = (e: { clientX: number; clientY: number }) => { const q = box.current!.getBoundingClientRect(); return { x: e.clientX - q.left, y: e.clientY - q.top }; };

  /** Pays sous le pointeur ; sinon le petit pays le plus proche, avec une tolérance plus large au doigt. */
  const find = (p: { x: number; y: number }, touch: boolean): string | null => {
    const { cx, cy, r } = place();
    const land = (x: number, y: number) => { const q = pick(view.current, (x - cx) / r, (cy - y) / r); if (!q) return null; const [a, b] = toMap(...q); return at(Math.floor(a), Math.floor(b)); };
    const under = land(p.x, p.y);
    const reach = touch ? 14 : 6;
    const go = spin(view.current);
    let near: { code: string; d: number } | null = null;
    for (const s of SPOTS) {
      const [x, y, z] = go(...s.v);
      const d = Math.hypot(cx + x * r - p.x, cy - y * r - p.y);
      if (z > 0 && d < reach && (!near || d < near.d)) near = { code: s.code, d };
    }
    if (near && (!under || near.code === under || near.d < 6)) return near.code;
    if (under || !touch) return under;
    for (let q = 4; q <= reach; q += 3) for (let i = 0; i < 12; i++) { const c = land(p.x + Math.cos(i * 0.5236) * q, p.y + Math.sin(i * 0.5236) * q); if (c) return c; }
    return null;
  };

  // Pincement du pavé tactile ou Ctrl + molette ; la molette seule continue de faire défiler la page.
  useEffect(() => {
    const el = box.current!;
    const on = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      cancelAnimationFrame(frame.current);
      setTurning(false);
      set({ ...view.current, zoom: view.current.zoom * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.01) });
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);

  /* Glisser pour faire tourner, pincer pour zoomer. */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ view: View; x: number; y: number; gap: number; moved: boolean } | null>(null);
  const speed = useRef({ v: 0, x: 0, t: 0 });
  const mid = () => { const f = [...fingers.current.values()]; return f.length > 1 ? { x: (f[0].x + f[1].x) / 2, y: (f[0].y + f[1].y) / 2, gap: Math.hypot(f[0].x - f[1].x, f[0].y - f[1].y) } : { ...f[0], gap: 0 }; };
  const begin = () => { const m = mid(); start.current = { view: view.current, ...m, moved: m.gap > 0 || !!start.current?.moved }; };
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(frame.current);
    setTurning(false);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!fingers.current.size) start.current = null;
    fingers.current.set(e.pointerId, local(e));
    speed.current = { v: 0, x: local(e).x, t: e.timeStamp };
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
    const m = mid();
    if (!s.moved && Math.hypot(m.x - s.x, m.y - s.y) < 6) return;
    if (!s.moved) { s.moved = true; setTip(null); setDragging(true); }
    const z = m.gap && s.gap > 10 ? Math.max(1, Math.min(MAX_ZOOM, s.view.zoom * (m.gap / s.gap))) : s.view.zoom;
    const deg = 57.3 / ((place().r / view.current.zoom) * z); // un pixel de glissement, en degrés
    const dt = e.timeStamp - speed.current.t;
    if (dt > 0) speed.current = { v: ((p.x - speed.current.x) / dt) * deg, x: p.x, t: e.timeStamp };
    set({ lon: s.view.lon - (m.x - s.x) * deg, lat: s.view.lat + (m.y - s.y) * deg, zoom: z });
  };
  const up = (e: PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return;
    const s = start.current;
    if (fingers.current.size) { begin(); speed.current.v = 0; return; }
    setDragging(false);
    start.current = null;
    if (!s) return;
    if (s.moved) {
      // Le globe continue sur son élan, puis s'arrête.
      let v = e.timeStamp - speed.current.t < 60 && s.gap === 0 ? Math.max(-0.4, Math.min(0.4, speed.current.v)) : 0;
      if (Math.abs(v) < 0.01 || calm()) return;
      let last = 0;
      const step = (t: number) => {
        const dt = last ? Math.min(50, t - last) : 16;
        last = t;
        set({ ...view.current, lon: view.current.lon - v * dt });
        v *= 0.94 ** (dt / 16);
        if (Math.abs(v) > 0.003) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
      return;
    }
    if (e.type !== 'pointerup') return;
    const touch = e.pointerType !== 'mouse';
    const code = find(local(e), touch);
    if (touch) setPicked(code);
    else if (code) onToggle(code);
  };

  const options = REGIONS.map((x) => ({ id: x.id, label: x.label }));
  const tool = (label: string, Icon: typeof Earth, run: () => void, disabled = false) => <button type="button" className="btn icon" onClick={run} disabled={disabled} aria-label={label} title={label}><Icon size={17} /></button>;
  const tools = (
    <div className="map-zoom" role="group" aria-label="Affichage du globe">
      {tool('Zoomer', ZoomIn, () => glide({ ...view.current, zoom: view.current.zoom * 1.7 }), zoom >= MAX_ZOOM - 0.01)}
      {tool('Dézoomer', ZoomOut, () => glide({ ...view.current, zoom: view.current.zoom / 1.7 }), zoom <= 1.01)}
      {tool('Voir le globe entier', Earth, () => show('world'), zoom <= 1.01)}
      {turning ? tool('Arrêter la rotation', Pause, () => setTurning(false)) : tool('Faire tourner le globe', Play, () => { setPicked(null); setTurning(true); })}
      {tool('Voir la carte à plat', MapIcon, onFlat)}
    </div>
  );
  return (
    <section className="card world" aria-label="Globe des pays visités">
      <div className="world-head">
        {mobile ? <Select label="Zone affichée" value={region} options={options} onChange={show} /> : <Seg label="Zone affichée" value={region} options={options} onChange={show} />}
        {!mobile && tools}
      </div>
      <div className={`globe ${zoom > 1.01 ? 'zoomed' : ''} ${dragging ? 'dragging' : ''} ${tip ? 'aim' : ''}`} ref={box}>
        <canvas ref={canvas} role="img" aria-label={`Globe terrestre, ${visited.size ? 'pays visités en violet' : 'aucun pays coché'}. Autour, une tour par pays, allumée s'il est visité. La liste plus bas permet de cocher au clavier.`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setTip(null)} />
        <dl className="globe-stats">{stats.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
        {tip && <MapTip code={tip.code} x={tip.x} y={tip.y} width={size.current.w} on={visited.has(tip.code)} />}
      </div>
      {mobile && tools}
      <MapFoot picked={picked} visited={visited} onToggle={onToggle} hint={mobile ? 'Glissez pour tourner, touchez un pays pour le choisir' : 'Cliquez sur un pays pour le cocher, glissez pour tourner. Autour : une tour par pays'} />
    </section>
  );
}
