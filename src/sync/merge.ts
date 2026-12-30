// Fusion de deux versions d'une même donnée, à partir de la dernière version commune.
// Principe : ce qui n'a changé que d'un côté est gardé ; si les deux ont changé, on ne perd jamais un texte long.

export type Json = unknown;
export type Side = 'mine' | 'theirs';

/** Écriture stable : même contenu, même texte, quel que soit l'ordre des champs. */
export function canon(v: Json): string {
  if (Array.isArray(v)) return `[${v.map((x) => canon(x === undefined ? null : x)).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canon(x)}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}
const same = (a: Json, b: Json) => a === b || (a !== undefined && b !== undefined && canon(a) === canon(b));
const isObj = (v: Json): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v);
type WithId = { id: string };
const hasIds = (v: Json): v is WithId[] => Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === 'string') && new Set(v.map((x) => (x as WithId).id)).size === v.length;

function mergeText(base: Json, mine: string, theirs: string, newer: Side): string {
  const pick = newer === 'mine' ? mine : theirs;
  if (mine.startsWith('data:') || theirs.startsWith('data:')) return pick;
  if (mine.includes(theirs)) return mine;
  if (theirs.includes(mine)) return theirs;
  // Chacun a écrit à la suite du même texte : on garde les deux suites.
  if (typeof base === 'string' && base && mine.startsWith(base) && theirs.startsWith(base)) return theirs + mine.slice(base.length);
  const long = (s: string) => s.length > 60 || s.includes('\n');
  return long(mine) || long(theirs) ? `${theirs}\n\n${mine}` : pick;
}

function mergeList(base: WithId[], mine: WithId[], theirs: WithId[], newer: Side): WithId[] {
  const [first, second] = newer === 'mine' ? [mine, theirs] : [theirs, mine];
  const by = (l: WithId[]) => new Map(l.map((x) => [x.id, x]));
  const [b, m, t] = [by(base), by(mine), by(theirs)];
  const order = first.map((x) => x.id);
  second.forEach((x, i) => {
    if (order.includes(x.id)) return;
    const prev = second.slice(0, i).reverse().find((p) => order.includes(p.id)); // à la suite de son voisin
    order.splice(prev ? order.indexOf(prev.id) + 1 : 0, 0, x.id);
  });
  return order.flatMap((id) => { const v = merge(b.get(id), m.get(id), t.get(id), newer); return v === undefined ? [] : [v as WithId]; });
}

/** `undefined` : absent de cette version. Supprimé d'un côté mais modifié de l'autre : gardé. */
export function merge(base: Json, mine: Json, theirs: Json, newer: Side): Json {
  if (same(mine, theirs)) return mine;
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  if (mine === undefined) return theirs;
  if (theirs === undefined) return mine;
  const pick = newer === 'mine' ? mine : theirs;
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {};
    const out: Record<string, Json> = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = merge(b[k], mine[k], theirs[k], newer);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    if (hasIds(mine) && hasIds(theirs)) return mergeList(hasIds(base) ? base : [], mine, theirs, newer);
    // Lignes et cases d'un tableau : comparées une à une tant que sa forme n'a pas changé.
    if (Array.isArray(base) && base.length === mine.length && mine.length === theirs.length) return mine.map((x, i) => merge(base[i], x, theirs[i], newer));
    return pick;
  }
  if (typeof mine === 'string' && typeof theirs === 'string') return mergeText(base, mine, theirs, newer);
  return pick;
}
