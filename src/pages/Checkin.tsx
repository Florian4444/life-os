import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle, ArrowDown, ArrowRight, CalendarArrowUp, Check, Clock, CornerDownLeft, GripVertical, Inbox, Lightbulb, ListTodo, NotebookPen, Repeat, Wand2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Task } from '../db/schema';
import { createTask, reorderTasks, saveJournal, updateTask } from '../db/repo';
import { TaskEditor, TaskRow } from '../components/editors';
import { DayNav } from '../components/controls';
import { HabitTile } from '../components/habit';
import { Page, useEditors } from '../components/layout';
import { DayMeasures } from '../components/measures';
import { Timeline } from '../components/Timeline';
import { AutoText, Card, Empty, Modal, Progress, useToast } from '../components/ui';
import { checkinLeft } from '../lib/checkin';
import {
  cap, durationLabel, fmt, nowMinutes, shiftKey, toMinutes,
} from '../lib/dates';
import { dndFr } from '../lib/dnd';
import { dayLoad, overlaps, planDay } from '../lib/planner';
import { isDue } from '../lib/habits';
import { useIsMobile, useJustDone, useToday } from '../lib/hooks';
import { usePrefs } from '../lib/settings';
import { doneByHabit } from '../lib/stats';
import { count } from '../lib/text';

/**
 * L'unique écran de la journée : ce qu'il y a à faire, et ce qui se note chaque jour.
 * Un jour à venir se prépare mais ne se note pas encore : seules les tâches et le planning s'affichent.
 */
export default function Checkin() {
  const today = useToday();
  const mobile = useIsMobile();
  const { hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || today;
  const setDate = (d: string) => setParams(d === today ? {} : { date: d });
  const prefs = usePrefs();
  const toast = useToast();
  const tasks = useLiveQuery(() => db.tasks.where('date').equals(date).toArray(), [date]);
  const inbox = useLiveQuery(() => db.tasks.filter((t) => t.date === null && !t.done).toArray(), []);
  const overdue = useLiveQuery(() => db.tasks.where('date').below(today).filter((t) => !t.done && t.kind === 'task').toArray(), [today]);
  const loaded = useLiveQuery(async () => {
    const [health, page] = await Promise.all([db.health.get(date), db.journal.get(date)]);
    return { date, health, content: page?.content ?? '', left: checkinLeft(health, page) };
  }, [date]);
  const day = loaded?.date === date ? loaded : null;
  const [edit, setEdit] = useState<Task | null>(null);
  const [adding, setAdding] = useState<Partial<Task> | null>(null);
  const [quick, setQuick] = useState('');
  const [plan, setPlan] = useState<{ placed: Record<string, string>; overflow: string[] } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const all = tasks ?? [];
  const just = useJustDone(tasks);
  const todo = all.filter((t) => !t.done && t.kind === 'task').sort(byOrder);
  // Une tâche tout juste cochée reste visible un instant, le temps du retour visuel.
  const listed = all.filter((t) => t.kind === 'task' && (!t.done || just.has(t.id))).sort(byOrder);
  const done = all.filter((t) => t.done && t.kind === 'task').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const events = all.filter((t) => t.kind === 'event');
  const totalTasks = todo.length + done.length;
  const pct = totalTasks ? (done.length / totalTasks) * 100 : 0;

  // Arrivée par un lien direct (« #noter », « #planning ») : une fois la page remplie, on se place au bon endroit.
  const [measured, setMeasured] = useState(false);
  const ready = !!(prefs && tasks && inbox && overdue && day) && (measured || date > today);
  useEffect(() => {
    if (!ready || !hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView();
    setParams(params, { replace: true }); // l'ancre a servi : sinon la page défilerait à nouveau à chaque réouverture
  }, [ready, hash]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!prefs) return null;

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = todo.map((t) => t.id);
    reorderTasks(arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id))));
  };
  const addQuick = async () => {
    const title = quick.trim();
    if (!title) return;
    setQuick(''); // vidé avant l'écriture : une saisie enchaînée n'est jamais perdue
    await createTask({ title, date });
  };

  // Suggestions d'organisation.
  const load = dayLoad(all, prefs.dayStart, prefs.dayEnd);
  const clashes = overlaps(all.filter((t) => !t.done || t.kind === 'event'));
  const unscheduled = todo.filter((t) => !t.start);
  const highs = todo.filter((t) => t.priority === 'high').length;
  const isToday = date === today;
  const ahead = date > today;
  const suggestions: { icon: typeof Lightbulb; text: string; action?: { label: string; run: () => void } }[] = [];
  if (isToday && overdue?.length) suggestions.push({
    icon: AlertTriangle, text: `${count(overdue.length, 'tâche')} en retard des jours précédents.`,
    action: { label: 'Reprendre aujourd\'hui', run: async () => { for (const t of overdue) await updateTask(t.id, { date: today, start: null }); toast('Tâches reportées à aujourd\'hui'); } },
  });
  const dayOver = isToday && nowMinutes() >= toMinutes(prefs.dayEnd) - 15;
  if (dayOver && todo.length) suggestions.push({
    icon: ArrowRight, text: `Votre journée est terminée (${prefs.dayEnd}). ${todo.length} tâche${todo.length > 1 ? 's restent' : ' reste'} : reportez-les à demain pour repartir l'esprit libre.`,
    action: { label: 'Reporter à demain', run: async () => { for (const t of todo) await updateTask(t.id, { date: shiftKey(today, 1), start: null }); toast('Reporté à demain'); } },
  });
  if (unscheduled.length && !dayOver) suggestions.push({
    icon: Wand2, text: `${count(unscheduled.length, 'tâche')} sans horaire. Je peux les placer dans vos créneaux libres, priorités hautes d'abord.`,
    action: { label: 'Organiser', run: () => setPlan(planDay(all, { dayStart: prefs.dayStart, dayEnd: prefs.dayEnd, notBefore: isToday ? nowMinutes() : 0 })) },
  });
  if (load.planned > load.available * 0.85) suggestions.push({ icon: AlertTriangle, text: `Journée chargée : ${durationLabel(load.planned)} prévues pour ${durationLabel(load.available)} disponibles. Reportez ce qui peut attendre.` });
  if (highs > 3) suggestions.push({ icon: Lightbulb, text: `${highs} priorités hautes : gardez-en 3 au maximum pour qu'elles restent des priorités.` });
  if (clashes.length) suggestions.push({ icon: Clock, text: `${count(clashes.length, 'chevauchement')} d'horaires dans la journée.` });
  if (day?.health?.energy && day.health.energy <= 2 && todo.length) suggestions.push({ icon: Lightbulb, text: 'Énergie basse aujourd\'hui : une seule tâche exigeante, idéalement tôt, puis des tâches légères.' });
  if (!suggestions.length && todo.length) suggestions.push({ icon: Lightbulb, text: 'Commencez par la tâche la plus importante avant d\'ouvrir vos messages.' });

  const list = listed.length ? (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={dndFr(todo.map((t) => t.id), (id) => todo.find((t) => t.id === id)?.title ?? '')}>
      <SortableContext items={listed.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div className="list tasks">
          {listed.map((t) => (
            <SortableTask key={t.id} task={t} leaving={just.has(t.id)} onEdit={() => setEdit(t)}
              onTomorrow={async () => { await updateTask(t.id, { date: shiftKey(date, 1), start: null }); toast('Reportée au lendemain', { label: 'Annuler', run: () => updateTask(t.id, { date: t.date, start: t.start }) }); }} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  ) : tasks && <Empty title={done.length ? 'Tout est terminé' : 'Aucune tâche prévue'}>{done.length ? 'Profitez-en, ou avancez sur un objectif.' : `Ajoutez ce qui compte vraiment ${isToday ? 'aujourd\'hui' : 'ce jour-là'}.`}</Empty>;

  const waiting = !!inbox?.length && (
    <Card title="À planifier" icon={<Inbox size={16} />} actions={<span className="small faint tabular">{inbox.length}</span>}>
      <div className="list tasks">
        {inbox.slice(0, 8).map((t) => (
          <TaskRow key={t.id} task={t} onEdit={() => setEdit(t)}
            extra={<button className="btn ghost sm icon" onClick={async () => { await updateTask(t.id, { date }); toast(isToday ? 'Planifiée aujourd\'hui' : 'Planifiée ce jour'); }} title="Planifier ce jour" aria-label={`Planifier ce jour : ${t.title}`}><CalendarArrowUp size={15} /></button>} />
        ))}
        {inbox.length > 8 && <p className="small muted more-line">Et {count(inbox.length - 8, 'autre tâche')} sans date</p>}
      </div>
    </Card>
  );

  return (
    <Page title="Point du jour" sub={mobile ? undefined : cap(fmt(date, 'EEEE d MMMM'))}
      add={{ label: 'Nouvelle tâche', run: () => setAdding({ date }) }}
      toolbar={
        <DayNav date={date} today={today} onChange={setDate} />
      }>
      <section className="day-bar" aria-label="Résumé de la journée">
        <div className="day-main">
          <span className="figure">{totalTasks ? <>{Math.round(pct)}<small> %</small></> : '–'}</span>
          <div className="grow col gap-4">
            <span className="small muted">{totalTasks ? `${done.length} ${done.length > 1 ? 'tâches terminées' : 'tâche terminée'} sur ${totalTasks}` : 'Aucune tâche prévue'}</span>
            <Progress value={pct} label="Tâches terminées" />
          </div>
        </div>
        <dl>
          <div><dt>Temps prévu</dt><dd>{load.planned ? durationLabel(load.planned) : '–'}</dd></div>
          <div><dt>Plage du jour</dt><dd>{durationLabel(load.available)}</dd></div>
          <div><dt>{events.length > 1 ? 'Événements' : 'Événement'}</dt><dd>{events.length || 'Aucun'}</dd></div>
        </dl>
      </section>

      {mobile && !ahead && !!day?.left.length && (
        <button className="btn to-note" onClick={() => document.getElementById('noter')?.scrollIntoView({ behavior: 'smooth' })}>Noter ma journée<ArrowDown size={16} aria-hidden /></button>
      )}

      <div className={`split day ${ahead ? 'ahead' : ''}`}>
        <div className="col gap-16">
          <Card title="À faire" icon={<ListTodo size={16} />}>
            <form className="quick-add" onSubmit={(e) => { e.preventDefault(); addQuick(); }}>
              <input className="input" placeholder="Écrire une tâche…" value={quick} onChange={(e) => setQuick(e.target.value)} aria-label="Ajout rapide d'une tâche" enterKeyHint="done" />
              <button className="btn icon" type="submit" disabled={!quick.trim()} aria-label="Ajouter cette tâche" title="Ajouter (Entrée)"><CornerDownLeft size={16} /></button>
            </form>
            {list}
            {!!done.length && (
              <details className="done-list">
                <summary>{done.length} {done.length > 1 ? 'terminées' : 'terminée'}</summary>
                <div className="list tasks">{done.map((t) => <TaskRow key={t.id} task={t} onEdit={() => setEdit(t)} />)}</div>
              </details>
            )}
          </Card>

          <Card title="Suggestions" icon={<Lightbulb size={16} />}>
            <div className="suggestions">
              {suggestions.map((x) => (
                <div key={x.text} className="suggestion">
                  <x.icon size={16} className="faint" aria-hidden />
                  <span className="grow">{x.text}</span>
                  {x.action && <button className="btn sm" onClick={x.action.run}>{x.action.label}</button>}
                </div>
              ))}
              {!suggestions.length && <span className="small muted">Rien à suggérer : ajoutez des tâches pour obtenir des propositions.</span>}
            </div>
          </Card>
          {ahead && waiting}
        </div>

        {!ahead && (
          <div className="col gap-16" id="noter">
            <Card title="Comment ça va ?" actions={day && !day.left.length && <span className="tiny muted row gap-4"><Check size={13} aria-hidden />Tout est noté</span>}>
              <p className="small muted day-note">Tout est facultatif et s'enregistre au fur et à mesure.</p>
              <DayMeasures date={date} brief onReady={() => setMeasured(true)} />
              <Link className="more mt-8" to="/health?chart=mood">Voir mon évolution<ArrowRight size={14} aria-hidden /></Link>
            </Card>
            <DayHabits date={date} />
            <Card title="Quelques mots" icon={<NotebookPen size={16} />}>
              {day && (
                <div className="col gap-8 day-words" key={date}>
                  <AutoText multiline scope={date} label="Quelques mots sur la journée" placeholder="Une phrase suffit : ce qui a compté, ce que vous ressentez…" value={day.content} onSave={(d, content) => saveJournal(d, { content })} />
                  <Link className="more" to={isToday ? '/journal' : `/journal?date=${date}`}>Écrire plus longuement dans le Journal<ArrowRight size={14} aria-hidden /></Link>
                </div>
              )}
            </Card>
            {waiting}
          </div>
        )}

        <Card title="Planning" icon={<Clock size={16} />} className="planning" id="planning">
          <Timeline items={all} dayStart={prefs.dayStart} dayEnd={prefs.dayEnd} showNow={isToday} onEdit={setEdit} onAdd={(start) => setAdding({ date, start })} />
        </Card>
      </div>

      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
      {adding && <TaskEditor defaults={adding} onClose={() => setAdding(null)} />}
      {plan && (
        <Modal title="Proposition d'organisation" onClose={() => setPlan(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setPlan(null)}>Annuler</button>
            <button className="btn primary" disabled={!Object.keys(plan.placed).length} onClick={async () => {
              for (const [id, start] of Object.entries(plan.placed)) await updateTask(id, { start });
              setPlan(null);
              toast('Journée organisée');
            }}>Appliquer</button>
          </>}>
          <p className="small muted">Créneaux libres entre {prefs.dayStart} et {prefs.dayEnd}, 10 minutes de marge entre deux blocs. Vos événements et horaires existants ne bougent pas.</p>
          <div className="list">
            {Object.entries(plan.placed).sort((a, b) => a[1].localeCompare(b[1])).map(([id, start]) => {
              const t = all.find((x) => x.id === id)!;
              return <div className="item" key={id}><span className="tabular" style={{ fontWeight: 600, width: 50 }}>{start}</span><span className="grow ellipsis">{t.title}</span><span className="tiny faint">{durationLabel(t.duration)}</span></div>;
            })}
          </div>
          {!!plan.overflow.length && (
            <div className="notice"><AlertTriangle size={16} /><span>Ne tiennent pas dans la journée : {plan.overflow.map((id) => all.find((t) => t.id === id)?.title).join(', ')}. Reportez-les ou réduisez leur durée.</span></div>
          )}
        </Modal>
      )}
    </Page>
  );
}

function DayHabits({ date }: { date: string }) {
  const { open } = useEditors();
  const habits = useLiveQuery(() => db.habits.filter((h) => !h.archived).sortBy('order'), []);
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const done = doneByHabit(logs ?? []);
  const due = (habits ?? []).filter((h) => isDue(h, date));
  return (
    <Card title="Habitudes" icon={<Repeat size={16} />}>
      {due.length ? <div className="habit-list">{due.map((h) => <HabitTile key={h.id} habit={h} done={done.get(h.id) ?? new Set()} today={date} />)}</div>
        : habits && logs && (
          <div className="col gap-8">
            <p className="small muted">{habits.length ? 'Aucune habitude prévue ce jour-là.' : 'Vous n\'avez pas encore d\'habitude à suivre.'}</p>
            {!habits.length && <button className="btn sm self-start" onClick={() => open({ kind: 'habit' })}>Créer une habitude</button>}
          </div>
        )}
    </Card>
  );
}

function SortableTask({ task, leaving, onEdit, onTomorrow }: { task: Task; leaving: boolean; onEdit: () => void; onTomorrow: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, disabled: leaving });
  return (
    <div ref={setNodeRef} className={`sortable-item ${isDragging ? 'dragging' : ''}`} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <TaskRow task={task} onEdit={onEdit} leaving={leaving}
        handle={<button ref={setActivatorNodeRef} className="drag-handle" {...attributes} {...listeners} aria-label={`Déplacer : ${task.title}`}><GripVertical size={16} /></button>}
        extra={<button className="btn ghost sm icon" onClick={onTomorrow} title="Reporter au lendemain" aria-label={`Reporter au lendemain : ${task.title}`}><ArrowRight size={15} /></button>} />
    </div>
  );
}

// À rang égal, l'heure puis la date de création : la liste garde le même ordre à chaque ouverture.
const byOrder = (a: Task, b: Task) => a.order - b.order || (a.start ?? '99').localeCompare(b.start ?? '99') || a.createdAt - b.createdAt;
