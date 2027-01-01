import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight, Bot, Cake, CalendarClock, Check, CheckCircle2, ChevronDown, ClipboardCheck, Flame, Hourglass, Moon, NotebookPen, Repeat, Target, TrendingUp, Utensils,
} from 'lucide-react';
import { createContext, useContext, useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { saveHealth, saveJournal, toggleTask } from '../db/repo';
import { TaskEditor, TaskRow } from '../components/editors';
import { BarChart } from '../components/charts';
import { HabitTile } from '../components/habit';
import { Mycelium } from '../components/Mycelium';
import { ENERGY_LABELS, MEAL_LABELS, PriorityTag } from '../components/icons';
import { Card, Empty, Progress, Rating, useToast } from '../components/ui';
import { useEditors } from '../components/layout';
import { areaColor, areaLabel } from '../lib/areas';
import { ageLabel, birthdaysBetween } from '../lib/birthdays';
import { insights } from '../lib/coach';
import { durationLabel, fmt, fmtShort, fmtWeekday, lastDays, range, shiftKey, toMinutes, weekStart } from '../lib/dates';
import { goalProgress } from '../lib/goals';
import { isDue } from '../lib/habits';
import { useBirthdays, useIsMobile, useJustDone, useNow, useSnapshot, useToday } from '../lib/hooks';
import { nextAction, type NextAction } from '../lib/planner';
import { usePrefs } from '../lib/settings';
import { activeDays, dayScore, dayScores, doneByHabit, regularityStreak } from '../lib/stats';
import { count, dec, plural } from '../lib/text';
import { CHECKIN_ITEMS, checkinLeft } from '../lib/checkin';
import type { Task } from '../db/schema';


/* ---------- Carte du tableau de bord ---------- */

/** Vrai pour les cartes secondaires sur mobile : elles se présentent repliées, sur une ligne avec leur information clé. */
export const FoldCtx = createContext(false);

function WidgetCard({ title, icon, link, summary, children }: {
  title: string; icon: ReactNode; link?: { to: string; label: string }; summary: ReactNode; children?: ReactNode;
}) {
  const fold = useContext(FoldCtx);
  const [open, setOpen] = useState(false);
  const id = useId();
  const more = link && <Link to={link.to} className="more" aria-label={`${link.label} : ${title}`}>{link.label}<ArrowRight size={14} aria-hidden /></Link>;
  if (!fold) return <Card title={title} icon={icon} actions={more}>{children}</Card>;
  return (
    <section className={`card fold ${open ? 'open' : ''}`}>
      <button type="button" className="fold-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <span className="icon" aria-hidden>{icon}</span><h2>{title}</h2>
        <span className="summary ellipsis">{summary}</span><ChevronDown size={16} className="chev" aria-hidden />
      </button>
      {open && <div className="fold-body" id={id}>{children}{more}</div>}
    </section>
  );
}

/* ---------- Votre journée ---------- */

function reason({ when, minutes, task }: NextAction): string {
  if (when === 'now') return minutes ? `En cours depuis ${durationLabel(minutes)}` : 'C\'est maintenant';
  if (when === 'soon') return `Dans ${durationLabel(minutes)}`;
  if (when === 'late') return `Prévue à ${task.start}, pas encore terminée`;
  if (when === 'later') return `Plus tard, à ${task.start}`;
  return 'Quand vous voulez, aucun horaire fixé';
}

export function DayHero() {
  const s = useSnapshot();
  const today = useToday();
  const now = useNow();
  const toast = useToast();
  const { open } = useEditors();
  const [edit, setEdit] = useState<Task | null>(null);
  const entry = useLiveQuery(() => db.health.get(today), [today]);
  const sapin = usePrefs()?.theme === 'sapin';
  if (!s) return <section className="hero-day" />;
  const sc = dayScore(s, doneByHabit(s.habitLogs), today);
  const items = s.tasks.filter((t) => t.date === today);
  const next = nextAction(items, now);
  const then = items.filter((t) => t.start && t.id !== next?.task.id && toMinutes(t.start) > now && !(t.done && t.kind === 'task'))
    .sort((a, b) => a.start!.localeCompare(b.start!)).slice(0, 2);
  const t = next?.task;
  return (
    <section className="hero-day" aria-label="Votre journée">
      <div className="hero-next">
        {sapin && <Mycelium done={sc.tasksDone + sc.habitsDone} total={sc.tasksTotal + sc.habitsDue} />}
        <h2 className="eyebrow">{t ? 'Prochaine action' : 'Votre journée'}</h2>
        {t && next ? (
          <div className="hero-focus" key={t.id}>
            <p className="hero-title">{t.title}</p>
            <div className="hero-meta">
              <span className={next.when === 'now' || next.when === 'soon' ? 'strong' : ''}>{reason(next)}</span>
              <span className="tabular row gap-4"><Hourglass size={13} aria-hidden />{durationLabel(t.duration)}</span>
              {t.kind === 'task' && <PriorityTag priority={t.priority} />}
              <span className="row gap-4 hide-sm"><span className="dot" style={{ background: areaColor(t.area) }} />{areaLabel(t.area)}</span>
            </div>
            <div className="row gap-8">
              {t.kind === 'task' && (
                <button className="btn primary" onClick={async () => { await toggleTask(t); toast('Tâche terminée', { label: 'Annuler', run: () => toggleTask({ ...t, done: true }) }); }}><Check size={16} />Terminer</button>
              )}
              <button className="btn" onClick={() => setEdit(t)}>Modifier</button>
            </div>
          </div>
        ) : (
          <div className="hero-focus">
            <p className="hero-title">{sc.tasksDone ? 'Tout est fait pour aujourd\'hui' : 'Rien de prévu pour l\'instant'}</p>
            <p className="muted">{sc.tasksDone ? 'Profitez-en, ou avancez sur un objectif.' : 'Choisissez une seule chose qui compterait vraiment aujourd\'hui.'}</p>
            {sc.tasksDone ? <Link className="btn" to="/goals">Voir mes objectifs</Link> : <button className="btn primary" onClick={() => open({ kind: 'task' })}>Choisir ma première tâche</button>}
          </div>
        )}
        {!!then.length && (
          <p className="hero-then"><span className="faint">Ensuite</span>{then.map((x) => <span key={x.id} className="ellipsis"><b className="tabular">{x.start}</b> {x.title}</span>)}</p>
        )}
      </div>

      <div className="hero-side">
        <h3 className="eyebrow">Avancement</h3>
        <div className="figure">{sc.score === null ? '–' : <>{Math.round(sc.score * 100)}<small> %</small></>}</div>
        <Part label="Tâches" done={sc.tasksDone} total={sc.tasksTotal} />
        <Part label="Habitudes" done={sc.habitsDone} total={sc.habitsDue} />
      </div>

      <div className="hero-side hero-energy">
        <h3 className="eyebrow">Énergie</h3>
        <Rating kind="energy" label="Énergie du jour" labels={ENERGY_LABELS} value={entry?.energy} onChange={(energy) => saveHealth(today, { energy })} />
      </div>
      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function Part({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div className="part">
      <div className="row between small"><span className="muted">{label}</span><span className="tabular">{total ? `${done} sur ${total}` : '–'}</span></div>
      <Progress value={total ? (done / total) * 100 : 0} thin label={label} cells={Math.min(total, 12)} />
    </div>
  );
}

/* ---------- Point du jour ---------- */

/** Une ligne qui mène à la saisie du jour et dit ce qui n'est pas encore noté. */
export function CheckinStrip() {
  const today = useToday();
  const left = useLiveQuery(async () => checkinLeft(await db.health.get(today), await db.journal.get(today)), [today]);
  if (!left) return <div className="checkin-strip" />;
  const all = !left.length;
  return (
    <section className="checkin-strip" aria-label="Point du jour">
      <span className={`mark ${all ? 'on' : ''}`} aria-hidden>{all ? <Check size={18} /> : <ClipboardCheck size={18} />}</span>
      <span className="grow">
        <strong>Point du jour</strong>
        <span className="small muted">{all ? 'Tout est noté pour aujourd\'hui.' : left.length === CHECKIN_ITEMS ? 'Tout noter au même endroit, en quelques gestes.' : `Pas encore noté : ${left.join(', ')}.`}</span>
      </span>
      <Link className="btn" to="/checkin#noter">{all ? 'Revoir' : left.length === CHECKIN_ITEMS ? 'Commencer' : 'Continuer'}</Link>
    </section>
  );
}

/* ---------- Tâches et habitudes ---------- */

export function TasksWidget() {
  const today = useToday();
  const mobile = useIsMobile();
  const [edit, setEdit] = useState<Task | null>(null);
  const { open } = useEditors();
  const all = useLiveQuery(() => db.tasks.where('date').equals(today).toArray(), [today]);
  const just = useJustDone(all);
  const tasks = (all ?? []).filter((t) => t.kind === 'task');
  const todo = tasks.filter((t) => !t.done || just.has(t.id)).sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99') || a.order - b.order);
  const shown = todo.slice(0, mobile ? 4 : 6);
  const left = todo.filter((t) => !t.done).length;
  return (
    <WidgetCard title="À faire aujourd'hui" icon={<CheckCircle2 size={16} />} link={{ to: '/checkin#taches', label: 'Tout voir' }} summary={left ? count(left, 'tâche') : 'Rien à faire'}>
      {shown.length ? (
        <div className="list tasks">
          {shown.map((t) => <TaskRow key={t.id} task={t} leaving={just.has(t.id)} onEdit={() => setEdit(t)} />)}
          {todo.length > shown.length && <Link to="/checkin#taches" className="more-line">Et {count(todo.length - shown.length, 'autre tâche')}</Link>}
        </div>
      ) : all && (
        <Empty title={tasks.length ? 'Tout est fait pour aujourd\'hui' : 'Aucune tâche aujourd\'hui'}
          action={<button className="btn sm" onClick={() => open({ kind: 'task' })}>Ajouter une tâche</button>} />
      )}
      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
    </WidgetCard>
  );
}

export function HabitsWidget() {
  const today = useToday();
  const { open } = useEditors();
  const habits = useLiveQuery(() => db.habits.filter((h) => !h.archived).sortBy('order'), []);
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const done = doneByHabit(logs ?? []);
  const due = (habits ?? []).filter((h) => isDue(h, today));
  const n = due.filter((h) => done.get(h.id)?.has(today)).length;
  return (
    <WidgetCard title="Habitudes du jour" icon={<Repeat size={16} />} link={{ to: '/habits', label: 'Tout voir' }} summary={due.length ? `${n} sur ${due.length}` : 'Aucune prévue'}>
      {due.length ? <div className="habit-list">{due.map((h) => <HabitTile key={h.id} habit={h} done={done.get(h.id) ?? new Set()} today={today} />)}</div>
        : habits && logs && <Empty title="Aucune habitude prévue aujourd'hui" action={<button className="btn sm" onClick={() => open({ kind: 'habit' })}>Créer une habitude</button>} />}
    </WidgetCard>
  );
}

/* ---------- Objectifs et événements ---------- */

export function GoalsWidget() {
  const goals = useLiveQuery(() => db.goals.where('status').equals('active').toArray(), []);
  const { open } = useEditors();
  const list = (goals ?? []).sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.targetDate ?? '9').localeCompare(b.targetDate ?? '9')).slice(0, 4);
  return (
    <WidgetCard title="Objectifs" icon={<Target size={16} />} link={{ to: '/goals', label: 'Tout voir' }} summary={goals?.length ? `${goals.length} en cours` : 'Aucun en cours'}>
      {list.length ? (
        <div className="goal-list">
          {list.map((g) => {
            const p = goalProgress(g);
            const facts = [
              g.steps.length ? `${g.steps.filter((x) => x.done).length} sur ${count(g.steps.length, 'étape')}` : null,
              g.targetDate ? `échéance le ${fmtShort(g.targetDate)}` : null,
            ].filter(Boolean).join(' · ');
            return (
              <Link to={`/goals?open=${g.id}`} key={g.id} className="goal-line">
                <span className="row between gap-12"><span className="ellipsis name">{g.title}</span><span className="num">{p} %</span></span>
                <Progress value={p} thin label={g.title} />
                <span className="tiny muted">{facts || 'Sans étapes ni échéance'}</span>
              </Link>
            );
          })}
        </div>
      ) : goals && <Empty title="Aucun objectif en cours" action={<button className="btn sm" onClick={() => open({ kind: 'goal' })}>Définir un objectif</button>} />}
    </WidgetCard>
  );
}

export function EventsWidget() {
  const today = useToday();
  const events = useLiveQuery(() => db.tasks.where('date').between(today, shiftKey(today, 14), true, true).filter((t) => t.kind === 'event').toArray(), [today]);
  const birthdays = useBirthdays();
  const sorted = [
    ...birthdaysBetween(birthdays ?? [], today, shiftKey(today, 14)).map((o) => ({ id: o.birthday.id, date: o.date, start: null, title: o.birthday.name, cake: ['Anniversaire', ageLabel(o.age)].filter(Boolean).join(', '), to: `/birthdays?open=${o.birthday.id}` })),
    ...(events ?? []).map((e) => ({ id: e.id, date: e.date!, start: e.start, title: e.title, cake: null, to: `/checkin?date=${e.date}#planning` })),
  ].sort((a, b) => (a.date + (a.start ?? '')).localeCompare(b.date + (b.start ?? ''))).slice(0, 4);
  const day = (d: string) => (d === today ? 'Aujourd\'hui' : d === shiftKey(today, 1) ? 'Demain' : fmtWeekday(d));
  return (
    <WidgetCard title="Événements à venir" icon={<CalendarClock size={16} />} link={{ to: '/calendar', label: 'Calendrier' }}
      summary={sorted[0] ? `${day(sorted[0].date)}${sorted[0].start ? `, ${sorted[0].start}` : ''}` : 'Rien sous 14 jours'}>
      {sorted.length ? (
        <div className="event-list">
          {sorted.map((e) => (
            <Link to={e.to} className="event-line" key={e.id}>
              <span className="event-date"><b>{fmt(e.date, 'd')}</b><span>{fmt(e.date, 'MMM')}</span></span>
              <span className="grow"><span className="ellipsis name">{e.title}</span><span className="tiny muted row gap-4">{e.cake && <Cake size={12} className="cake" aria-hidden />}{day(e.date)}{e.start ? ` à ${e.start}` : ''}{e.cake && ` · ${e.cake}`}</span></span>
            </Link>
          ))}
        </div>
      ) : events && birthdays && <Empty title="Rien de prévu dans les 14 prochains jours" />}
    </WidgetCard>
  );
}

/* ---------- Santé ---------- */

export function WellbeingWidget() {
  const today = useToday();
  const prefs = usePrefs();
  const entry = useLiveQuery(() => db.health.get(today), [today]);
  const last = useLiveQuery(() => db.health.where('date').below(today).reverse().filter((h) => h.sleepHours != null).first(), [today]);
  const sleep = entry?.sleepHours ?? null;
  const meals = entry?.mealQuality ?? null;
  return (
    <WidgetCard title="Sommeil et repas" icon={<Moon size={16} />} link={{ to: '/checkin#noter', label: 'Saisir' }}
      summary={[sleep !== null && `${dec(sleep)} h`, meals !== null && `repas ${meals} sur 5`].filter(Boolean).join(' · ') || 'À saisir'}>
      <div className="duo">
        <div className="stat">
          <span className="label"><Moon size={14} aria-hidden />Nuit dernière</span>
          <span className="value">{sleep === null ? '–' : <>{dec(sleep)}<small> h</small></>}</span>
          <span className="hint">{sleep !== null ? `Objectif : ${dec(prefs?.goals.sleep ?? 8)} h` : last ? `Dernière nuit saisie : ${dec(last.sleepHours!)} h, le ${fmtShort(last.date)}` : 'Non renseignée'}</span>
        </div>
        <div className="stat">
          <span className="label"><Utensils size={14} aria-hidden />Qualité de repas</span>
          <span className="value">{meals ?? '–'}<small> sur 5</small></span>
          <span className="hint">{meals ? MEAL_LABELS[meals - 1] : 'Non renseignée'}</span>
          <Rating bare label="Qualité de repas" value={meals} labels={MEAL_LABELS} onChange={(mealQuality) => saveHealth(today, { mealQuality })} />
        </div>
      </div>
    </WidgetCard>
  );
}

/* ---------- Tendances ---------- */

export function WeekWidget() {
  const s = useSnapshot();
  const today = useToday();
  const w = weekStart(today);
  const scores = s ? dayScores(s, range(w, shiftKey(w, 6))) : [];
  const past = scores.filter((x) => x.date <= today && x.score !== null);
  const avg = past.length ? past.reduce((a, x) => a + x.score!, 0) / past.length : null;
  const tasks = scores.reduce((a, x) => a + x.tasksDone, 0);
  const habits = scores.reduce((a, x) => a + x.habitsDone, 0);
  const avgText = avg === null ? '–' : `${Math.round(avg * 100)} %`;
  return (
    <WidgetCard title="Votre semaine" icon={<TrendingUp size={16} />} link={{ to: '/analytics', label: 'Statistiques' }} summary={avg === null ? 'Pas encore de données' : `${avgText} en moyenne`}>
      {s && (
        <div className="week">
          <div className="week-figures">
            <div className="stat"><span className="label">Réalisé en moyenne</span><span className="value">{avgText}</span><span className="hint">{past.length ? `sur ${count(past.length, 'jour')} de cette semaine` : 'aucun jour renseigné'}</span></div>
            <div className="stat"><span className="label">{plural(tasks, 'Tâche terminée')}</span><span className="value">{tasks}</span></div>
            <div className="stat"><span className="label">{plural(habits, 'Habitude tenue')}</span><span className="value">{habits}</span></div>
          </div>
          <svg className="defs" width="0" height="0" aria-hidden><pattern id="cells" patternUnits="userSpaceOnUse" y="12" width="40" height="13"><rect width="40" height="10" /></pattern></svg>
          <BarChart height={176} max={100} format={(v) => `${Math.round(v)} %`}
            data={scores.map((x) => ({ label: fmtWeekday(x.date), full: fmt(x.date, 'EEEE d MMMM'), value: x.date > today || x.score === null ? null : Math.round(x.score * 100) }))} />
        </div>
      )}
    </WidgetCard>
  );
}

export function StreakWidget() {
  const s = useSnapshot();
  const today = useToday();
  const active = s ? activeDays(s) : new Set<string>();
  const streak = regularityStreak(active, today);
  const days = lastDays(28, today);
  const n = days.filter((d) => active.has(d)).length;
  return (
    <WidgetCard title="Régularité" icon={<Flame size={16} />} summary={`${count(streak, 'jour')} d'affilée`}>
      {s && (
        <>
          <div className="figure">{streak}<small> {plural(streak, 'jour')} d'affilée</small></div>
          <div className="days28" role="img" aria-label={`${count(n, 'jour actif', 'jours actifs')} sur les 28 derniers`}>
            {days.map((d) => <i key={d} className={active.has(d) ? 'on' : ''} title={`${fmtShort(d)} : ${active.has(d) ? 'actif' : 'aucune saisie'}`} />)}
          </div>
          <p className="tiny muted">{count(n, 'jour actif', 'jours actifs')} sur les 28 derniers. Une tâche, une habitude, une saisie santé ou une page de journal suffit.</p>
        </>
      )}
    </WidgetCard>
  );
}

/* ---------- Journal et coach ---------- */

export function JournalWidget() {
  const today = useToday();
  const toast = useToast();
  const entry = useLiveQuery(() => db.journal.get(today), [today]);
  const [text, setText] = useState('');
  const written = entry?.content || entry?.wins;
  return (
    <WidgetCard title="Journal" icon={<NotebookPen size={16} />} link={{ to: `/journal?date=${today}`, label: written ? 'Continuer' : 'Ouvrir' }} summary={written ? 'Page commencée' : 'Page vide'}>
      <div className="quick-journal">
        {written && <p className="small muted clamp-2">{written}</p>}
        <textarea className="textarea" aria-label="Écrire dans le journal" placeholder={written ? 'Ajouter une pensée…' : 'Comment se passe votre journée ?'} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn sm" disabled={!text.trim()} onClick={async () => {
          const add = text.trim();
          setText('');
          await saveJournal(today, { content: entry?.content ? `${entry.content}\n\n${add}` : add });
          toast('Ajouté au journal');
        }}>Ajouter à la page du jour</button>
      </div>
    </WidgetCard>
  );
}

export function CoachWidget() {
  const s = useSnapshot();
  const prefs = usePrefs();
  const ins = s && prefs ? insights(s, prefs) : [];
  const top = ins[0];
  return (
    <WidgetCard title="Coach" icon={<Bot size={16} />} link={{ to: '/coach', label: ins.length > 1 ? `Les ${ins.length} conseils` : 'Ouvrir' }} summary={ins.length ? count(ins.length, 'conseil') : 'Rien à signaler'}>
      {top ? (
        <div className="coach-tip">
          <strong>{top.title}</strong>
          <p className="small muted">{top.detail}</p>
          <p className="tiny basis">D'après vos données : {top.basis}</p>
        </div>
      ) : s && <Empty title="Rien à signaler">Vos données ne montrent aucun point d'attention pour l'instant.</Empty>}
    </WidgetCard>
  );
}
