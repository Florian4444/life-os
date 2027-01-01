// Modèle de données du Life OS. Toutes les dates « jour » sont des clés locales AAAA-MM-JJ,
// tous les horodatages sont des millisecondes epoch. Rien ne quitte l'appareil, sauf copie chiffrée si la synchronisation est activée.

export type ID = string;
export type DayKey = string; // AAAA-MM-JJ, heure locale

// Identifiants enregistrés avec les données : ils ne changent jamais, seuls les noms affichés (lib/areas.ts) évoluent.
export type AreaId = 'health' | 'work' | 'learning' | 'relations' | 'finance' | 'personal' | 'renovation';
export type Priority = 'high' | 'medium' | 'low';

export interface Task {
  id: ID;
  title: string;
  kind: 'task' | 'event'; // un événement est un moment important à heure fixe
  date: DayKey | null; // null = boîte de réception (non planifiée)
  start: string | null; // HH:mm
  duration: number; // minutes
  priority: Priority;
  area: AreaId;
  goalId?: ID | null;
  notes?: string;
  done: boolean;
  doneAt?: number | null;
  order: number;
  reminder?: number | null; // minutes avant le début
  createdAt: number;
  updatedAt: number;
}

export type Horizon = 'day' | 'week' | 'month' | 'year';

export interface GoalStep {
  id: ID;
  title: string;
  done: boolean;
  doneAt?: number | null;
}

export interface Goal {
  id: ID;
  title: string;
  description?: string;
  area: AreaId;
  scope: 'personal' | 'professional';
  horizon: Horizon;
  targetDate?: DayKey | null;
  status: 'active' | 'done' | 'archived';
  pinned: boolean; // objectif prioritaire (affiché sur le dashboard)
  steps: GoalStep[];
  manualProgress: number; // 0-100, utilisé seulement sans étapes
  createdAt: number;
  updatedAt: number;
  completedAt?: number | null;
}

export type HabitFrequency =
  | { type: 'daily' }
  | { type: 'weekdays'; days: number[] } // 1 = lundi … 7 = dimanche (ISO)
  | { type: 'weekly'; times: number }; // n fois par semaine, jours libres

export interface Habit {
  id: ID;
  name: string;
  icon: string; // emoji
  area: AreaId;
  frequency: HabitFrequency;
  reminderTime?: string | null; // HH:mm
  archived: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface HabitLog {
  id: string; // `${habitId}|${date}`
  habitId: ID;
  date: DayKey;
  done: boolean;
  at: number;
}

export interface HealthEntry {
  date: DayKey; // clé primaire : une saisie par jour
  sleepHours?: number | null;
  sleepQuality?: number | null; // 1-5
  activityMinutes?: number | null;
  activityType?: string | null;
  waterGlasses?: number | null; // verres de 25 cl ; n'est plus saisi, les anciennes valeurs restent dans l'export
  mealQuality?: number | null; // 1-5
  energy?: number | null; // 1-5
  mood?: number | null; // 1-5
  note?: string;
  updatedAt: number;
}

export interface TimeLog {
  id: ID;
  date: DayKey;
  area: AreaId;
  label: string;
  minutes: number;
  createdAt: number;
}

export interface Book {
  id: ID;
  title: string;
  author?: string;
  status: 'toread' | 'reading' | 'done';
  pages?: number | null;
  currentPage?: number | null;
  rating?: number | null; // 1-5
  startedAt?: DayKey | null;
  finishedAt?: DayKey | null;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Learning {
  id: ID;
  title: string;
  provider?: string;
  status: 'planned' | 'inprogress' | 'done';
  progress: number; // 0-100
  startedAt?: DayKey | null;
  finishedAt?: DayKey | null;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Skill {
  id: ID;
  name: string;
  area: AreaId;
  level: number; // 1-5
  target: number; // 1-5
  history: { date: DayKey; level: number }[];
  createdAt: number;
  updatedAt: number;
}

export type NoteKind = 'note' | 'idea' | 'reflection';

export interface Note {
  id: ID;
  kind: NoteKind;
  title: string;
  body: string;
  tags: string[];
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface JournalEntry {
  date: DayKey; // clé primaire
  content: string;
  wins: string;
  lessons: string;
  gratitude: string;
  tomorrow: string;
  mood?: number | null; // 1-5
  rating?: number | null; // note de la journée 1-5
  updatedAt: number;
}

export interface WeeklyReview {
  week: string; // lundi de la semaine, AAAA-MM-JJ
  answers: Record<string, string>;
  snapshot: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

/** Anniversaire d'un proche, une ligne de la table des réglages (clé `birthday:…`). */
export interface Birthday {
  id: ID;
  name: string;
  date: string; // MM-JJ : il revient chaque année
  year: number | null; // année de naissance, si elle est connue
  note: string;
  createdAt: number;
  updatedAt: number;
}

/** Ville visitée, une ligne de la table des réglages (clé `city:PAYS:nom`). */
export interface City {
  country: string; // code du pays
  name: string;
  addedAt: number;
}

export interface HistoryEvent {
  id?: number;
  at: number;
  entity: 'task' | 'goal' | 'habit' | 'book' | 'learning' | 'skill' | 'note' | 'journal' | 'health' | 'review' | 'country' | 'document' | 'birthday' | 'city' | 'data';
  entityId?: string;
  action: 'create' | 'update' | 'complete' | 'reopen' | 'delete' | 'import' | 'reset';
  label: string;
}

export interface SettingRow {
  key: string;
  value: unknown;
}
