import type { DayKey, HealthEntry, JournalEntry } from '../db/schema';

/**
 * Humeur d'un jour : une seule valeur, enregistrée dans Santé depuis les deux pages.
 * Les humeurs notées autrefois dans le Journal servent pour les jours où Santé n'en a pas.
 */
export const dayMood = (health?: Pick<HealthEntry, 'mood'> | null, journal?: Pick<JournalEntry, 'mood'> | null): number | null =>
  health?.mood ?? journal?.mood ?? null;

/** Saisies de santé, dans l'ordre des jours, complétées par les humeurs notées seulement dans le Journal. */
export function withJournalMoods(health: HealthEntry[], journal: JournalEntry[]): HealthEntry[] {
  const by = new Map<DayKey, HealthEntry>(health.map((h) => [h.date, h]));
  for (const j of journal) {
    const h = by.get(j.date);
    if (j.mood != null && h?.mood == null) by.set(j.date, { ...(h ?? { date: j.date, updatedAt: j.updatedAt }), mood: j.mood });
  }
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}
