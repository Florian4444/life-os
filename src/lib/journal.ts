import type { DayKey, JournalEntry, Task } from '../db/schema';
import { toMinutes } from './dates';

const RANK = { high: 0, medium: 1, low: 2 };

/**
 * Amorces d'écriture : des débuts de phrase, d'abord tirés de ce qui s'est réellement passé ce jour-là
 * (tâche terminée la plus importante, événement passé), puis quelques débuts neutres.
 */
export function journalStarters(date: DayKey, tasks: Task[], today: DayKey, now: number): string[] {
  const day = tasks.filter((t) => t.date === date);
  const done = day.filter((t) => t.kind === 'task' && t.done).sort((a, b) => RANK[a.priority] - RANK[b.priority] || b.duration - a.duration)[0];
  const event = day.filter((t) => t.kind === 'event' && (date < today || (t.start && toMinutes(t.start) + t.duration <= now)))[0];
  return [
    done && `J'ai terminé « ${done.title} » et `,
    event && `« ${event.title} », c'était `,
    date === today ? 'Ce qui m\'a marqué aujourd\'hui, c\'est ' : 'Ce qui m\'a marqué ce jour-là, c\'est ',
    'Je me sens ',
    'Ce qui m\'a pesé, c\'est ',
    'Demain, j\'aimerais ',
  ].filter((x): x is string => !!x).slice(0, 5);
}

/** Ajoute une amorce au texte, sur un nouveau paragraphe s'il y en a déjà un. */
export const withStarter = (text: string, starter: string): string => (text.trim() ? `${text.trimEnd()}\n\n${starter}` : starter);

export const journalText = (j: JournalEntry): string => [j.content, j.wins, j.lessons, j.gratitude, j.tomorrow].filter((x) => x?.trim()).join(' · ');
