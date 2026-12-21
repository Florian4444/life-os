import type { Priority, Task } from '../db/schema';
import { toHHMM, toMinutes } from './dates';

// Planification de la journée : place les tâches sans horaire dans les créneaux libres,
// par ordre de priorité, sans jamais déplacer un événement ou une tâche déjà horodatée.

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export interface PlanOptions {
  dayStart: string; // HH:mm
  dayEnd: string; // HH:mm
  notBefore?: number; // minutes depuis minuit (ex. maintenant)
  buffer?: number; // minutes de respiration entre deux blocs
}

export interface Slot {
  start: number;
  end: number;
}

export function busySlots(tasks: Pick<Task, 'start' | 'duration'>[]): Slot[] {
  return tasks
    .filter((t) => t.start)
    .map((t) => ({ start: toMinutes(t.start!), end: toMinutes(t.start!) + Math.max(5, t.duration || 30) }))
    .sort((a, b) => a.start - b.start);
}

export function freeSlots(busy: Slot[], from: number, to: number): Slot[] {
  const out: Slot[] = [];
  let cursor = from;
  for (const b of busy) {
    if (b.end <= cursor) continue;
    if (b.start > cursor) out.push({ start: cursor, end: Math.min(b.start, to) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= to) break;
  }
  if (cursor < to) out.push({ start: cursor, end: to });
  return out.filter((s) => s.end - s.start >= 5);
}

/** Propose un horaire pour chaque tâche non faite et sans horaire. Renvoie id → HH:mm, et les tâches qui ne tiennent pas. */
export function planDay(tasks: Task[], opts: PlanOptions): { placed: Record<string, string>; overflow: string[] } {
  const buffer = opts.buffer ?? 10;
  const from = Math.max(toMinutes(opts.dayStart), roundUp(opts.notBefore ?? 0));
  const to = toMinutes(opts.dayEnd);
  const fixed = tasks.filter((t) => t.start && !(t.done && t.kind === 'task'));
  const busy = busySlots(fixed).map((s) => ({ start: s.start, end: s.end + buffer }));
  const pending = tasks
    .filter((t) => !t.start && !t.done && t.kind === 'task')
    .sort((a, b) => RANK[a.priority] - RANK[b.priority] || a.order - b.order);

  const placed: Record<string, string> = {};
  const overflow: string[] = [];
  let free = freeSlots(busy, from, to);
  for (const t of pending) {
    const need = Math.max(5, t.duration || 30);
    const slot = free.find((s) => s.end - s.start >= need);
    if (!slot) {
      overflow.push(t.id);
      continue;
    }
    placed[t.id] = toHHMM(slot.start);
    busy.push({ start: slot.start, end: slot.start + need + buffer });
    busy.sort((a, b) => a.start - b.start);
    free = freeSlots(busy, from, to);
  }
  return { placed, overflow };
}

function roundUp(min: number, step = 15): number {
  return Math.ceil(min / step) * step;
}

/** Minutes planifiées vs disponibles sur la journée (charge). */
export function dayLoad(tasks: Task[], dayStart: string, dayEnd: string): { planned: number; available: number } {
  const planned = tasks.filter((t) => !t.done || t.kind === 'event').reduce((s, t) => s + (t.duration || 0), 0);
  return { planned, available: toMinutes(dayEnd) - toMinutes(dayStart) };
}

/** Chevauchements entre éléments horodatés (pour avertir l'utilisateur). */
export function overlaps(tasks: Task[]): [string, string][] {
  const timed = tasks.filter((t) => t.start).sort((a, b) => a.start!.localeCompare(b.start!));
  const out: [string, string][] = [];
  for (let i = 0; i < timed.length; i++) {
    const endI = toMinutes(timed[i].start!) + (timed[i].duration || 30);
    for (let j = i + 1; j < timed.length; j++) {
      if (toMinutes(timed[j].start!) >= endI) break;
      out.push([timed[i].id, timed[j].id]);
    }
  }
  return out;
}

export interface NextAction {
  task: Task;
  when: 'now' | 'soon' | 'late' | 'free' | 'later'; // pourquoi cette action est proposée
  minutes: number; // écart avec maintenant, en minutes (0 si sans horaire)
}

const SOON = 60;

/**
 * Prochaine action de la journée, avec une règle simple et toujours expliquée à l'écran :
 * ce qui est en cours, puis ce qui commence dans l'heure, puis ce qui aurait dû être fait,
 * puis les tâches sans horaire (priorité, puis ordre choisi), et enfin ce qui vient plus tard.
 */
export function nextAction(tasks: Task[], now: number): NextAction | null {
  const open = tasks.filter((t) => (t.kind === 'task' ? !t.done : !!t.start && toMinutes(t.start) + t.duration > now));
  const timed = open.filter((t) => t.start).map((t) => ({ t, at: toMinutes(t.start!) })).sort((a, b) => a.at - b.at);
  const current = timed.find(({ t, at }) => at <= now && at + Math.max(5, t.duration) > now);
  if (current) return { task: current.t, when: 'now', minutes: now - current.at };
  const soon = timed.find(({ at }) => at > now && at - now <= SOON);
  if (soon) return { task: soon.t, when: 'soon', minutes: soon.at - now };
  const late = timed.filter(({ at }) => at <= now).sort((a, b) => RANK[a.t.priority] - RANK[b.t.priority] || a.at - b.at)[0];
  if (late) return { task: late.t, when: 'late', minutes: now - late.at };
  const free = open.filter((t) => !t.start).sort((a, b) => RANK[a.priority] - RANK[b.priority] || a.order - b.order)[0];
  if (free) return { task: free, when: 'free', minutes: 0 };
  const later = timed.find(({ at }) => at > now);
  return later ? { task: later.t, when: 'later', minutes: later.at - now } : null;
}
