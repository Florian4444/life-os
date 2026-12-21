export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function matches(q: string, ...fields: (string | undefined | null)[]): boolean {
  const terms = norm(q).split(/\s+/).filter(Boolean);
  const hay = norm(fields.filter(Boolean).join(' '));
  return terms.every((t) => hay.includes(t));
}

/** Extrait court autour du premier terme trouvé. */
export function excerpt(text: string, q: string, len = 90): string {
  const t = norm(q).split(/\s+/).filter(Boolean)[0];
  const i = t ? norm(text).indexOf(t) : -1;
  const start = Math.max(0, i - 30);
  const s = text.slice(start, start + len).replace(/\s+/g, ' ').trim();
  return (start > 0 ? '…' : '') + s + (start + len < text.length ? '…' : '');
}

/** Accord français : « 0 jour », « 1 jour », « 2 jours ». Le pluriel irrégulier se passe en troisième argument. */
export function plural(n: number, singular: string, pluralForm?: string): string {
  return Math.abs(n) >= 2 ? pluralForm ?? singular.split(' ').map((w) => `${w}s`).join(' ') : singular;
}

/** Nombre et nom accordés : `count(2, 'tâche terminée')` donne « 2 tâches terminées ». */
export const count = (n: number, singular: string, pluralForm?: string): string => `${n} ${plural(n, singular, pluralForm)}`;

/** Espaces insécables du français : « mot », 25 %, « 8 h », et devant : ; ! ? */
export const typo = (s: string): string => s.replace(/« /g, '«\u00a0').replace(/ (?=[»%:;!?])/g, '\u00a0').replace(/(\d) (?=(?:h|min|km|€)(?![a-zà-ÿ]))/g, '$1\u00a0');

/** Nombre à la française, une décimale au plus. */
export const dec = (v: number): string => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
