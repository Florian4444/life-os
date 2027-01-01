import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { db } from '../db/db';
import { getBirthdays } from '../db/repo';
import type { Snapshot } from './stats';
import type { Birthday, Task } from '../db/schema';
import { nowMinutes, todayKey } from './dates';

/** Instantané réactif de toutes les données utiles aux statistiques et au coach. */
export function useSnapshot(): Snapshot | undefined {
  return useLiveQuery(async () => {
    const [tasks, goals, habits, habitLogs, health, timeLogs, journal] = await Promise.all([
      db.tasks.toArray(), db.goals.toArray(), db.habits.toArray(), db.habitLogs.toArray(),
      db.health.toArray(), db.timeLogs.toArray(), db.journal.toArray(),
    ]);
    return { tasks, goals, habits, habitLogs, health, timeLogs, journal };
  }, []);
}

export const useBirthdays = (): Birthday[] | undefined => useLiveQuery(getBirthdays, []);

/** Clé du jour courant, mise à jour au passage de minuit. */
export function useToday(): string {
  const [k, setK] = useState(todayKey());
  useEffect(() => {
    const id = setInterval(() => setK(todayKey()), 30000);
    return () => clearInterval(id);
  }, []);
  return k;
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

export const useIsMobile = () => useMediaQuery('(max-width: 760px)');

/** Minutes depuis minuit, rafraîchies régulièrement. */
export function useNow(): number {
  const [m, setM] = useState(nowMinutes);
  useEffect(() => {
    const id = setInterval(() => setM(nowMinutes()), 20000);
    return () => clearInterval(id);
  }, []);
  return m;
}

const LINGER = 900;

/**
 * Tâches qui viennent d'être cochées : elles restent un instant dans leur liste, le temps du retour visuel.
 * L'écriture en base, elle, est immédiate.
 */
export function useJustDone(tasks: Task[] | undefined): Set<string> {
  const before = useRef(new Map<string, boolean>());
  const just = useRef(new Set<string>());
  const [, refresh] = useState(0);
  if (tasks) {
    for (const t of tasks) {
      if (t.done && before.current.get(t.id) === false) just.current.add(t.id);
      if (!t.done) just.current.delete(t.id);
    }
    before.current = new Map(tasks.map((t) => [t.id, t.done]));
  }
  const key = [...just.current].join();
  useEffect(() => {
    if (!key) return;
    const id = setTimeout(() => { just.current = new Set(); refresh((x) => x + 1); }, LINGER);
    return () => clearTimeout(id);
  }, [key]);
  return just.current;
}

/** Largeur réelle d'un élément : les graphiques se dessinent à l'échelle 1, textes lisibles compris. */
export function useWidth<T extends HTMLElement>(initial: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => { const x = Math.round(el.clientWidth); if (x > 0) setW(x); };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
