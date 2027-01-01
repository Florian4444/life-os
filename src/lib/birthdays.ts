import type { Birthday, DayKey } from '../db/schema';
import { daysBetween } from './dates';
import { count } from './text';

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Nombre de jours du mois (1 à 12). Sans année connue, février en compte 29. */
export const monthDays = (month: number, year?: number | null): number =>
  month === 2 ? (!year || leap(year) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;

/** Le jour où il se fête cette année-là : un 29 février se fête le 28 les années ordinaires. */
export const birthdayIn = (b: Pick<Birthday, 'date'>, year: number): DayKey =>
  `${year}-${b.date === '02-29' && !leap(year) ? '02-28' : b.date}`;

/** Une date de fête, avec l'âge atteint ce jour-là (`null` si l'année de naissance n'est pas connue). */
export interface Occurrence { birthday: Birthday; date: DayKey; age: number | null }

const occurrence = (b: Birthday, year: number): Occurrence => ({ birthday: b, date: birthdayIn(b, year), age: b.year ? year - b.year : null });
const byDate = (a: Occurrence, b: Occurrence) => a.date.localeCompare(b.date) || a.birthday.name.localeCompare(b.birthday.name, 'fr');

/** Tous les anniversaires entre deux jours inclus, dans l'ordre ; aucun avant la naissance. */
export function birthdaysBetween(list: Birthday[], from: DayKey, to: DayKey): Occurrence[] {
  const out: Occurrence[] = [];
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
    for (const b of list) {
      const o = occurrence(b, y);
      if (o.date >= from && o.date <= to && (o.age === null || o.age > 0)) out.push(o);
    }
  }
  return out.sort(byDate);
}

/** Le prochain anniversaire de chacun, aujourd'hui compris, du plus proche au plus lointain. */
export function upcoming(list: Birthday[], today: DayKey): Occurrence[] {
  const year = +today.slice(0, 4);
  return list.map((b) => {
    const o = occurrence(b, year);
    return o.date < today || o.age === 0 ? occurrence(b, year + 1) : o;
  }).sort(byDate);
}

export const ageLabel = (age: number | null): string | null => (age === null ? null : count(age, 'an'));

export function inDays(date: DayKey, today: DayKey): string {
  const n = daysBetween(today, date);
  return n === 0 ? 'aujourd\'hui' : n === 1 ? 'demain' : n < 0 ? `il y a ${count(-n, 'jour')}` : `dans ${count(n, 'jour')}`;
}

/** Ce qui empêche d'enregistrer l'année saisie, ou `null` si tout va bien. L'année est facultative. */
export function yearError(raw: string, date: string, today: DayKey): string | null {
  const y = raw.trim();
  if (!y) return null;
  if (!/^\d{4}$/.test(y) || +y < 1900) return 'Écrivez l\'année en quatre chiffres, à partir de 1900.';
  if (date === '02-29' && !leap(+y)) return `Il n'y a pas eu de 29 février en ${y}.`;
  return `${y}-${date}` > today ? 'Cette date de naissance n\'est pas encore passée.' : null;
}
