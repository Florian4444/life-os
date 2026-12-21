import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ChevronDown, Flame, Pencil } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { db } from '../db/db';
import type { Habit } from '../db/schema';
import { toggleHabit } from '../db/repo';
import { HabitEditor } from '../components/editors';
import { HabitTile } from '../components/habit';
import { HabitIcon } from '../components/icons';
import { Page } from '../components/layout';
import { ChartCard, HBars } from '../components/charts';
import { Card, Empty, Seg } from '../components/ui';
import { areaColor, areaLabel } from '../lib/areas';
import { cap, fmt, fmtLong, fmtWeekday, range, shiftKey, weekStart } from '../lib/dates';
import {
  bestStreak, completionRate, currentStreak, dayStatus, frequencyLabel, isDue, type DayStatus, streakUnit,
} from '../lib/habits';
import { useIsMobile, useToday } from '../lib/hooks';
import { doneByHabit } from '../lib/stats';
import { count } from '../lib/text';

export default function Habits() {
  const today = useToday();
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const [edit, setEdit] = useState<Habit | null | 'new'>(null);
  const [view, setView] = useState<'active' | 'archived'>('active');
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  if (!habits || !logs) return null;
  const done = doneByHabit(logs);
  const active = habits.filter((h) => !h.archived);
  const archived = habits.filter((h) => h.archived);
  const shown = view === 'active' ? active : archived;
  const due = active.filter((h) => isDue(h, today));
  const doneToday = due.filter((h) => done.get(h.id)?.has(today)).length;
  const from = shiftKey(today, -(period - 1));
  const ranking = active.map((h) => ({ h, ...completionRate(h, done.get(h.id) ?? new Set(), from, today, today) })).sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));

  return (
    <Page title="Habitudes" sub={due.length ? `${doneToday} sur ${due.length} aujourd'hui` : 'Rien de prévu aujourd\'hui'}
      add={{ label: 'Nouvelle habitude', run: () => setEdit('new') }}>
      {habits.length ? (
        <div className="col gap-16">
          {active.length > 0 && (
            <Card title="Aujourd'hui" icon={<Flame size={16} />}>
              {due.length ? <div className="habit-today">{due.map((h) => <HabitTile key={h.id} habit={h} done={done.get(h.id) ?? new Set()} today={today} />)}</div>
                : <p className="small muted">Aucune habitude prévue aujourd'hui. Profitez de cette journée de repos.</p>}
            </Card>
          )}

          <Card title={view === 'active' ? 'Régularité' : 'Archivées'}
            actions={archived.length > 0 && <Seg label="Habitudes affichées" value={view} onChange={setView} options={[{ id: 'active', label: 'Actives' }, { id: 'archived', label: 'Archivées' }]} />}>
            {shown.length
              ? <div className="list rows">{shown.map((h) => <HabitRow key={h.id} habit={h} done={done.get(h.id) ?? new Set()} today={today} onEdit={() => setEdit(h)} />)}</div>
              : <Empty icon={<Archive size={20} />} title="Aucune habitude ici" />}
          </Card>

          {active.length > 0 && (
            <ChartCard title="Habitudes les plus suivies" subtitle={`Part des fois prévues qui sont faites, sur ${period} jours`}
              actions={<Seg label="Période" value={period} onChange={setPeriod} options={[{ id: 7, label: '7 j' }, { id: 30, label: '30 j' }, { id: 90, label: '90 j' }]} />}
              table={{ head: ['Habitude', 'Fait', 'Prévu', 'Part'], rows: ranking.map((r) => [r.h.name, r.done, r.expected, r.rate === null ? '–' : `${Math.round(r.rate * 100)} %`]) }}>
              <HBars rows={ranking.map((r) => ({ label: <span className="row gap-8"><HabitIcon icon={r.h.icon} size={15} /><span className="ellipsis">{r.h.name}</span></span>, value: r.rate, color: areaColor(r.h.area), title: `${r.done} sur ${r.expected}` }))} />
            </ChartCard>
          )}
        </div>
      ) : (
        <div className="card">
          <Empty icon={<Flame size={20} />} title="Construisez vos premières habitudes"
            action={<button className="btn sm" onClick={() => setEdit('new')}>Créer une habitude</button>}>
            Commencez petit : une habitude de 2 minutes que vous êtes sûr de tenir vaut mieux qu'un grand programme abandonné.
          </Empty>
        </div>
      )}
      {edit && <HabitEditor habit={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Page>
  );
}

function HabitRow({ habit: h, done, today, onEdit }: { habit: Habit; done: Set<string>; today: string; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const week = range(weekStart(today), shiftKey(weekStart(today), 6));
  const cur = currentStreak(h, done, today);
  const best = bestStreak(h, done, today);
  const r30 = completionRate(h, done, shiftKey(today, -29), today, today);
  return (
    <article className="habit-row">
      <span className="tile-icon"><HabitIcon icon={h.icon} size={19} /></span>
      <div className="habit-id">
        <h3>{h.name}</h3>
        <p className="tiny muted"><span className="dot" style={{ background: areaColor(h.area) }} />{[areaLabel(h.area), frequencyLabel(h), h.reminderTime && `rappel à\u00a0${h.reminderTime}`].filter(Boolean).join('\u00a0· ')}</p>
      </div>
      <div className="week-dots" role="group" aria-label={`${h.name}, cette semaine`}>
        {week.map((d) => {
          const st = dayStatus(h, done, d, today);
          return (
            <button key={d} className={`${st} ${d === today ? 'now' : ''}`} disabled={st === 'future'} title={`${fmtLong(d)} : ${STATUS[st]}`} aria-label={fmtLong(d)}
              aria-pressed={st === 'done'} onClick={() => toggleHabit(h, d)}>
              {fmtWeekday(d).slice(0, 1)}
            </button>
          );
        })}
      </div>
      <dl className="habit-figures">
        <div><dt>{streakUnit(h, cur)} d'affilée</dt><dd>{cur}</dd></div>
        <div><dt>record</dt><dd>{best}</dd></div>
        <div title={r30.rate === null ? undefined : `${r30.done} sur ${r30.expected}`}><dt>sur 30 jours</dt><dd>{r30.rate === null ? '–' : `${Math.round(r30.rate * 100)} %`}</dd></div>
      </dl>
      <div className="habit-actions">
        <button className="btn ghost sm icon" onClick={onEdit} aria-label={`Modifier : ${h.name}`} title="Modifier"><Pencil size={15} /></button>
        <button className={`btn ghost sm icon turn ${open ? 'open' : ''}`} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`Calendrier : ${h.name}`} title={open ? 'Masquer le calendrier' : 'Voir le calendrier'}><ChevronDown size={18} /></button>
      </div>
      {open && <HabitCalendar habit={h} done={done} today={today} />}
    </article>
  );
}

const STATUS: Record<DayStatus, string> = { done: 'fait', missed: 'manqué', rest: 'non prévu', pending: 'à faire', future: 'à venir', before: 'avant la création' };

/**
 * Calendrier de régularité, une case par jour. On choisit un jour (au doigt, à la souris ou aux flèches),
 * puis un bouton le corrige : aucune case n'est modifiée par un appui maladroit.
 */
function HabitCalendar({ habit, done, today }: { habit: Habit; done: Set<string>; today: string }) {
  const weeks = useIsMobile() ? 13 : 26;
  const [sel, setSel] = useState(today);
  const ref = useRef<HTMLDivElement>(null);
  const start = shiftKey(weekStart(today), -7 * (weeks - 1));
  const days = range(start, shiftKey(weekStart(today), 6));
  const label = (i: number) => (i === 0 || fmt(days[i], 'M') !== fmt(days[i - 7], 'M') ? cap(fmt(days[i], 'MMM')) : null);
  // Le mois de la première semaine est omis s'il n'a pas la place de s'écrire avant le suivant.
  const months = days.map((_, i) => i).filter((i) => i % 7 === 0 && label(i) && !(i === 0 && (label(7) || label(14))));
  const status = dayStatus(habit, done, sel, today);
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = shiftKey(sel, step);
    if (to < start || to > today) return;
    setSel(to);
    ref.current?.querySelectorAll('button')[days.indexOf(to)]?.focus();
  };
  return (
    <div className="habit-cal" style={{ '--weeks': weeks } as React.CSSProperties}>
      <div className="heat-months" aria-hidden>{months.map((i) => <span key={i} style={{ gridColumn: `${i / 7 + 1} / span 3` }}>{label(i)}</span>)}</div>
      <div className="heatmap" role="group" aria-label={`Régularité de ${habit.name}, ${weeks} semaines`} ref={ref} onKeyDown={onKey}>
        {days.map((d) => {
          const st = dayStatus(habit, done, d, today);
          return <button key={d} className={`c ${st} ${d === sel ? 'sel' : ''}`} disabled={st === 'future'} tabIndex={d === sel ? 0 : -1} title={`${fmt(d, 'd MMM')} : ${STATUS[st]}`}
            aria-label={`${fmtLong(d)} : ${STATUS[st]}`} aria-pressed={d === sel} onClick={() => setSel(d)} />;
        })}
      </div>
      <div className="heat-foot">
        <div className="row gap-12 wrap">
          <span className="small" aria-live="polite"><strong>{cap(fmt(sel, 'EEEE d MMMM'))}</strong> <span className="muted">{STATUS[status]}</span></span>
          <button className="btn sm" onClick={() => toggleHabit(habit, sel)}>{status === 'done' ? 'Marquer comme non fait' : 'Marquer comme fait'}</button>
        </div>
        <div className="legend">
          <span><i className="c done" />Fait</span><span><i className="c missed" />Manqué</span><span><i className="c rest" />Non prévu</span>
          <span className="sr-only">{count(done.size, 'jour fait', 'jours faits')} au total</span>
        </div>
      </div>
    </div>
  );
}
