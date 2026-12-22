import type { ELK, ElkNode } from 'elkjs/lib/elk-api';
import type { DiagramBlock } from './docs';

// Disposition automatique d'un schéma par ELK, le moteur qu'utilise aussi Notion : flèches à angles droits, le moins de croisements possible.
// Le moteur est lourd : il n'est chargé qu'au premier schéma affiché.

export interface Point { x: number; y: number }
export interface Placed extends Point { id: string; w: number; h: number; lines: string[] }
export interface Route { id: string; path: string; points: Point[]; label?: Point & { w: number; h: number; lines: string[] } }
export interface Layout { w: number; h: number; nodes: Placed[]; links: Route[] }

type Measure = (text: string, size: number) => number;

export const LINE = 17;
export const LABEL_LINE = 15;

let engine: Promise<ELK> | undefined;
const load = () => {
  engine ??= import('elkjs/lib/elk.bundled.js').then((m) => new m.default());
  engine.catch(() => { engine = undefined; }); // hors ligne : on réessaiera
  return engine;
};

// Un guillemet ou une ponctuation double reste avec son mot.
const GAPS = /(?<!«)\s+(?![»:;?!])/;

/** Coupe un texte en lignes qui tiennent dans la largeur donnée ; un mot trop long est lui-même coupé. */
export function wrap(text: string, max: number, width: (s: string) => number): string[] {
  const out: string[] = [];
  for (const part of text.split('\n')) {
    let line = '';
    for (let word of part.split(GAPS)) {
      if (line && width(`${line} ${word}`) > max) { out.push(line); line = ''; }
      while (width(word) > max && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && width(word.slice(0, n)) > max) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = line ? `${line} ${word}` : word;
    }
    out.push(line);
  }
  return out;
}

/** Trait à angles arrondis ; il enjambe d'un petit arc les traits verticaux qu'il croise. */
export function trace(p: Point[], walls: [Point, Point][] = []): string {
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(p[0].x)},${f(p[0].y)}`;
  let from = p[0];
  for (let i = 1; i < p.length; i++) {
    const [a, b, next] = [p[i - 1], p[i], p[i + 1]];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const r = next ? Math.min(7, len / 2, Math.hypot(next.x - b.x, next.y - b.y) / 2) : 0;
    const end = r ? { x: b.x - ((b.x - a.x) / len) * r, y: b.y - ((b.y - a.y) / len) * r } : b;
    if (Math.abs(a.y - b.y) < 0.1) {
      const dir = b.x > a.x ? 1 : -1;
      const hops = walls.filter(([u, v]) => a.y > Math.min(u.y, v.y) + 1 && a.y < Math.max(u.y, v.y) - 1 && (u.x - from.x) * dir > 6 && (end.x - u.x) * dir > 6).map(([u]) => u.x).sort((x, y) => (x - y) * dir);
      let last = from.x;
      for (const x of hops) {
        if ((x - last) * dir < 5) continue; // deux traits trop proches : un seul arc
        d += `L${f(x - 4 * dir)},${f(a.y)}A4,4 0 0 ${dir > 0 ? 1 : 0} ${f(x + 4 * dir)},${f(a.y)}`;
        last = x + 4 * dir;
      }
    }
    d += `L${f(end.x)},${f(end.y)}`;
    if (r) {
      const out = Math.hypot(next.x - b.x, next.y - b.y);
      from = { x: b.x + ((next.x - b.x) / out) * r, y: b.y + ((next.y - b.y) / out) * r };
      d += `Q${f(b.x)},${f(b.y)} ${f(from.x)},${f(from.y)}`;
    }
  }
  return d;
}

interface Fit { node: number; label: number; gap: number; place: 'NETWORK_SIMPLEX' | 'LINEAR_SEGMENTS' }
// Du plus aéré au plus serré : on resserre seulement si le schéma dépasse la largeur disponible.
const FITS: Fit[] = [
  { node: 168, label: 200, gap: 26, place: 'NETWORK_SIMPLEX' },
  { node: 112, label: 96, gap: 18, place: 'NETWORK_SIMPLEX' },
  { node: 90, label: 74, gap: 14, place: 'NETWORK_SIMPLEX' },
  { node: 90, label: 74, gap: 14, place: 'LINEAR_SEGMENTS' },
];

async function attempt(elk: ELK, d: DiagramBlock, measure: Measure, o: Fit): Promise<Layout> {
  const widest = (lines: string[], size: number) => Math.ceil(Math.max(...lines.map((s) => measure(s, size))));
  // Mieux vaut une case un peu plus large qu'un mot coupé en deux.
  const fold = (text: string, max: number, cap: number, size: number) => {
    const width = (s: string) => measure(s, size);
    return wrap(text, Math.max(max, Math.min(cap, Math.max(...text.split(/\s*\n\s*/).flatMap((p) => p.split(GAPS)).map(width)))), width);
  };
  const nodes = new Map(d.nodes.map((n) => {
    const lines = fold(n.label.trim() || 'Sans nom', o.node, 168, 13);
    return [n.id, { lines, width: Math.max(64, widest(lines, 13) + 24), height: Math.max(40, lines.length * LINE + 18) }];
  }));
  const real = d.links.filter((l) => l.from !== l.to && nodes.has(l.from) && nodes.has(l.to));
  const texts = new Map(real.filter((l) => l.label?.trim()).map((l) => [l.id, fold(l.label!.trim(), o.label, 140, 12)]));
  const r = await elk.layout<ElkNode>({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered', 'elk.direction': d.dir === 'LR' ? 'RIGHT' : 'DOWN', 'elk.edgeRouting': 'ORTHOGONAL', 'elk.randomSeed': '1',
      'elk.layered.nodePlacement.strategy': o.place, 'elk.layered.thoroughness': '20', 'elk.edgeLabels.placement': 'CENTER',
      'elk.spacing.nodeNode': `${o.gap}`, 'elk.layered.spacing.nodeNodeBetweenLayers': `${o.gap + 8}`, 'elk.spacing.edgeNode': `${o.gap * 0.6}`, 'elk.spacing.edgeEdge': '10',
      'elk.layered.spacing.edgeNodeBetweenLayers': '14', 'elk.layered.spacing.edgeEdgeBetweenLayers': '10', 'elk.spacing.edgeLabel': '3', 'elk.padding': '[top=6,left=6,bottom=6,right=6]',
    },
    children: [...nodes].map(([id, n]) => ({ id, width: n.width, height: n.height })),
    edges: real.map((l) => {
      const t = texts.get(l.id);
      return { id: l.id, sources: [l.from], targets: [l.to], labels: t ? [{ text: t.join(' '), width: widest(t, 12) + 12, height: t.length * LABEL_LINE + 5 }] : [] };
    }),
  });
  const paths = new Map((r.edges ?? []).map((e) => {
    const s = e.sections![0];
    return [e.id, [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].map(({ x, y }) => ({ x, y }))];
  }));
  const walls = [...paths].flatMap(([id, p]) => p.slice(1).map((b, i) => ({ id, seg: [p[i], b] as [Point, Point] }))).filter((w) => Math.abs(w.seg[0].x - w.seg[1].x) < 0.1);
  return {
    w: Math.ceil(r.width ?? 0), h: Math.ceil(r.height ?? 0),
    nodes: (r.children ?? []).map((n) => ({ id: n.id, x: n.x! + n.width! / 2, y: n.y! + n.height! / 2, w: n.width!, h: n.height!, lines: nodes.get(n.id)!.lines })),
    links: (r.edges ?? []).map((e) => {
      const points = paths.get(e.id)!;
      const t = e.labels?.[0];
      return {
        id: e.id, points, path: trace(points, walls.filter((w) => w.id !== e.id).map((w) => w.seg)),
        ...(t ? { label: { x: t.x! + t.width! / 2, y: t.y! + t.height! / 2, w: t.width!, h: t.height!, lines: texts.get(e.id)! } } : {}),
      };
    }),
  };
}

/** Place les cases et trace les liens. `width` : largeur disponible, pour que le schéma y tienne avec le texte le plus grand possible. */
export async function layoutDiagram(d: DiagramBlock, measure: Measure, width = Infinity): Promise<Layout> {
  const elk = await load();
  let best: Layout | undefined;
  for (const o of FITS) {
    const l = await attempt(elk, d, measure, o);
    if (!best || l.w < best.w * 0.93) best = l;
    if (best.w <= width) break;
  }
  return best!;
}
