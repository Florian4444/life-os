import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';

export type WidgetId =
  | 'progress' | 'tasks' | 'goals' | 'habits' | 'wellbeing' | 'week' | 'streak' | 'journal' | 'coach' | 'events';

/** Trois tailles de carte sur une grille de 12 colonnes : petite (4), moyenne (6), grande (8). */
export type WidgetSize = 'S' | 'M' | 'L';

/** « progress » est le bloc « Votre journée » : toujours en tête et en pleine largeur. */
export const HERO: WidgetId = 'progress';

export const WIDGETS: { id: WidgetId; label: string; size: WidgetSize }[] = [
  { id: 'progress', label: 'Votre journée', size: 'L' },
  { id: 'tasks', label: 'À faire aujourd\'hui', size: 'L' },
  { id: 'habits', label: 'Habitudes du jour', size: 'S' },
  { id: 'goals', label: 'Objectifs', size: 'M' },
  { id: 'wellbeing', label: 'Sommeil et repas', size: 'M' },
  { id: 'week', label: 'Votre semaine', size: 'L' },
  { id: 'streak', label: 'Régularité', size: 'S' },
  { id: 'events', label: 'Événements à venir', size: 'S' },
  { id: 'journal', label: 'Journal', size: 'S' },
  { id: 'coach', label: 'Coach', size: 'S' },
];

const COLS: Record<WidgetSize, number> = { S: 4, M: 6, L: 8 };
/** Tablette : deux cartes par rangée, les grandes seules sur la leur. */
export const MID_COLS: Record<WidgetSize, number> = { S: 6, M: 6, L: 12 };

/**
 * Répartit les cartes en rangées pleines de 12 colonnes, dans l'ordre choisi, quels que soient
 * l'ordre et les cartes masquées : la grille n'a jamais de trou. Renvoie la largeur de chaque carte.
 */
export function packWidgets(ids: WidgetId[], cols: Record<WidgetSize, number> = COLS): Record<string, number> {
  const colsOf = (id: WidgetId) => cols[WIDGETS.find((w) => w.id === id)?.size ?? 'S'];
  const out: Record<string, number> = {};
  let row: WidgetId[] = [];
  let used = 0;
  const flush = () => {
    if (!row.length) return;
    // Rangée incomplète : ses cartes se partagent la place restante à parts égales.
    const even = 12 / row.length;
    for (const id of row) out[id] = used === 12 ? colsOf(id) : even;
    row = [];
    used = 0;
  };
  for (const id of ids) {
    if (used + colsOf(id) > 12) flush();
    row.push(id);
    used += colsOf(id);
    if (used === 12) flush();
  }
  flush();
  return out;
}

export type Theme = 'dark' | 'light' | 'sapin';

/** Thèmes, dans l'ordre où le bouton de la barre latérale les fait défiler. `bar` : couleur de la barre du navigateur. */
export const THEMES: { id: Theme; label: string; bar: string }[] = [
  { id: 'dark', label: 'Sombre', bar: '#090c15' },
  { id: 'light', label: 'Clair', bar: '#f4f5f9' },
  { id: 'sapin', label: 'Sapin', bar: '#113a2d' },
];
export const nextTheme = (t: Theme): Theme => THEMES[(THEMES.findIndex((x) => x.id === t) + 1) % THEMES.length].id;

export interface Prefs {
  name: string;
  onboarded: boolean;
  demo: boolean;
  theme: Theme;
  dayStart: string;
  dayEnd: string;
  goals: { sleep: number; activity: number };
  widgets: { id: WidgetId; visible: boolean }[];
  notifications: {
    enabled: boolean;
    planning: string | null; // rappel de planification du matin
    journal: string | null; // rappel du point du jour
    habits: boolean; // rappels définis sur chaque habitude
    tasks: boolean; // rappels définis sur chaque tâche ou événement
  };
  lock: { enabled: boolean; salt?: string; hash?: string; autoLockMin: number };
  lastBackupAt: number | null;
}

export const DEFAULT_PREFS: Prefs = {
  name: '',
  onboarded: false,
  demo: false,
  theme: 'dark',
  dayStart: '08:00',
  dayEnd: '20:00',
  goals: { sleep: 8, activity: 30 },
  widgets: WIDGETS.map((w) => ({ id: w.id, visible: true })),
  notifications: { enabled: false, planning: '08:30', journal: '21:30', habits: true, tasks: true },
  lock: { enabled: false, autoLockMin: 10 },
  lastBackupAt: null,
};

/** Fusionne les préférences enregistrées avec les valeurs par défaut (nouveaux widgets inclus). */
export function normalizePrefs(raw: Partial<Prefs> | undefined): Prefs {
  const p = { ...DEFAULT_PREFS, ...(raw ?? {}) } as Prefs;
  if (!THEMES.some((t) => t.id === p.theme)) p.theme = DEFAULT_PREFS.theme;
  p.goals = { ...DEFAULT_PREFS.goals, ...(raw?.goals ?? {}) };
  p.notifications = { ...DEFAULT_PREFS.notifications, ...(raw?.notifications ?? {}) };
  p.lock = { ...DEFAULT_PREFS.lock, ...(raw?.lock ?? {}) };
  const known = new Set(WIDGETS.map((w) => w.id));
  const saved = (raw?.widgets ?? []).filter((w) => known.has(w.id));
  const missing = WIDGETS.filter((w) => !saved.some((s) => s.id === w.id)).map((w) => ({ id: w.id, visible: true }));
  p.widgets = [...saved, ...missing];
  return p;
}

export async function getPrefs(): Promise<Prefs> {
  const row = await db.settings.get('prefs');
  return normalizePrefs(row?.value as Partial<Prefs> | undefined);
}

export async function setPrefs(patch: Partial<Prefs>): Promise<void> {
  const cur = await getPrefs();
  await db.settings.put({ key: 'prefs', value: { ...cur, ...patch } });
}

export function usePrefs(): Prefs | undefined {
  return useLiveQuery(async () => getPrefs(), []);
}
