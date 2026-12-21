import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle, ArrowRight, CalendarArrowUp, ChevronLeft, ChevronRight, Clock, CornerDownLeft, GripVertical, Inbox, Lightbulb, ListTodo, Wand2,
} from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Task } from '../db/schema';
import { createTask, reorderTasks, updateTask } from '../db/repo';
import { TaskEditor, TaskRow } from '../components/editors';
import { DatePicker } from '../components/controls';
import { Page } from '../components/layout';
import { Card, Empty, Modal, Progress, useToast } from '../components/ui';
import {
  cap, durationLabel, fmt, nowMinutes, shiftKey, toHHMM, toMinutes,
} from '../lib/dates';
import { areaColor } from '../lib/areas';
import { dayLoad, overlaps, planDay } from '../lib/planner';
import { useIsMobile, useJustDone, useToday } from '../lib/hooks';
import { usePrefs } from '../lib/settings';
import { count } from '../lib/text';

export default function Today() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || today;
  const setDate = (d: string) => setParams(d === today ? {} : { date: d });
  const prefs = usePrefs();
  const toast = useToast();
  const tasks = useLiveQuery(() => db.tasks.where('date').equals(date).toArray(), [date]);
  const inbox = useLiveQuery(() => db.tasks.filter((t) => t.date === null && !t.done).toArray(), []);
  const overdue = useLiveQuery(() => db.tasks.where('date').below(today).filter((t) => !t.done && t.kind === 'task').toArray(), [today]);
  const health = useLiveQuery(() => db.health.get(date), [date]);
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
  if (health?.energy && health.energy <= 2 && todo.length) suggestions.push({ icon: Lightbulb, text: 'Énergie basse aujourd\'hui : une seule tâche exigeante, idéalement tôt, puis des tâches légères.' });
  if (!suggestions.length && todo.length) suggestions.push({ icon: Lightbulb, text: 'Commencez par la tâche la plus importante avant d\'ouvrir vos messages.' });

  const list = listed.length ? (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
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

  return (
    <Page title={isToday ? 'Aujourd\'hui' : cap(fmt(date, 'EEEE d MMMM'))} 
      add={{ label: 'Nouvelle tâche', run: () => setAdding({ date }) }}
      toolbar={
        <div className="date-nav">
          <button className="btn icon" onClick={() => setDate(shiftKey(date, -1))} aria-label="Jour précédent"><ChevronLeft size={18} /></button>
          <DatePicker compact label="Jour affiché" value={date} onChange={(d) => d && setDate(d)} />
          <button className="btn icon" onClick={() => setDate(shiftKey(date, 1))} aria-label="Jour suivant"><ChevronRight size={18} /></button>
          {!isToday && <button className="btn" onClick={() => setDate(today)}>Aujourd'hui</button>}
        </div>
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

      <div className="split today">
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

          {!!inbox?.length && (
            <Card title="À planifier" icon={<Inbox size={16} />} actions={<span className="small faint tabular">{inbox.length}</span>}>
              <div className="list tasks">
                {inbox.slice(0, 8).map((t) => (
                  <TaskRow key={t.id} task={t} onEdit={() => setEdit(t)}
                    extra={<button className="btn ghost sm icon" onClick={async () => { await updateTask(t.id, { date }); toast(isToday ? 'Planifiée aujourd\'hui' : 'Planifiée ce jour'); }} title="Planifier ce jour" aria-label={`Planifier ce jour : ${t.title}`}><CalendarArrowUp size={15} /></button>} />
                ))}
                {inbox.length > 8 && <p className="small muted more-line">Et {count(inbox.length - 8, 'autre tâche')} sans date</p>}
              </div>
            </Card>
          )}
        </div>

        <Card title="Planning" icon={<Clock size={16} />} className="planning">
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

const MIN_BLOCK = 30; // minutes : hauteur minimale d'un bloc, pour que son titre reste lisible

function Timeline({ items, dayStart, dayEnd, showNow, onEdit, onAdd }: {
  items: Task[]; dayStart: string; dayEnd: string; showNow: boolean; onEdit: (t: Task) => void; onAdd: (start: string) => void;
}) {
  const HOUR = useIsMobile() ? 48 : 52;
  const timed = items.filter((t) => t.start);
  const first = Math.min(Math.floor(toMinutes(dayStart) / 60), ...timed.map((t) => Math.floor(toMinutes(t.start!) / 60)));
  const last = Math.max(Math.ceil(toMinutes(dayEnd) / 60), ...timed.map((t) => Math.ceil((toMinutes(t.start!) + t.duration) / 60)));
  const hours = Array.from({ length: Math.max(1, last - first) }, (_, i) => first + i);
  const now = nowMinutes();
  const y = (m: number) => ((m - first * 60) / 60) * HOUR;
  // Colonnes pour les éléments qui se chevauchent.
  const sorted = [...timed].sort((a, b) => a.start!.localeCompare(b.start!));
  const cols: Record<string, { i: number; n: number }> = {};
  const ends: number[] = [];
  for (const t of sorted) {
    const s = toMinutes(t.start!);
    let c = ends.findIndex((e) => e <= s);
    if (c === -1) { c = ends.length; ends.push(0); }
    ends[c] = s + Math.max(MIN_BLOCK, t.duration);
    cols[t.id] = { i: c, n: 1 };
  }
  for (const t of sorted) {
    const s = toMinutes(t.start!);
    const e = s + Math.max(MIN_BLOCK, t.duration);
    const n = sorted.filter((o) => { const os = toMinutes(o.start!); return os < e && os + Math.max(MIN_BLOCK, o.duration) > s; }).length;
    cols[t.id].n = Math.max(1, n);
  }
  return (
    <div>
      <p className="small muted timeline-hint">{timed.length ? 'Choisissez une heure libre pour y placer une tâche.' : 'Rien n\'a encore d\'horaire. Choisissez une heure, ou laissez « Organiser » remplir vos créneaux libres.'}</p>
      <div className="timeline" style={{ height: hours.length * HOUR }}>
        {hours.map((h) => (
          <button className="hour" key={h} tabIndex={-1} style={{ height: HOUR }} onClick={() => onAdd(toHHMM((h % 24) * 60))} aria-label={`Ajouter à ${h % 24} h`}>
            <span>{String(h % 24).padStart(2, '0')}:00</span>
          </button>
        ))}
        {timed.map((t) => {
          const { i, n } = cols[t.id];
          const w = 100 / n;
          const height = (Math.max(MIN_BLOCK, t.duration) / 60) * HOUR - 3;
          return (
            <button key={t.id} className={`block ${t.kind === 'event' ? 'event' : ''} ${t.done && t.kind === 'task' ? 'done' : ''} ${height < 40 ? 'short' : ''}`}
              style={{ top: y(toMinutes(t.start!)) + 1, height, left: `calc(${i * w}% + 8px)`, width: `calc(${w}% - 12px)`, '--area': areaColor(t.area) } as CSSProperties}
              onClick={() => onEdit(t)}>
              <span className="ellipsis name">{t.title}</span>
              <span className="tiny muted tabular">{t.start}{n === 1 && ` · ${durationLabel(t.duration)}`}</span>
            </button>
          );
        })}
        {showNow && now >= first * 60 && now <= last * 60 && <div className="now" style={{ top: y(now) }}><span className="sr-only">Maintenant</span></div>}
      </div>
    </div>
  );
}
