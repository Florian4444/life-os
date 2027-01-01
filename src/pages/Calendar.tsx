import { useLiveQuery } from 'dexie-react-hooks';
import { Cake, CalendarClock, ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react';
import { addMonths, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from 'date-fns';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Birthday, Task } from '../db/schema';
import { BirthdayEditor, BirthdayLine } from '../components/birthday';
import { TaskEditor, TaskRow } from '../components/editors';
import { Page, useEditors } from '../components/layout';
import { Card, Empty, Progress } from '../components/ui';
import { areaColor } from '../lib/areas';
import { birthdaysBetween } from '../lib/birthdays';
import { cap, dayKey, durationLabel, fmt, fmtLong, fromKey, range } from '../lib/dates';
import { useBirthdays, useIsMobile, useSnapshot, useToday } from '../lib/hooks';
import { dayScores } from '../lib/stats';
import { count } from '../lib/text';

const split = (items: Task[] = []) => ({ ev: items.filter((t) => t.kind === 'event').sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '')), tk: items.filter((t) => t.kind === 'task') });

export default function CalendarPage() {
  const today = useToday();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [sel, setSel] = useState(today);
  const [edit, setEdit] = useState<Task | null>(null);
  const [editBirthday, setEditBirthday] = useState<Birthday | null>(null);
  const mobile = useIsMobile();
  const birthdays = useBirthdays();
  const { open } = useEditors();
  const s = useSnapshot();
  const journalDates = useLiveQuery(async () => new Set((await db.journal.toArray()).filter((j) => j.content || j.wins).map((j) => j.date)), []);

  const from = dayKey(startOfWeek(startOfMonth(month), { weekStartsOn: 1 }));
  const to = dayKey(endOfWeek(endOfMonth(month), { weekStartsOn: 1 }));
  const days = range(from, to);
  const scores = useMemo(() => (s ? new Map(dayScores(s, days).map((x) => [x.date, x])) : new Map()), [s, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of s?.tasks ?? []) if (t.date && t.date >= from && t.date <= to) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return m;
  }, [s, from, to]);
  const cakes = birthdaysBetween(birthdays ?? [], from, to);
  const selCakes = cakes.filter((o) => o.date === sel);
  const selTasks = (byDay.get(sel) ?? []).sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99'));
  const selScore = scores.get(sel);
  const monthName = fmt(dayKey(month), 'MMMM');
  const inMonth = (d?: string | null) => !!d?.startsWith(dayKey(month).slice(0, 7));
  // Événements et anniversaires du mois, mêlés dans l'ordre ; à date égale, l'anniversaire d'abord.
  const monthEvents = [
    ...cakes.filter((o) => inMonth(o.date)).map((o) => ({ at: o.date, cake: o, event: null })),
    ...(s?.tasks ?? []).filter((t) => t.kind === 'event' && inMonth(t.date)).map((t) => ({ at: `${t.date} ${t.start ?? ''}`, cake: null, event: t })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  // Un jour grisé appartient au mois voisin : le choisir y emmène.
  const pick = (d: string) => { setSel(d); setMonth(startOfMonth(fromKey(d))); };
  // Arrivée sur un jour précis, depuis un anniversaire.
  const [params] = useSearchParams();
  const asked = params.get('date');
  useEffect(() => { if (asked && /^\d{4}-\d{2}-\d{2}$/.test(asked)) pick(asked); }, [asked]);

  return (
    <Page title="Calendrier" sub={cap(fmt(dayKey(month), 'MMMM yyyy'))}
      add={{ label: 'Nouvelle tâche', run: () => open({ kind: 'task', defaults: { date: sel } }) }}
      toolbar={
        <div className="date-nav">
          <button className="btn icon" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Mois précédent"><ChevronLeft size={18} /></button>
          <button className="btn" onClick={() => { setMonth(startOfMonth(new Date())); setSel(today); }}>Aujourd'hui</button>
          <button className="btn icon" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Mois suivant"><ChevronRight size={18} /></button>
        </div>
      }>
      <div className="split">
        <div className="col gap-16">
          <div className="card cal-card">
            <div className="cal">
              {['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'].map((d) => <div className="dow" key={d} aria-label={d}>{cap(d.slice(0, 3))}</div>)}
              {days.map((d) => {
                const { ev, tk } = split(byDay.get(d));
                const sc = scores.get(d);
                const bd = cakes.filter((o) => o.date === d);
                const room = mobile ? 2 : Math.max(0, 2 - bd.length); // sur mobile, un gâteau dans le coin remplace l'étiquette
                const past = sc?.score != null && d <= today;
                const page = !!journalDates?.has(d);
                return (
                  <button key={d} className={`day ${fromKey(d).getMonth() !== month.getMonth() ? 'out' : ''} ${d === today ? 'today' : ''} ${d === sel ? 'sel' : ''}`} onClick={() => pick(d)}
                    aria-label={[fmtLong(d), bd.length && `anniversaire de ${bd.map((o) => o.birthday.name).join(' et ')}`, ev.length && count(ev.length, 'événement'), tk.length && count(tk.length, 'tâche'), past && `${Math.round(sc.score * 100)} % réalisé`, page && 'page de journal'].filter(Boolean).join(', ')} aria-pressed={d === sel}>
                    <span className="row between"><span className="num">{fmt(d, 'd')}</span>{mobile && !!bd.length && <Cake size={12} className="cake" aria-hidden />}{page && <NotebookPen size={12} className="faint" aria-hidden />}</span>
                    {!mobile && bd.slice(0, 2).map((o) => <span key={o.birthday.id} className="pill cake"><Cake size={11} aria-hidden />{o.birthday.name}</span>)}
                    {ev.slice(0, room).map((e) => <span key={e.id} className="pill" style={{ '--area': areaColor(e.area) } as CSSProperties}>{e.start ? `${e.start} ` : ''}{e.title}</span>)}
                    {bd.length + ev.length > 2 && <span className="tiny muted hide-sm">+ {count(bd.length + ev.length - 2, 'autre')}</span>}
                    {tk.length > 0 && <span className="tk">{d < today ? `${tk.filter((t) => t.done).length} sur ${tk.length}` : count(tk.length, 'tâche')}</span>}
                    {past && <span className="bar"><Progress value={sc.score * 100} thin /></span>}
                  </button>
                );
              })}
            </div>
            <div className="legend cal-legend">
              <span><i className="lg-bar" aria-hidden />Part des tâches et habitudes faites</span>
              <span><i className="lg-event" aria-hidden />Événement</span>
              <span><Cake size={12} className="cake" aria-hidden />Anniversaire</span>
              <span><NotebookPen size={12} aria-hidden />Page de journal</span>
            </div>
          </div>
        </div>

        <div className="col gap-16">
          <Card title={cap(fmt(sel, 'EEEE d MMMM'))}>
            {selScore?.score != null && sel <= today && (
              <div className="col gap-4" style={{ marginBottom: 12 }}>
                <div className="row between small"><span className="muted">Réalisé</span><span className="num">{Math.round(selScore.score * 100)} %</span></div>
                <Progress value={selScore.score * 100} thin label="Part des tâches et habitudes faites" />
                <span className="tiny muted">{[selScore.tasksTotal && `${selScore.tasksDone} sur ${count(selScore.tasksTotal, 'tâche')}`, selScore.habitsDue && `${selScore.habitsDone} sur ${count(selScore.habitsDue, 'habitude')}`].filter(Boolean).join(' · ')}</span>
              </div>
            )}
            {!!selCakes.length && <div className="event-list day-cakes">{selCakes.map((o) => <BirthdayLine key={o.birthday.id} item={o} today={today} icon onOpen={() => setEditBirthday(o.birthday)} />)}</div>}
            {selTasks.length ? <div className="list tasks">{selTasks.map((t) => <TaskRow key={t.id} task={t} onEdit={() => setEdit(t)} />)}</div>
              : !selCakes.length && <Empty icon={<CalendarClock size={20} />} title="Rien de prévu ce jour" />}
            <div className="row gap-8 mt-16 wrap">
              <Link to={`/checkin?date=${sel}#planning`} className="btn sm">Ouvrir le planning</Link>
              {sel <= today && <Link to={`/journal?date=${sel}`} className="btn sm ghost"><NotebookPen size={14} />Journal</Link>}
            </div>
          </Card>
          <Card title={`Événements ${/^[ao]/.test(monthName) ? 'd\'' : 'de '}${monthName}`} icon={<CalendarClock size={16} />}>
            {monthEvents.length ? (
              <div className="event-list">
                {monthEvents.map(({ cake, event: e }) => (cake ? <BirthdayLine key={cake.birthday.id} item={cake} today={today} label onOpen={() => { setSel(cake.date); setEditBirthday(cake.birthday); }} /> : e && (
                  <button className={`event-line ${e.date! < today ? 'past' : ''}`} key={e.id} onClick={() => { setSel(e.date!); setEdit(e); }}>
                    <span className="event-date"><b>{fmt(e.date!, 'd')}</b><span>{fmt(e.date!, 'EEE')}</span></span>
                    <span className="grow"><span className="ellipsis name">{e.title}</span><span className="tiny muted row gap-4"><span className="dot" style={{ background: areaColor(e.area) }} />{e.start ? `${e.start}, ` : ''}{durationLabel(e.duration)}</span></span>
                  </button>
                )))}
              </div>
            ) : <p className="small muted">Aucun événement ce mois-ci.</p>}
          </Card>
        </div>
      </div>
      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
      {editBirthday && <BirthdayEditor birthday={editBirthday} onClose={() => setEditBirthday(null)} />}
    </Page>
  );
}
