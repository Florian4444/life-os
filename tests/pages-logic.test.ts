import { describe, expect, it } from 'vitest';
import type { Task } from '../src/db/schema';
import { deadline } from '../src/lib/goals';
import { frequencyLabel, streakUnit } from '../src/lib/habits';
import { journalStarters, withStarter } from '../src/lib/journal';
import { typo } from '../src/lib/text';

const task = (p: Partial<Task>): Task => ({
  id: 'x', title: 'T', notes: '', kind: 'task', date: '2026-12-21', start: null, duration: 30, priority: 'medium', area: 'work',
  done: false, doneAt: null, goalId: null, order: 0, createdAt: 0, updatedAt: 0, ...p,
} as Task);

describe('amorces du journal', () => {
  const D = '2026-12-21';
  it('ne citent rien quand il ne s\'est rien passé', () => {
    const s = journalStarters(D, [], D, 600);
    expect(s.length).toBeGreaterThan(2);
    expect(s.join()).not.toContain('«');
  });
  it('citent la tâche terminée la plus importante du jour, jamais une tâche à faire ou d\'un autre jour', () => {
    const s = journalStarters(D, [
      task({ title: 'Petite', done: true, priority: 'low' }), task({ title: 'Grande', done: true, priority: 'high' }),
      task({ title: 'Pas faite', priority: 'high' }), task({ title: 'Hier', done: true, priority: 'high', date: '2026-12-20', duration: 90 }),
    ], D, 600);
    expect(s[0]).toBe('J\'ai terminé « Grande » et ');
    expect(s.join()).not.toMatch(/Petite|Pas faite|Hier/);
  });
  it('n\'évoquent un événement qu\'une fois passé', () => {
    const e = [task({ kind: 'event', title: 'Dîner', start: '20:00', duration: 60 })];
    expect(journalStarters(D, e, D, 10 * 60).join()).not.toContain('Dîner');
    expect(journalStarters(D, e, D, 21 * 60 + 30).join()).toContain('Dîner');
    expect(journalStarters(D, e, '2026-12-22', 0).join()).toContain('Dîner');
  });
  it('s\'ajoutent sans toucher au texte déjà écrit', () => {
    expect(withStarter('', 'Je me sens ')).toBe('Je me sens ');
    expect(withStarter('Déjà écrit. ', 'Je me sens ')).toBe('Déjà écrit.\n\nJe me sens ');
  });
});

describe('échéance d\'un objectif', () => {
  const T = '2026-12-21';
  it('se dit en clair et s\'accorde', () => {
    expect(deadline(null, T)).toBeNull();
    expect(deadline('2026-12-20', T)?.text).toBe('En retard de 1 jour');
    expect(deadline('2026-12-18', T)).toEqual({ text: 'En retard de 3 jours', tone: 'crit' });
    expect(deadline(T, T)?.text).toBe('Échéance aujourd\'hui');
    expect(deadline('2026-12-22', T)?.text).toBe('Échéance demain');
    expect(deadline('2026-12-31', T)).toEqual({ text: 'Dans 10 jours', tone: '' });
    expect(deadline('2027-04-20', T)?.text).toBe('Le 20 avr. 2027');
  });
});

describe('textes', () => {
  it('décrit la fréquence sans abréger un jour seul', () => {
    expect(frequencyLabel({ frequency: { type: 'weekdays', days: [7] } })).toBe('Le dimanche');
    expect(frequencyLabel({ frequency: { type: 'weekdays', days: [5, 1] } })).toBe('Lun, ven');
    expect(frequencyLabel({ frequency: { type: 'weekly', times: 3 } })).toBe('3 fois par semaine');
  });
  it('nomme ce que compte une série', () => {
    expect(streakUnit({ frequency: { type: 'daily' } }, 1)).toBe('jour');
    expect(streakUnit({ frequency: { type: 'weekdays', days: [7] } }, 5)).toBe('semaines');
    expect(streakUnit({ frequency: { type: 'weekdays', days: [1, 5] } }, 5)).toBe('fois');
    expect(streakUnit({ frequency: { type: 'weekly', times: 3 } }, 2)).toBe('semaines');
  });
  it('garde les nombres et leur unité ensemble', () => {
    expect(typo('« Lire » : 25 % après 8 h')).toBe('«\u00a0Lire\u00a0»\u00a0: 25\u00a0% après 8\u00a0h');
    expect(typo('3 habitudes')).toBe('3 habitudes');
  });
});
