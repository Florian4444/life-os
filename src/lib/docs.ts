import { uid } from './id';
import { count } from './text';

// Documents : des blocs empilés (titre, texte, tableau, schéma), enregistrés dans la table des réglages.

export type NodeColor = 'blue' | 'violet' | 'orange' | 'green' | 'pink' | 'gray';
export interface DiagramNode { id: string; label: string; color: NodeColor; dashed?: boolean }
export interface DiagramLink { id: string; from: string; to: string; label?: string; dashed?: boolean }

export interface HeadingBlock { id: string; type: 'heading'; text: string }
export interface TextBlock { id: string; type: 'text'; text: string }
export interface TableBlock { id: string; type: 'table'; cols: string[]; rows: string[][] }
export interface DiagramBlock { id: string; type: 'diagram'; dir: 'TB' | 'LR'; nodes: DiagramNode[]; links: DiagramLink[] }
export type Block = HeadingBlock | TextBlock | TableBlock | DiagramBlock;

/** Légende des schémas d'un document : couleur, `solid`, `dashed` ou symbole placé devant un nom → signification. */
export type Legend = Record<string, string>;

export interface Doc { id: string; title: string; blocks: Block[]; legend?: Legend; createdAt: number; updatedAt: number }

export const NODE_COLORS: { id: NodeColor; label: string }[] = [
  { id: 'blue', label: 'Bleu' }, { id: 'violet', label: 'Violet' }, { id: 'orange', label: 'Orange' },
  { id: 'green', label: 'Vert' }, { id: 'pink', label: 'Rose' }, { id: 'gray', label: 'Gris' },
];

export const emptyDoc = (id: string): Doc => ({ id, title: '', blocks: [], createdAt: 0, updatedAt: 0 });

export function newBlock(type: Block['type']): Block {
  const id = uid();
  if (type === 'table') return { id, type, cols: ['', ''], rows: [['', ''], ['', '']] };
  if (type === 'diagram') return { id, type, dir: 'TB', nodes: [{ id: uid(), label: 'Première case', color: 'blue' }], links: [] };
  return { id, type, text: '' };
}

export const isBlank = (d: Doc): boolean => !d.title.trim() && !d.blocks.length;

/** Tout le texte d'un document, pour la recherche et les extraits. */
export function docText(d: Doc): string {
  return [...d.blocks.flatMap((b) => {
    if (b.type === 'table') return [...b.cols, ...b.rows.flat()];
    if (b.type === 'diagram') return [...b.nodes.map((n) => n.label), ...b.links.map((l) => l.label ?? '')];
    return [b.text];
  }), ...Object.values(d.legend ?? {})].filter((x) => x.trim()).join(' · ');
}

/** Début d'un document : son texte, ou à défaut ce que contiennent ses tableaux et schémas. */
export const docIntro = (d: Doc): string => (d.blocks.filter((b) => b.type === 'text').map((b) => b.text.trim()).filter(Boolean).join('\n') || docText(d)).slice(0, 400);

/** « 2 tableaux, 1 schéma », ou rien si le document ne contient que du texte. */
export function docContents(d: Doc): string {
  const n = (t: Block['type']) => d.blocks.filter((b) => b.type === t).length;
  return [n('table') && count(n('table'), 'tableau', 'tableaux'), n('diagram') && count(n('diagram'), 'schéma')].filter(Boolean).join(', ');
}

/* ---------- Tableaux ---------- */

const at = <T>(list: T[], i: number, v: T): T[] => [...list.slice(0, i), v, ...list.slice(i)];
const without = <T>(list: T[], i: number): T[] => list.filter((_, k) => k !== i);
const swap = <T>(list: T[], a: number, b: number): T[] => list.map((v, k) => (k === a ? list[b] : k === b ? list[a] : v));

/** Ligne -1 : les intitulés de colonnes. */
export const setCell = (t: TableBlock, row: number, col: number, v: string): TableBlock => (row < 0
  ? { ...t, cols: t.cols.map((c, k) => (k === col ? v : c)) }
  : { ...t, rows: t.rows.map((r, k) => (k === row ? r.map((c, j) => (j === col ? v : c)) : r)) });

export const insertRow = (t: TableBlock, i: number, values?: string[]): TableBlock => ({ ...t, rows: at(t.rows, i, t.cols.map((_, k) => values?.[k] ?? '')) });
export const removeRow = (t: TableBlock, i: number): TableBlock => ({ ...t, rows: without(t.rows, i) });
export const moveRow = (t: TableBlock, i: number, step: number): TableBlock => (t.rows[i + step] ? { ...t, rows: swap(t.rows, i, i + step) } : t);
export const insertCol = (t: TableBlock, i: number, name = '', values?: string[]): TableBlock => ({ ...t, cols: at(t.cols, i, name), rows: t.rows.map((r, k) => at(r, i, values?.[k] ?? '')) });
export const removeCol = (t: TableBlock, i: number): TableBlock => (t.cols.length > 1 ? { ...t, cols: without(t.cols, i), rows: t.rows.map((r) => without(r, i)) } : t);
export const moveCol = (t: TableBlock, i: number, step: number): TableBlock => (i + step < 0 || i + step >= t.cols.length ? t
  : { ...t, cols: swap(t.cols, i, i + step), rows: t.rows.map((r) => swap(r, i, i + step)) });

/**
 * Répartit une largeur entre les colonnes d'un petit tableau (téléphone) : chacune reçoit de quoi écrire son mot le plus long,
 * puis le reste va aux textes longs. Le texte est le plus grand possible sans couper de mot. Largeurs en pourcentage.
 */
export function fitCols(t: TableBlock, width: number, pad: number, measure: (s: string, size: number) => number): { size: number; cols: number[] } {
  // Seuls les plus longs sont mesurés : assez pour trouver le plus large, même dans un grand tableau.
  const longest = (list: string[]) => [...new Set(list)].sort((a, b) => b.length - a.length).slice(0, 12);
  const widest = (list: string[], size: number) => Math.max(...list.map((s) => measure(s, size)));
  const pair = new RegExp(`(?<=^${SYMBOL})\\s+`, 'gmu'); // « ✅ Actif » reste sur une ligne si possible
  const cols = t.cols.map((c, k) => {
    const all = [c.trim() || 'Intitulé', ...t.rows.map((r) => r[k])];
    return { words: longest(all.flatMap((v) => v.split(/\s+/))), pairs: longest(all.flatMap((v) => v.replace(pair, '\u2800').split(/\s+/)).map((v) => v.replace('\u2800', ' '))), lines: longest(all.flatMap((v) => v.split('\n'))) };
  });
  const need = (size: number, pairs = false) => cols.map((c) => Math.max(44, widest(pairs ? c.pairs : c.words, size) + pad));
  const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
  const sizes = [16, 15, 14, 13];
  const tidy = sizes.find((s) => sum(need(s, true)) <= width);
  const size = tidy ?? sizes.find((s) => sum(need(s)) <= width) ?? 13;
  let min = need(size, !!tidy);
  if (sum(min) > width) {
    // Même en petit, tout ne tient pas : seuls les mots démesurés (adresses web…) sont coupés.
    const fair = width / cols.length;
    const small = sum(min.filter((m) => m <= fair));
    const big = min.filter((m) => m > fair);
    const left = width - small;
    min = min.map((m) => (m <= fair ? m : Math.max(fair * 0.8, (left * m) / sum(big))));
  }
  const wish = cols.map((c, k) => Math.max(1, Math.min(width, widest(c.lines, size) + pad) - min[k]));
  const rest = Math.max(0, width - sum(min));
  const out = min.map((m, k) => m + (rest * wish[k]) / sum(wish));
  return { size, cols: out.map((w) => (w / sum(out)) * 100) };
}

/** Nombre écrit à la française (« 1 250,50 € », « 12 % »), ou null si la case contient autre chose. */
function numeric(s: string): number | null {
  const v = s.replace(/[\s\u00a0\u202f]/g, '').replace(/[€$£%]$/, '').replace(',', '.');
  return /^[+-]?\d+(\.\d+)?$/.test(v) ? Number(v) : null;
}

/** Trie les lignes selon une colonne : nombres puis texte, cases vides toujours à la fin. Déjà trié : ordre inverse. */
export function sortRows(t: TableBlock, col: number): TableBlock {
  const text = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
  const by = (dir: 1 | -1) => [...t.rows].sort((a, b) => {
    const [x, y] = [a[col].trim(), b[col].trim()];
    if (!x || !y) return Number(!x) - Number(!y);
    const [m, n] = [numeric(x), numeric(y)];
    if (m !== null && n !== null) return (m - n) * dir;
    if (m !== null || n !== null) return (m !== null ? -1 : 1) * dir;
    return text.compare(x, y) * dir;
  });
  const up = by(1);
  return { ...t, rows: up.every((r, i) => r === t.rows[i]) ? by(-1) : up };
}

/** Cases copiées depuis un tableur : tabulations et retours à la ligne, guillemets compris. */
export function parseCells(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const s = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"' && !cell && /"(\t|\n|$)/.test(s.slice(i + 1))) quoted = true;
    else if (c === '\t') { rows.at(-1)!.push(cell); cell = ''; } else if (c === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]); } else cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows;
}

/** Colle une grille à partir d'une case ; le tableau s'agrandit au besoin. */
export function pasteCells(t: TableBlock, row: number, col: number, grid: string[][]): TableBlock {
  const width = Math.max(t.cols.length, col + Math.max(...grid.map((r) => r.length)));
  const height = Math.max(t.rows.length, row + grid.length);
  const fill = (r: string[]) => Array.from({ length: width }, (_, k) => r[k] ?? '');
  let out: TableBlock = { ...t, cols: fill(t.cols), rows: Array.from({ length: height }, (_, k) => fill(t.rows[k] ?? [])) };
  grid.forEach((r, i) => r.forEach((v, j) => { out = setCell(out, row + i, col + j, v); }));
  return out;
}

/** Premier tableau d'une grille : la première ligne donne les intitulés. */
export function tableFrom(grid: string[][]): TableBlock {
  const n = Math.max(...grid.map((r) => r.length));
  const fill = (r: string[]) => Array.from({ length: n }, (_, k) => r[k] ?? '');
  return { id: uid(), type: 'table', cols: fill(grid[0]), rows: grid.slice(1).map(fill) };
}

/* ---------- Schémas ---------- */

/** Ajoute une case ; `from` la relie à une case existante. */
export function addNode(d: DiagramBlock, node: DiagramNode, from?: string): DiagramBlock {
  return { ...d, nodes: [...d.nodes, node], links: from ? [...d.links, { id: uid(), from, to: node.id }] : d.links };
}
export const removeNode = (d: DiagramBlock, id: string): DiagramBlock => ({ ...d, nodes: d.nodes.filter((n) => n.id !== id), links: d.links.filter((l) => l.from !== id && l.to !== id) });
export const linkNodes = (d: DiagramBlock, from: string, to: string): DiagramBlock => (from === to || d.links.some((l) => l.from === from && l.to === to) ? d
  : { ...d, links: [...d.links, { id: uid(), from, to }] });

const SYMBOL = '(?:\\p{Extended_Pictographic}|[\\u2600-\\u27bf])\\ufe0f?';
const bare = (s: string) => s.replace(/\ufe0f/g, '');

/** Ce qu'il y a à expliquer dans un schéma : ses couleurs, ses types de traits, les symboles placés devant les noms. */
export function legendKeys(d: DiagramBlock): string[] {
  const first = new RegExp(`^${SYMBOL}`, 'u');
  return [
    ...NODE_COLORS.filter((c) => d.nodes.some((n) => n.color === c.id)).map((c) => c.id),
    ...(d.links.some((l) => !l.dashed) ? ['solid'] : []),
    ...(d.links.some((l) => l.dashed) || d.nodes.some((n) => n.dashed) ? ['dashed'] : []),
    ...new Set(d.nodes.map((n) => n.label.trim().match(first)?.[0]).filter((s) => s !== undefined).map(bare)),
  ];
}

const DOTS: Record<string, NodeColor> = { '🔵': 'blue', '🟦': 'blue', '🟣': 'violet', '🟪': 'violet', '🟠': 'orange', '🟧': 'orange', '🟡': 'orange', '🟢': 'green', '🟩': 'green', '🔴': 'pink', '🟥': 'pink', '⚪': 'gray', '⚫': 'gray', '⬜': 'gray' };

/** Légende déjà écrite en toutes lettres (« 🔵 outils · 🟠 étapes », « Flèches en pointillés : prévu », « ⭐ : compte créé »). */
export function readLegend(text: string): Legend {
  const out: Legend = {};
  const put = (k: string, v: string) => { const t = v.trim().replace(/[\s.,;:·•]+$/, ''); if (t && !(k in out)) out[k] = t[0].toUpperCase() + t.slice(1); };
  const t = bare(text);
  const dots = Object.keys(DOTS).join('|');
  for (const m of t.matchAll(new RegExp(`(${dots})\\s*:?\\s*((?:(?!${dots})[^·•;\\n])+)`, 'gu'))) put(DOTS[m[1]], m[2]);
  for (const m of t.matchAll(/(?:fl[èe]ches?|traits?|liens?)\s+(?:en\s+)?(pleine?s?|pointill[ée]e?s?)\s*:\s*([^.;·\n]+)/gi)) put(/^plein/i.test(m[1]) ? 'solid' : 'dashed', m[2]);
  for (const m of t.matchAll(new RegExp(`(${SYMBOL})\\s*:\\s*([^.;·\\n]+)`, 'gu'))) if (!(m[1] in DOTS)) put(m[1], m[2]);
  return out;
}

/** Légende d'un document : celle lue dans ses textes, complétée ou remplacée par celle saisie. */
export const docLegend = (d: Doc): Legend => ({ ...readLegend(d.blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n')), ...d.legend });

/** Teinte de la palette la plus proche d'une couleur `#rrggbb`. */
export function nearestColor(hex: string): NodeColor {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  if (!/^[\da-f]{6}/i.test(full)) return 'blue';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d < 0.12) return 'gray';
  const hue = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  if (hue < 70) return hue < 12 ? 'pink' : 'orange';
  if (hue < 175) return 'green';
  if (hue < 250) return 'blue';
  return hue < 300 ? 'violet' : 'pink';
}

const SHAPES: [string, string][] = [
  ['([', '])'], ['[[', ']]'], ['[(', ')]'], ['(((', ')))'], ['((', '))'], ['{{', '}}'], ['[/', '/]'], ['[\\', '\\]'], ['[', ']'], ['(', ')'], ['{', '}'], ['>', ']'],
];
const clean = (s: string) => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/#quot;|&quot;/g, '"').replace(/&amp;/g, '&').replace(/\*\*|`/g, '')
  .split('\n').map((x) => x.trim()).filter(Boolean).join('\n');

/** Lit un schéma au format Mermaid (celui de Notion). Rend null si ce n'est pas un schéma à cases reliées. */
export function parseMermaid(code: string): DiagramBlock | null {
  const lines = code.split(/\n|;(?=\s*(?:\n|$))/).map((l) => l.trim()).filter((l) => l && !l.startsWith('%%'));
  const head = lines.shift()?.match(/^(?:flowchart|graph)\b\s*(\w+)?/i);
  if (!head) return null;
  const nodes = new Map<string, DiagramNode>();
  const links: DiagramLink[] = [];
  const classes = new Map<string, Partial<DiagramNode>>();
  const used: [string, string][] = [];
  const style = (css: string): Partial<DiagramNode> => {
    const fill = css.match(/fill:\s*(#[\da-f]{3,8})/i)?.[1];
    return { ...(fill ? { color: nearestColor(fill) } : {}), ...(/stroke-dasharray/.test(css) ? { dashed: true } : {}) };
  };
  const node = (key: string, label?: string) => {
    const n = nodes.get(key) ?? { id: uid(), label: key, color: 'blue' as const };
    if (label) n.label = clean(label);
    nodes.set(key, n);
    return n.id;
  };
  for (const line of lines) {
    let m: RegExpMatchArray | null;
    if (/^(subgraph|end|direction|linkStyle|click|accTitle|accDescr)\b/.test(line)) continue;
    if ((m = line.match(/^classDef\s+(\S+)\s+(.+)$/))) { for (const c of m[1].split(',')) classes.set(c, style(m[2])); continue; }
    if ((m = line.match(/^class\s+(.+?)\s+(\S+)$/))) { for (const k of m[1].split(',')) used.push([k.trim(), m[2]]); continue; }
    if ((m = line.match(/^style\s+(\S+)\s+(.+)$/))) { classes.set(`style ${m[1]}`, style(m[2])); used.push([m[1], `style ${m[1]}`]); continue; }
    let s = line;
    const readNode = (): string | null => {
      const id = s.match(/^\s*([\p{L}\p{N}_]+(?:[-.][\p{L}\p{N}_]+)*)/u);
      if (!id) return null;
      s = s.slice(id[0].length);
      let label: string | undefined;
      const shape = SHAPES.find(([o]) => s.startsWith(o));
      if (shape) {
        const [o, c] = shape;
        const q = s.slice(o.length).match(/^\s*"([^"]*)"\s*/);
        const end = q ? o.length + q[0].length : s.indexOf(c, o.length);
        if (end < 0 || !s.startsWith(c, end)) return null;
        label = q ? q[1] : s.slice(o.length, end);
        s = s.slice(end + c.length);
      }
      const cls = s.match(/^:::([\w-]+)/);
      if (cls) { used.push([id[1], cls[1]]); s = s.slice(cls[0].length); }
      return node(id[1], label);
    };
    const readGroup = (): string[] => {
      const out: string[] = [];
      for (;;) {
        const n = readNode();
        if (n) out.push(n);
        const more = n && s.match(/^\s*&/);
        if (!more) return out;
        s = s.slice(more[0].length);
      }
    };
    let from = readGroup();
    while (from.length) {
      const plain = s.match(/^\s*<?(-{2,}[->xo]|={2,}[=>]|-\.+->?)\s*(?:\|\s*"?([^|]*?)"?\s*\|)?/);
      const l = plain ?? s.match(/^\s*<?(--|==|-\.)\s*"?(.+?)"?\s*(?:-{2,}[->]|={2,}[=>]|\.+->?)/);
      if (!l) break;
      s = s.slice(l[0].length);
      const to = readGroup();
      const label = l[2] ? clean(l[2]).replace(/\n/g, ' ') : '';
      for (const a of from) for (const b of to) links.push({ id: uid(), from: a, to: b, ...(label ? { label } : {}), ...(l[1].includes('.') ? { dashed: true } : {}) });
      from = to;
    }
  }
  for (const [k, c] of used) { const n = nodes.get(k); if (n) Object.assign(n, classes.get(c)); }
  if (!nodes.size) return null;
  return { id: uid(), type: 'diagram', dir: /^(LR|RL)$/i.test(head[1] ?? '') ? 'LR' : 'TB', nodes: [...nodes.values()], links };
}

/* ---------- Contenu copié depuis Notion ---------- */

const inline = (s: string) => s.replace(/<br\s*\/?>/gi, '\n').replace(/!?\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (_, t: string, u: string) => (!t || t === u ? u : `${t} (${u})`))
  .replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/`([^`]+)`/g, '$1').replace(/\\([|*_`#[\]()~>-])/g, '$1');
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => inline(c.trim()));
const RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** Transforme un texte copié (Notion, tableur, Markdown) en blocs. Ce qui n'est pas reconnu reste en texte : rien n'est perdu. */
export function parsePasted(text: string): { title: string; blocks: Block[] } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let title = '';
  let para: string[] = [];
  const flush = () => {
    const t = para.join('\n').trim();
    if (t) blocks.push({ id: uid(), type: 'text', text: t });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const fence = l.match(/^\s*(```+|~~~+)\s*(\w*)/);
    if (fence) {
      let end = i + 1;
      while (end < lines.length && !lines[end].trim().startsWith(fence[1])) end++;
      const code = lines.slice(i + 1, end).join('\n');
      flush();
      const d = parseMermaid(code);
      if (d) blocks.push(d); else if (code.trim()) blocks.push({ id: uid(), type: 'text', text: code });
      i = end;
    } else if (/^\s*(flowchart|graph)\s+(TB|TD|BT|LR|RL)\b/i.test(l)) {
      // Code d'un schéma copié seul, sans son cadre.
      flush();
      const d = parseMermaid(lines.slice(i).join('\n'));
      if (d) { blocks.push(d); break; }
      para.push(l);
    } else if (l.includes('|') && RULE.test(lines[i + 1] ?? '') && lines[i + 1].includes('-')) {
      flush();
      const grid = [cells(l)];
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) grid.push(cells(lines[i]));
      i--;
      blocks.push(tableFrom(grid));
    } else if (l.includes('\t') && !/^\t/.test(l)) {
      flush();
      let end = i;
      while (end < lines.length && lines[end].includes('\t')) end++;
      blocks.push(tableFrom(parseCells(lines.slice(i, end).join('\n'))));
      i = end - 1;
    } else if (/^#{1,6}\s+\S/.test(l)) {
      flush();
      const t = inline(l.replace(/^#+\s+/, '').trim());
      if (!title && !blocks.length && /^#\s/.test(l)) title = t; else blocks.push({ id: uid(), type: 'heading', text: t });
    } else if (/^\s*(---+|\*\*\*+)\s*$/.test(l) || !l.trim()) {
      if (para.length && !l.trim()) para.push('');
    } else para.push(inline(l.replace(/^(\s*)[-*+]\s+(?:\[( |x)\]\s+)?/i, (_, s: string, c?: string) => `${s}${c?.toLowerCase() === 'x' ? '✓' : '•'} `)));
  }
  flush();
  return { title, blocks };
}
