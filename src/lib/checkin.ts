import type { HealthEntry, JournalEntry } from '../db/schema';
import { journalText } from './journal';
import { dayMood } from './mood';

/** Ce qui se note chaque jour, dans l'ordre de l'écran « Point du jour ». Zéro est une réponse, vide n'en est pas une. */
export function checkinLeft(health?: HealthEntry | null, journal?: JournalEntry | null): string[] {
  return ([
    ['sommeil', health?.sleepHours],
    ['énergie', health?.energy],
    ['humeur', dayMood(health, journal)],
    ['repas', health?.mealQuality],
    ['activité', health?.activityMinutes],
    ['quelques mots', journal && journalText(journal) ? 1 : null],
  ] as const).filter(([, v]) => v == null).map(([k]) => k);
}

export const CHECKIN_ITEMS = 6;
