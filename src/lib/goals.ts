import type { DayKey, Goal, Horizon } from '../db/schema';
import { daysBetween, fmtShort } from './dates';
import { count } from './text';

export function goalProgress(g: Pick<Goal, 'steps' | 'manualProgress' | 'status'>): number {
  if (g.status === 'done') return 100;
  if (g.steps.length) return Math.round((g.steps.filter((s) => s.done).length / g.steps.length) * 100);
  return Math.max(0, Math.min(100, Math.round(g.manualProgress || 0)));
}

export const HORIZONS: { id: Horizon; label: string; short: string }[] = [
  { id: 'day', label: 'Quotidien', short: 'Jour' },
  { id: 'week', label: 'Hebdomadaire', short: 'Semaine' },
  { id: 'month', label: 'Mensuel', short: 'Mois' },
  { id: 'year', label: 'Annuel', short: 'Année' },
];
export const horizonLabel = (h: Horizon) => HORIZONS.find((x) => x.id === h)?.label ?? h;

/** Échéance en clair : compte à rebours quand elle approche, date sinon. */
export function deadline(target: DayKey | null | undefined, today: DayKey): { text: string; tone: '' | 'warn' | 'crit' } | null {
  if (!target) return null;
  const left = daysBetween(today, target);
  if (left < 0) return { text: `En retard de ${count(-left, 'jour')}`, tone: 'crit' };
  if (left === 0) return { text: 'Échéance aujourd\'hui', tone: 'warn' };
  if (left === 1) return { text: 'Échéance demain', tone: 'warn' };
  if (left <= 30) return { text: `Dans ${left} jours`, tone: left <= 7 ? 'warn' : '' };
  return { text: `Le ${fmtShort(target)}${target.slice(0, 4) === today.slice(0, 4) ? '' : ` ${target.slice(0, 4)}`}`, tone: '' };
}
