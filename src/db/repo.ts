import { db } from './db';
import type {
  Birthday, Book, City, DayKey, Goal, GoalStep, Habit, HealthEntry, HistoryEvent, JournalEntry, Learning, Note,
  Skill, Task, TimeLog, WeeklyReview,
} from './schema';
import { isBlank, type Doc } from '../lib/docs';
import { uid } from '../lib/id';
import { plain } from '../lib/countries';
import { cap, todayKey } from '../lib/dates';

// Toutes les écritures passent par ici : horodatage, cohérence et journal d'historique au même endroit.

const now = () => Date.now();

export async function log(e: Omit<HistoryEvent, 'id' | 'at'>): Promise<void> {
  await db.history.add({ ...e, at: now() });
}

/* ---------- Documents ---------- */

// Une ligne de la table des réglages par document : ils suivent donc les sauvegardes sans changer la base.
const DOC_KEY = 'doc:';

export async function getDocs(): Promise<Doc[]> {
  const rows = await db.settings.where('key').startsWith(DOC_KEY).toArray();
  return rows.map((r) => r.value as Doc).sort((a, b) => b.updatedAt - a.updatedAt);
}

export const getDoc = async (id: string): Promise<Doc | undefined> => (await db.settings.get(DOC_KEY + id))?.value as Doc | undefined;

/** Un document encore vide n'est pas créé. */
export async function saveDoc(doc: Doc): Promise<void> {
  await db.transaction('rw', [db.settings, db.history], async () => {
    const cur = await getDoc(doc.id);
    if (!cur && isBlank(doc)) return;
    await db.settings.put({ key: DOC_KEY + doc.id, value: { ...doc, createdAt: cur?.createdAt || doc.createdAt || now(), updatedAt: now() } satisfies Doc });
    if (!cur) await log({ entity: 'document', entityId: doc.id, action: 'create', label: doc.title.trim() || 'Document sans titre' });
  });
}

export async function deleteDoc(doc: Doc): Promise<void> {
  await db.transaction('rw', [db.settings, db.history], async () => {
    await db.settings.bulkDelete([DOC_KEY + doc.id, COVER_KEY + doc.id]);
    await log({ entity: 'document', entityId: doc.id, action: 'delete', label: doc.title.trim() || 'Document sans titre' });
  });
}

/* ---------- Photos des projets ---------- */

// À part du document : elles ne sont pas réécrites à chaque lettre tapée, et suivent aussi les sauvegardes.
const COVER_KEY = 'cover:';

export async function getCovers(): Promise<Record<string, string>> {
  const rows = await db.settings.where('key').startsWith(COVER_KEY).toArray();
  return Object.fromEntries(rows.map((r) => [r.key.slice(COVER_KEY.length), r.value as string]));
}

export async function setCover(docId: string, src: string | undefined): Promise<void> {
  if (src) await db.settings.put({ key: COVER_KEY + docId, value: src });
  else await db.settings.delete(COVER_KEY + docId);
}

/* ---------- Anniversaires ---------- */

// Une ligne de la table des réglages par personne, comme les documents : sauvegardes et synchronisation les suivent.
const BIRTHDAY_KEY = 'birthday:';

export async function getBirthdays(): Promise<Birthday[]> {
  return (await db.settings.where('key').startsWith(BIRTHDAY_KEY).toArray()).map((r) => r.value as Birthday);
}

export async function saveBirthday(b: Omit<Birthday, 'createdAt' | 'updatedAt'> & { createdAt?: number }): Promise<void> {
  await db.transaction('rw', [db.settings, db.history], async () => {
    const cur = (await db.settings.get(BIRTHDAY_KEY + b.id))?.value as Birthday | undefined;
    await db.settings.put({ key: BIRTHDAY_KEY + b.id, value: { ...b, createdAt: cur?.createdAt ?? b.createdAt ?? now(), updatedAt: now() } satisfies Birthday });
    if (!cur) await log({ entity: 'birthday', entityId: b.id, action: 'create', label: b.name });
  });
}

export async function deleteBirthday(b: Birthday): Promise<void> {
  await db.transaction('rw', [db.settings, db.history], async () => {
    await db.settings.delete(BIRTHDAY_KEY + b.id);
    await log({ entity: 'birthday', entityId: b.id, action: 'delete', label: b.name });
  });
}

/* ---------- Pays visités ---------- */

// Une seule ligne de la table des réglages : code du pays → date de l'ajout. Elle suit donc les sauvegardes sans changer la base.
export const TRAVEL_KEY = 'travel';
export type Visited = Record<string, number>;

export async function getVisited(): Promise<Visited> {
  const v = (await db.settings.get(TRAVEL_KEY))?.value as { visited?: Visited } | undefined;
  return v?.visited ?? {};
}

export async function setVisited(country: { code: string; name: string }, on: boolean): Promise<void> {
  await db.transaction('rw', [db.settings, db.history], async () => {
    const visited = { ...(await getVisited()) };
    if (country.code in visited === on) return;
    if (on) visited[country.code] = now(); else delete visited[country.code];
    await db.settings.put({ key: TRAVEL_KEY, value: { visited } });
    await log({ entity: 'country', entityId: country.code, action: on ? 'create' : 'delete', label: country.name });
  });
}

// Une ligne par ville, nommée d'après elle : pas de doublon, et deux appareils peuvent en ajouter chacun de leur côté.
// Décocher un pays garde ses villes : elles reviennent si on le recoche.
const CITY_KEY = 'city:';
const cityKey = (c: Pick<City, 'country' | 'name'>) => `${CITY_KEY}${c.country}:${plain(c.name) || c.name}`;

/** Toutes les villes notées, par ordre alphabétique. */
export async function getCities(): Promise<City[]> {
  return (await db.settings.where('key').startsWith(CITY_KEY).toArray()).map((r) => r.value as City).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** Ajoute une ou plusieurs villes séparées par des virgules ; rend le nombre de nouvelles. */
export async function addCities(country: { code: string }, text: string): Promise<number> {
  return db.transaction('rw', [db.settings, db.history], async () => {
    let added = 0;
    for (const raw of text.split(/[,;\n]/)) {
      const name = cap(raw.trim().replace(/\s+/g, ' '));
      const key = cityKey({ country: country.code, name });
      if (!name || await db.settings.get(key)) continue;
      await db.settings.put({ key, value: { country: country.code, name, addedAt: now() } satisfies City });
      await log({ entity: 'city', entityId: key, action: 'create', label: name });
      added++;
    }
    return added;
  });
}

export async function removeCity(c: City): Promise<void> {
  await db.transaction('rw', [db.settings, db.history], async () => {
    await db.settings.delete(cityKey(c));
    await log({ entity: 'city', entityId: cityKey(c), action: 'delete', label: c.name });
  });
}

/** Annule un retrait. */
export async function restoreCity(c: City): Promise<void> {
  await db.transaction('rw', [db.settings, db.history], async () => {
    await db.settings.put({ key: cityKey(c), value: c });
    await log({ entity: 'city', entityId: cityKey(c), action: 'create', label: c.name });
  });
}

/* ---------- Tâches et événements ---------- */

export async function createTask(p: Partial<Task> & { title: string }): Promise<string> {
  const date = p.date === undefined ? todayKey() : p.date;
  const max = await db.tasks.where('date').equals(date ?? '').count();
  const t: Task = {
    id: uid(), kind: 'task', start: null, duration: 30, priority: 'medium', area: 'personal',
    done: false, doneAt: null, order: max, reminder: null, goalId: null, notes: '',
    createdAt: now(), updatedAt: now(), ...p, date,
  };
  await db.tasks.add(t);
  await log({ entity: 'task', entityId: t.id, action: 'create', label: t.title });
  return t.id;
}

export async function updateTask(id: string, patch: Partial<Task>): Promise<void> {
  await db.tasks.update(id, { ...patch, updatedAt: now() });
}

export async function toggleTask(t: Task): Promise<void> {
  const done = !t.done;
  await db.tasks.update(t.id, { done, doneAt: done ? now() : null, updatedAt: now() });
  await log({ entity: 'task', entityId: t.id, action: done ? 'complete' : 'reopen', label: t.title });
}

export async function deleteTask(t: Task): Promise<void> {
  await db.tasks.delete(t.id);
  await log({ entity: 'task', entityId: t.id, action: 'delete', label: t.title });
}

export async function reorderTasks(ids: string[]): Promise<void> {
  await db.transaction('rw', db.tasks, async () => {
    for (let i = 0; i < ids.length; i++) await db.tasks.update(ids[i], { order: i });
  });
}

/* ---------- Objectifs ---------- */

export async function createGoal(p: Partial<Goal> & { title: string }): Promise<string> {
  const g: Goal = {
    id: uid(), area: 'personal', scope: 'personal', horizon: 'month', status: 'active', pinned: false,
    steps: [], manualProgress: 0, targetDate: null, description: '', createdAt: now(), updatedAt: now(),
    completedAt: null, ...p,
  };
  await db.goals.add(g);
  await log({ entity: 'goal', entityId: g.id, action: 'create', label: g.title });
  return g.id;
}

export async function updateGoal(id: string, patch: Partial<Goal>): Promise<void> {
  await db.goals.update(id, { ...patch, updatedAt: now() });
}

export async function setGoalStatus(g: Goal, status: Goal['status']): Promise<void> {
  await db.goals.update(g.id, { status, completedAt: status === 'done' ? now() : null, updatedAt: now() });
  await log({
    entity: 'goal', entityId: g.id, action: status === 'done' ? 'complete' : status === 'active' ? 'reopen' : 'update',
    label: status === 'archived' ? `${g.title} (archivé)` : g.title,
  });
}

export async function toggleStep(g: Goal, stepId: string): Promise<void> {
  const steps: GoalStep[] = g.steps.map((s) =>
    s.id === stepId ? { ...s, done: !s.done, doneAt: !s.done ? now() : null } : s);
  const step = steps.find((s) => s.id === stepId);
  await db.goals.update(g.id, { steps, updatedAt: now() });
  if (step?.done) await log({ entity: 'goal', entityId: g.id, action: 'update', label: `${g.title} · étape « ${step.title} » franchie` });
}

export async function deleteGoal(g: Goal): Promise<void> {
  await db.transaction('rw', [db.goals, db.tasks, db.history], async () => {
    await db.goals.delete(g.id);
    await db.tasks.where('goalId').equals(g.id).modify({ goalId: null });
    await log({ entity: 'goal', entityId: g.id, action: 'delete', label: g.title });
  });
}

/* ---------- Habitudes ---------- */

export async function createHabit(p: Partial<Habit> & { name: string }): Promise<string> {
  const order = await db.habits.count();
  const h: Habit = {
    id: uid(), icon: '✨', area: 'personal', frequency: { type: 'daily' }, reminderTime: null, archived: false,
    order, createdAt: now(), updatedAt: now(), ...p,
  };
  await db.habits.add(h);
  await log({ entity: 'habit', entityId: h.id, action: 'create', label: h.name });
  return h.id;
}

export async function updateHabit(id: string, patch: Partial<Habit>): Promise<void> {
  await db.habits.update(id, { ...patch, updatedAt: now() });
}

export async function toggleHabit(h: Habit, date: DayKey): Promise<void> {
  const id = `${h.id}|${date}`;
  const cur = await db.habitLogs.get(id);
  if (cur?.done) await db.habitLogs.delete(id);
  else {
    await db.habitLogs.put({ id, habitId: h.id, date, done: true, at: now() });
    await log({ entity: 'habit', entityId: h.id, action: 'complete', label: h.name });
  }
}

export async function deleteHabit(h: Habit): Promise<void> {
  await db.transaction('rw', [db.habits, db.habitLogs, db.history], async () => {
    await db.habits.delete(h.id);
    await db.habitLogs.where('habitId').equals(h.id).delete();
    await log({ entity: 'habit', entityId: h.id, action: 'delete', label: h.name });
  });
}

/* ---------- Santé, énergie, temps ---------- */

export async function saveHealth(date: DayKey, patch: Partial<HealthEntry>): Promise<void> {
  await db.transaction('rw', db.health, async () => {
    const cur = await db.health.get(date);
    await db.health.put({ ...(cur ?? { date }), ...patch, date, updatedAt: now() });
  });
}

/**
 * Humeur du jour, la même dans Santé et dans le Journal : elle s'enregistre dans Santé.
 * Une humeur notée autrefois dans le Journal suit le changement, sinon elle réapparaîtrait en effaçant celle de Santé.
 */
export async function saveMood(date: DayKey, mood: number | null): Promise<void> {
  await db.transaction('rw', [db.health, db.journal], async () => {
    const page = await db.journal.get(date);
    if (page?.mood != null) await db.journal.update(date, { mood });
    if (mood !== null || (await db.health.get(date))) await saveHealth(date, { mood });
  });
}

export async function addTimeLog(p: Omit<TimeLog, 'id' | 'createdAt'>): Promise<void> {
  await db.timeLogs.add({ ...p, id: uid(), createdAt: now() });
}

export async function deleteTimeLog(id: string): Promise<void> {
  await db.timeLogs.delete(id);
}

/* ---------- Développement personnel ---------- */

export async function saveBook(p: Partial<Book> & { title: string }, id?: string): Promise<void> {
  if (id) {
    const prev = await db.books.get(id);
    await db.books.update(id, { ...p, updatedAt: now() });
    if (prev && prev.status !== 'done' && p.status === 'done') await log({ entity: 'book', entityId: id, action: 'complete', label: p.title });
    return;
  }
  const b: Book = { id: uid(), status: 'toread', createdAt: now(), updatedAt: now(), ...p };
  await db.books.add(b);
  await log({ entity: 'book', entityId: b.id, action: b.status === 'done' ? 'complete' : 'create', label: b.title });
}

export async function deleteBook(b: Book): Promise<void> {
  await db.books.delete(b.id);
  await log({ entity: 'book', entityId: b.id, action: 'delete', label: b.title });
}

export async function saveLearning(p: Partial<Learning> & { title: string }, id?: string): Promise<void> {
  if (id) {
    const prev = await db.learnings.get(id);
    await db.learnings.update(id, { ...p, updatedAt: now() });
    if (prev && prev.status !== 'done' && p.status === 'done') await log({ entity: 'learning', entityId: id, action: 'complete', label: p.title });
    return;
  }
  const l: Learning = { id: uid(), status: 'planned', progress: 0, createdAt: now(), updatedAt: now(), ...p };
  await db.learnings.add(l);
  await log({ entity: 'learning', entityId: l.id, action: 'create', label: l.title });
}

export async function deleteLearning(l: Learning): Promise<void> {
  await db.learnings.delete(l.id);
  await log({ entity: 'learning', entityId: l.id, action: 'delete', label: l.title });
}

export async function saveSkill(p: Partial<Skill> & { name: string }, id?: string): Promise<void> {
  if (id) {
    const prev = await db.skills.get(id);
    const history = prev ? [...prev.history] : [];
    if (prev && p.level !== undefined && p.level !== prev.level) {
      history.push({ date: todayKey(), level: p.level });
      await log({ entity: 'skill', entityId: id, action: 'update', label: `${p.name} : niveau ${prev.level} → ${p.level}` });
    }
    await db.skills.update(id, { ...p, history, updatedAt: now() });
    return;
  }
  const level = p.level ?? 1;
  const s: Skill = {
    id: uid(), area: 'learning', level, target: 4, history: [{ date: todayKey(), level }],
    createdAt: now(), updatedAt: now(), ...p,
  };
  await db.skills.add(s);
  await log({ entity: 'skill', entityId: s.id, action: 'create', label: s.name });
}

export async function deleteSkill(s: Skill): Promise<void> {
  await db.skills.delete(s.id);
  await log({ entity: 'skill', entityId: s.id, action: 'delete', label: s.name });
}

/* ---------- Notes, idées, réflexions ---------- */

export async function saveNote(p: Partial<Note> & { kind: Note['kind'] }, id?: string): Promise<string> {
  if (id) {
    await db.notes.update(id, { ...p, updatedAt: now() });
    return id;
  }
  const n: Note = { id: uid(), title: '', body: '', tags: [], pinned: false, createdAt: now(), updatedAt: now(), ...p };
  await db.notes.add(n);
  await log({ entity: 'note', entityId: n.id, action: 'create', label: n.title || 'Note sans titre' });
  return n.id;
}

export async function deleteNote(n: Note): Promise<void> {
  await db.notes.delete(n.id);
  await log({ entity: 'note', entityId: n.id, action: 'delete', label: n.title || 'Note sans titre' });
}

/* ---------- Journal et bilans ---------- */

export const EMPTY_JOURNAL = (date: DayKey): JournalEntry => ({
  date, content: '', wins: '', lessons: '', gratitude: '', tomorrow: '', mood: null, rating: null, updatedAt: 0,
});

export async function saveJournal(date: DayKey, patch: Partial<JournalEntry>): Promise<void> {
  const cur = (await db.journal.get(date)) ?? EMPTY_JOURNAL(date);
  const isNew = !cur.updatedAt;
  await db.journal.put({ ...cur, ...patch, date, updatedAt: now() });
  if (isNew) await log({ entity: 'journal', entityId: date, action: 'create', label: `Journal du ${date}` });
}

/** Supprime les textes du jour ; une humeur notée seulement dans cette page est d'abord reprise dans Santé. */
export async function deleteJournal(date: DayKey): Promise<void> {
  await db.transaction('rw', [db.health, db.journal, db.history], async () => {
    const mood = (await db.journal.get(date))?.mood;
    if (mood != null && (await db.health.get(date))?.mood == null) await saveHealth(date, { mood });
    await db.journal.delete(date);
    await log({ entity: 'journal', entityId: date, action: 'delete', label: `Journal du ${date}` });
  });
}

export async function saveReview(r: Omit<WeeklyReview, 'createdAt' | 'updatedAt'>): Promise<void> {
  const cur = await db.reviews.get(r.week);
  await db.reviews.put({ ...r, createdAt: cur?.createdAt ?? now(), updatedAt: now() });
  if (!cur) await log({ entity: 'review', entityId: r.week, action: 'create', label: `Bilan de la semaine du ${r.week}` });
}
