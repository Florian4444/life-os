import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import { deleteJournal, saveHealth, saveJournal, saveMood } from '../src/db/repo';
import { wipeAll } from '../src/db/backup';
import { dayMood, withJournalMoods } from '../src/lib/mood';

const D = '2026-05-04';
const mood = async (d = D) => dayMood(await db.health.get(d), await db.journal.get(d));

describe('humeur du jour', () => {
  beforeEach(() => wipeAll());

  it('une seule valeur, sans créer de page de journal', async () => {
    await saveMood(D, 4);
    expect(await mood()).toBe(4);
    expect(await db.journal.count()).toBe(0);
    await saveJournal(D, { content: 'Belle journée' });
    expect(await mood()).toBe(4);
  });

  it('les humeurs notées autrefois dans le Journal restent visibles et intactes', async () => {
    await saveJournal(D, { mood: 2 });
    await saveHealth(D, { sleepHours: 7 });
    expect(await mood()).toBe(2);
    await saveJournal('2026-05-05', { mood: 5 });
    await saveHealth('2026-05-06', { mood: 3 });
    await saveJournal('2026-05-06', { mood: 1 });
    const all = withJournalMoods(await db.health.toArray(), await db.journal.toArray());
    expect(all.map((h) => [h.date, h.mood, h.sleepHours ?? null])).toEqual([[D, 2, 7], ['2026-05-05', 5, null], ['2026-05-06', 3, null]]);
    expect((await db.journal.get('2026-05-06'))?.mood).toBe(1);
    expect(await db.health.count()).toBe(2);
  });

  it('effacer ou changer l\'humeur ne fait pas réapparaître l\'ancienne', async () => {
    await saveJournal(D, { mood: 2, content: 'Texte' });
    await saveMood(D, 5);
    expect((await db.journal.get(D))?.mood).toBe(5);
    await saveMood(D, null);
    expect(await mood()).toBeNull();
    expect((await db.journal.get(D))?.content).toBe('Texte');
  });

  it('effacer une humeur absente ne crée aucune saisie', async () => {
    await saveMood(D, null);
    expect(await db.health.count()).toBe(0);
  });

  it('supprimer une page conserve l\'humeur du jour', async () => {
    await saveJournal(D, { mood: 2, content: 'Texte' });
    await deleteJournal(D);
    expect(await db.journal.count()).toBe(0);
    expect(await mood()).toBe(2);
    await saveJournal(D, { content: 'Autre', mood: 1 });
    await deleteJournal(D);
    expect(await mood()).toBe(2);
  });
});
