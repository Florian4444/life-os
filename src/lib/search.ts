import { db } from '../db/db';
import { getBirthdays, getDocs } from '../db/repo';
import { docText } from './docs';
import { upcoming } from './birthdays';
import { fmt, fmtLong, todayKey } from './dates';
import { excerpt, matches } from './text';

export interface SearchResult {
  type: 'Tâche' | 'Événement' | 'Objectif' | 'Habitude' | 'Journal' | 'Note' | 'Idée' | 'Réflexion' | 'Livre' | 'Formation' | 'Compétence' | 'Document' | 'Anniversaire';
  id: string;
  title: string;
  subtitle?: string;
  to: string;
}

export async function searchAll(q: string, limit = 30): Promise<SearchResult[]> {
  if (q.trim().length < 2) return [];
  const [tasks, goals, habits, journal, notes, books, learnings, skills, docs, birthdays] = await Promise.all([
    db.tasks.toArray(), db.goals.toArray(), db.habits.toArray(), db.journal.toArray(), db.notes.toArray(),
    db.books.toArray(), db.learnings.toArray(), db.skills.toArray(), getDocs(), getBirthdays(),
  ]);
  const out: SearchResult[] = [];
  for (const t of tasks) if (matches(q, t.title, t.notes)) out.push({
    type: t.kind === 'event' ? 'Événement' : 'Tâche', id: t.id, title: t.title,
    subtitle: t.date ? fmtLong(t.date) + (t.start ? ` · ${t.start}` : '') : 'Non planifiée', to: `/checkin${t.date ? `?date=${t.date}#taches` : t.done ? '' : '#a-planifier'}`,
  });
  for (const g of goals) if (matches(q, g.title, g.description, ...g.steps.map((s) => s.title))) out.push({ type: 'Objectif', id: g.id, title: g.title, subtitle: g.description, to: `/goals?open=${g.id}` });
  for (const h of habits) if (matches(q, h.name)) out.push({ type: 'Habitude', id: h.id, title: h.name, to: '/habits' });
  for (const j of journal) {
    const text = [j.content, j.wins, j.lessons, j.gratitude, j.tomorrow].join('\n');
    if (matches(q, text)) out.push({ type: 'Journal', id: j.date, title: fmtLong(j.date), subtitle: excerpt(text, q), to: `/journal?date=${j.date}` });
  }
  const noteType = { note: 'Note', idea: 'Idée', reflection: 'Réflexion' } as const;
  for (const n of notes) if (matches(q, n.title, n.body, ...n.tags)) out.push({ type: noteType[n.kind], id: n.id, title: n.title || 'Sans titre', subtitle: excerpt(n.body, q), to: `/journal?tab=notes&open=${n.id}` });
  for (const b of books) if (matches(q, b.title, b.author, b.notes)) out.push({ type: 'Livre', id: b.id, title: b.title, subtitle: b.author, to: '/growth?tab=books' });
  for (const l of learnings) if (matches(q, l.title, l.provider, l.notes)) out.push({ type: 'Formation', id: l.id, title: l.title, subtitle: l.provider, to: '/growth?tab=learning' });
  for (const s of skills) if (matches(q, s.name)) out.push({ type: 'Compétence', id: s.id, title: s.name, to: '/growth?tab=skills' });
  for (const d of docs) if (matches(q, d.title, docText(d))) out.push({ type: 'Document', id: d.id, title: d.title.trim() || 'Sans titre', subtitle: excerpt(docText(d), q), to: `/documents/${d.id}` });
  for (const o of upcoming(birthdays.filter((b) => matches(q, b.name, b.note, 'anniversaire')), todayKey())) out.push({ type: 'Anniversaire', id: o.birthday.id, title: o.birthday.name, subtitle: `Le ${fmt(o.date, 'd MMMM')}`, to: `/birthdays?open=${o.birthday.id}` });
  return out.slice(0, limit);
}
