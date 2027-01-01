import { describe, expect, it } from 'vitest';
import type { Task } from '../src/db/schema';
import { backupStatus } from '../src/db/backup';
import { nextAction } from '../src/lib/planner';
import { myceliumSteps } from '../src/lib/mycelium';
import { MID_COLS, THEMES, WIDGETS, nextTheme, normalizePrefs, packWidgets, type WidgetId } from '../src/lib/settings';
import { goalRateDisplay } from '../src/lib/stats';
import { count, plural } from '../src/lib/text';
import { parseTime } from '../src/lib/dates';

let n = 0;
const task = (p: Partial<Task>): Task => ({
  id: `t${n++}`, title: 'x', kind: 'task', date: '2026-12-20', start: null, duration: 30, priority: 'medium', area: 'work',
  done: false, order: n, createdAt: 0, updatedAt: 0, ...p,
});

describe('prochaine action', () => {
  const now = 10 * 60;
  it('ce qui est en cours passe avant tout', () => {
    const cur = task({ start: '09:45', duration: 30, priority: 'low' });
    expect(nextAction([task({ priority: 'high' }), cur], now)).toMatchObject({ task: { id: cur.id }, when: 'now', minutes: 15 });
  });
  it('puis ce qui commence dans l\'heure, puis le retard, puis le sans horaire, puis le reste', () => {
    const soon = task({ start: '10:30' });
    const late = task({ start: '08:00' });
    const free = task({});
    const later = task({ start: '18:00' });
    expect(nextAction([later, free, late, soon], now)?.task.id).toBe(soon.id);
    expect(nextAction([later, free, late], now)).toMatchObject({ task: { id: late.id }, when: 'late' });
    expect(nextAction([later, free], now)).toMatchObject({ task: { id: free.id }, when: 'free' });
    expect(nextAction([later], now)).toMatchObject({ task: { id: later.id }, when: 'later' });
  });
  it('ignore les tâches faites et les événements passés', () => {
    expect(nextAction([task({ done: true }), task({ kind: 'event', start: '08:00', duration: 60 })], now)).toBeNull();
  });
});

describe('grille du tableau de bord', () => {
  const rowsAreFull = (ids: WidgetId[]) => {
    for (const spans of [packWidgets(ids), packWidgets(ids, MID_COLS)]) {
      let used = 0;
      for (const id of ids) {
        expect([4, 6, 8, 12]).toContain(spans[id]);
        used += spans[id];
        expect(used).toBeLessThanOrEqual(12);
        if (used === 12) used = 0;
      }
      expect(used).toBe(0);
    }
  };
  it('n\'a jamais de trou, quels que soient l\'ordre et les cartes masquées', () => {
    const all = WIDGETS.map((w) => w.id).filter((id) => id !== 'progress');
    rowsAreFull(all);
    for (let i = 0; i < 400; i++) {
      const mixed = [...all].sort((a, b) => ((a.charCodeAt(0) * (i + 7) + a.length * i) % 13) - ((b.charCodeAt(0) * (i + 7) + b.length * i) % 13));
      rowsAreFull(mixed.filter((_, k) => (i >> (k % 9)) % 2 === 0));
    }
  });
  it('conserve la disposition déjà enregistrée', () => {
    const saved = [{ id: 'coach' as const, visible: true }, { id: 'tasks' as const, visible: false }];
    expect(normalizePrefs({ widgets: saved }).widgets.slice(0, 2)).toEqual(saved);
  });
});

describe('textes et chiffres', () => {
  it('accorde en français', () => {
    expect(count(0, 'jour')).toBe('0 jour');
    expect(count(1, 'tâche terminée')).toBe('1 tâche terminée');
    expect(count(2, 'tâche terminée')).toBe('2 tâches terminées');
    expect(plural(3, 'journal', 'journaux')).toBe('journaux');
  });
  it('masque un taux d\'objectifs calculé sur une base trop faible', () => {
    expect(goalRateDisplay({ rate: 1, done: 1, decided: 1 }).value).toBe('–');
    expect(goalRateDisplay({ rate: null, done: 0, decided: 0 }).value).toBe('–');
    expect(goalRateDisplay({ rate: 0.75, done: 3, decided: 4 })).toEqual({ value: '75 %', hint: '3 atteints sur 4 arrivés à terme' });
  });
  it('rappelle la sauvegarde au-delà de 7 jours', () => {
    const now = 1e12;
    expect(backupStatus(null, now)).toEqual({ days: null, due: true });
    expect(backupStatus(now - 2 * 86400000, now)).toEqual({ days: 2, due: false });
    expect(backupStatus(now - 9 * 86400000, now)).toEqual({ days: 9, due: true });
  });
  it('comprend les heures saisies au clavier', () => {
    expect(parseTime('9')).toBe('09:00');
    expect(parseTime('930')).toBe('09:30');
    expect(parseTime('9h05')).toBe('09:05');
    expect(parseTime('18:45')).toBe('18:45');
    expect(parseTime('25:00')).toBeNull();
    expect(parseTime('abc')).toBeNull();
  });
});

describe('thèmes', () => {
  it('fait défiler tous les thèmes puis revient au premier', () => {
    const seen = THEMES.reduce<string[]>((a) => [...a, nextTheme(a.at(-1) as 'dark')], ['dark']);
    expect(seen).toEqual(['dark', 'light', 'sapin', 'dark']);
  });
  it('garde le thème choisi, et revient au sombre si la valeur est inconnue', () => {
    expect(normalizePrefs({ theme: 'sapin' }).theme).toBe('sapin');
    expect(normalizePrefs({ theme: 'ocean' as 'dark' }).theme).toBe('dark');
  });
  it('allume le réseau au rythme des actions, et entièrement quand tout est fait', () => {
    const at = (done: number, total: number) => myceliumSteps(done, total, 17);
    expect([at(0, 0), at(0, 9), at(1, 9), at(4, 9), at(9, 9)]).toEqual([0, 0, 1, 7, 17]);
    expect([at(1, 40), at(39, 40), at(40, 40)]).toEqual([1, 16, 17]);
    // Jusqu'à 17 actions, chacune allume quelque chose de plus.
    for (let total = 1; total <= 17; total++) for (let d = 1; d <= total; d++) expect(at(d, total)).toBeGreaterThan(at(d - 1, total));
  });
});
