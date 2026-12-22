import { Graph, layout } from '@dagrejs/dagre';
import type { DiagramBlock } from './docs';

// Disposition automatique d'un schéma : chaque case trouve sa place, les liens et leurs textes évitent les cases.

export interface Placed { id: string; x: number; y: number; w: number; h: number; lines: string[] }
export interface Route { id: string; path: string; label?: { x: number; y: number; w: number; h: number; text: string } }
export interface Layout { w: number; h: number; nodes: Placed[]; links: Route[] }

type Measure = (text: string, size: number) => number;

export const LINE = 18;
const MAX = 168;
const PAD = 16;

/** Coupe un texte en lignes qui tiennent dans la largeur donnée ; un mot trop long est lui-même coupé. */
export function wrap(text: string, max: number, width: (s: string) => number): string[] {
  const out: string[] = [];
  for (const part of text.split('\n')) {
    let line = '';
    for (let word of part.split(/\s+/)) {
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

/** Trait passant par les points, aux angles adoucis. */
function curve(p: { x: number; y: number }[]): string {
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(p[0].x)},${f(p[0].y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const m = { x: (p[i].x + p[i + 1].x) / 2, y: (p[i].y + p[i + 1].y) / 2 };
    const end = i === p.length - 2 ? p[i + 1] : m;
    d += `Q${f(p[i].x)},${f(p[i].y)} ${f(end.x)},${f(end.y)}`;
  }
  return p.length < 3 ? `${d}L${f(p.at(-1)!.x)},${f(p.at(-1)!.y)}` : d;
}

export function layoutDiagram(d: DiagramBlock, measure: Measure): Layout {
  const g = new Graph({ multigraph: true });
  g.setGraph({ rankdir: d.dir, nodesep: 28, ranksep: 44, edgesep: 18, marginx: 6, marginy: 6 });
  g.setDefaultEdgeLabel(() => ({}));
  const lines = new Map<string, string[]>();
  for (const n of d.nodes) {
    const l = wrap(n.label.trim() || 'Sans nom', MAX, (s) => measure(s, 13));
    lines.set(n.id, l);
    g.setNode(n.id, { width: Math.max(88, Math.ceil(Math.max(...l.map((s) => measure(s, 13)))) + PAD * 2), height: Math.max(44, l.length * LINE + 20) });
  }
  const real = d.links.filter((l) => lines.has(l.from) && lines.has(l.to));
  for (const l of real) {
    const text = l.label?.trim();
    g.setEdge(l.from, l.to, text ? { width: Math.ceil(measure(text, 12)) + 14, height: 22, labelpos: 'c' } : {}, l.id);
  }
  layout(g);
  const size = g.graph();
  return {
    w: Math.ceil(size.width ?? 0), h: Math.ceil(size.height ?? 0),
    nodes: d.nodes.map((n) => { const p = g.node(n.id); return { id: n.id, x: p.x!, y: p.y!, w: p.width!, h: p.height!, lines: lines.get(n.id)! }; }),
    links: real.map((l) => {
      const e = g.edge(l.from, l.to, l.id);
      const text = l.label?.trim();
      return { id: l.id, path: curve(e.points ?? []), ...(text ? { label: { x: e.x!, y: e.y!, w: e.width!, h: e.height!, text } } : {}) };
    }),
  };
}
