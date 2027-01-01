import { ArrowUp, CalendarClock, Hourglass, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import type { AreaId, Goal, GoalStep, Habit, HabitFrequency, Horizon, Priority, Task } from '../db/schema';
import {
  createGoal, createHabit, createTask, deleteGoal, deleteHabit, deleteTask, toggleTask, updateGoal, updateHabit, updateTask,
} from '../db/repo';
import { areaColor, areaLabel } from '../lib/areas';
import { durationLabel, fmtShort, shiftKey, todayKey } from '../lib/dates';
import { HORIZONS } from '../lib/goals';
import { uid } from '../lib/id';
import { DatePicker, NumberField, Select, Slider, Switch, TimePicker } from './controls';
import { HABIT_ICONS, HabitIcon, PriorityTag } from './icons';
import { AreaSelect, Check2, Field, Modal, PrioritySelect, Seg, useConfirm, useToast } from './ui';

/* ---------- Tâche / événement ---------- */

export function TaskEditor({ task, defaults, onClose }: { task?: Task; defaults?: Partial<Task>; onClose: () => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const goals = useLiveQuery(() => db.goals.where('status').equals('active').toArray(), []);
  const [f, setF] = useState<Partial<Task>>(() => task ?? {
    title: '', kind: 'task', date: todayKey(), start: null, duration: 30, priority: 'medium', area: 'personal', notes: '', reminder: null, goalId: null, ...defaults,
  });
  const set = (p: Partial<Task>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!f.title?.trim()) return;
    const data = { ...f, title: f.title.trim() };
    if (task) await updateTask(task.id, data);
    else await createTask(data as Task);
    toast(task ? 'Modifications enregistrées' : f.kind === 'event' ? 'Événement ajouté' : 'Tâche ajoutée');
    onClose();
  };
  return (
    <Modal title={task ? 'Modifier' : f.kind === 'event' ? 'Nouvel événement' : 'Nouvelle tâche'} onClose={onClose}
      footer={<>
        {task && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${task.title} » ?`)) { await deleteTask(task); toast('Supprimé'); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn primary" onClick={save} disabled={!f.title?.trim()}>{task ? 'Enregistrer' : 'Ajouter'}</button>
      </>}>
      <Seg value={f.kind ?? 'task'} onChange={(kind) => set({ kind, ...(kind === 'event' && !f.start ? { start: '12:00', priority: 'high' } : {}) })}
        options={[{ id: 'task', label: 'Tâche' }, { id: 'event', label: 'Événement important' }]} />
      <input className="input title" data-autofocus aria-label="Intitulé" placeholder={f.kind === 'event' ? 'Nom de l\'événement' : 'Que faut-il faire ?'} value={f.title ?? ''}
        onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      <div className="grid grid-fields">
        <Field label="Date"><DatePicker value={f.date ?? null} clearable onChange={(date) => set({ date, ...(date ? {} : { start: null, reminder: null }) })} /></Field>
        <Field label="Heure"><TimePicker value={f.start ?? null} clearable onChange={(start) => set({ start, ...(start ? {} : { reminder: null }) })} /></Field>
        <Field label="Durée" group><NumberField label="Durée en minutes" unit="min" min={5} max={1440} step={5} value={f.duration ?? 30} onChange={(v) => set({ duration: v ?? 30 })} /></Field>
      </div>
      <div className="row gap-4 wrap">
        {[{ l: 'Aujourd\'hui', d: todayKey() }, { l: 'Demain', d: shiftKey(todayKey(), 1) }, { l: 'Sans date', d: null }].map((x) => (
          <button key={x.l} type="button" className={`btn sm ${(f.date ?? null) === x.d ? 'on' : ''}`} aria-pressed={(f.date ?? null) === x.d}
            onClick={() => set({ date: x.d, ...(x.d ? {} : { start: null, reminder: null }) })}>{x.l}</button>
        ))}
      </div>
      <Field label="Priorité" group><PrioritySelect value={f.priority ?? 'medium'} onChange={(priority: Priority) => set({ priority })} /></Field>
      <div className="grid grid-2">
        <Field label="Domaine"><AreaSelect value={f.area ?? 'personal'} onChange={(area: AreaId) => set({ area })} /></Field>
        <Field label={f.start ? 'Rappel' : 'Rappel (choisissez d\'abord une heure)'}>
          <Select value={f.reminder ?? -1} disabled={!f.start} onChange={(v) => set({ reminder: v === -1 ? null : v })}
            options={[{ id: -1, label: 'Aucun' }, { id: 0, label: 'À l\'heure' }, { id: 10, label: '10 min avant' }, { id: 30, label: '30 min avant' }, { id: 60, label: '1 h avant' }]} />
        </Field>
      </div>
      {f.kind === 'task' && !!goals?.length && (
        <Field label="Contribue à l'objectif">
          <Select value={f.goalId ?? ''} onChange={(v) => set({ goalId: v || null })} options={[{ id: '', label: 'Aucun' }, ...goals.map((g) => ({ id: g.id, label: g.title }))]} />
        </Field>
      )}
      <Field label="Notes">
        <textarea className="textarea" rows={2} style={{ minHeight: 60 }} value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      {node}
    </Modal>
  );
}

/**
 * Ligne de tâche. L'heure, la durée et la priorité ont chacune leur place : en colonnes quand la liste est large,
 * sur une seconde ligne quand elle est étroite (voir .task dans app.css).
 */
export function TaskRow({ task, onEdit, showDate, handle, extra, leaving }: {
  task: Task; onEdit: () => void; showDate?: boolean; handle?: React.ReactNode; extra?: React.ReactNode; leaving?: boolean;
}) {
  const toast = useToast();
  const isEvent = task.kind === 'event';
  const done = task.done && !isEvent;
  return (
    <div className={`task ${done ? 'done' : ''} ${leaving ? 'leaving' : ''}`}>
      {handle}
      {isEvent
        ? <span className="check static" title="Événement"><CalendarClock size={18} aria-label="Événement" /></span>
        : <Check2 on={task.done} label={task.done ? 'Marquer comme à faire' : 'Marquer comme terminée'} onClick={async () => {
          await toggleTask(task);
          if (!task.done) toast('Tâche terminée', { label: 'Annuler', run: () => toggleTask({ ...task, done: true }) });
        }} />}
      <button className="task-main" onClick={onEdit} aria-label={`Modifier : ${task.title}`}>
        <span className="task-title"><span>{task.title}</span></span>
        <span className="task-meta">
          <span className="task-time tabular">{task.start ?? <span className="none">–</span>}</span>
          <span className="task-dur tabular"><Hourglass size={12} aria-hidden />{durationLabel(task.duration)}</span>
          {!isEvent && <PriorityTag priority={task.priority} />}
          <span className="task-area"><span className="dot" style={{ background: areaColor(task.area) }} /><span>{areaLabel(task.area)}</span></span>
          {showDate && <span>{task.date ? fmtShort(task.date) : 'Sans date'}</span>}
        </span>
      </button>
      <span className="task-actions">{extra}<button className="btn ghost sm icon edit" onClick={onEdit} aria-label={`Modifier ${task.title}`} title="Modifier"><Pencil size={15} /></button></span>
    </div>
  );
}

/* ---------- Objectif ---------- */

export function GoalEditor({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Goal>>(() => goal ?? {
    title: '', description: '', area: 'personal', scope: 'personal', horizon: 'month', targetDate: null, pinned: false, steps: [], manualProgress: 0,
  });
  const [step, setStep] = useState('');
  const set = (p: Partial<Goal>) => setF((x) => ({ ...x, ...p }));
  const steps = f.steps ?? [];
  const addStep = () => {
    if (!step.trim()) return;
    set({ steps: [...steps, { id: uid(), title: step.trim(), done: false, doneAt: null }] });
    setStep('');
  };
  const save = async () => {
    if (!f.title?.trim()) return;
    if (goal) await updateGoal(goal.id, { ...f, title: f.title.trim() });
    else await createGoal({ ...f, title: f.title.trim() });
    toast(goal ? 'Objectif mis à jour' : 'Objectif créé');
    onClose();
  };
  return (
    <Modal wide title={goal ? 'Modifier l\'objectif' : 'Nouvel objectif'} onClose={onClose}
      footer={<>
        {goal && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer l'objectif « ${goal.title} » et ses étapes ?`)) { await deleteGoal(goal); toast('Objectif supprimé'); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn primary" onClick={save} disabled={!f.title?.trim()}>{goal ? 'Enregistrer' : 'Créer'}</button>
      </>}>
      <input className="input title" data-autofocus aria-label="Intitulé" placeholder="Quel est votre objectif ?" value={f.title ?? ''} onChange={(e) => set({ title: e.target.value })} />
      <textarea className="textarea" style={{ minHeight: 60 }} placeholder="Pourquoi est-ce important pour vous ? (facultatif)" value={f.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
      <div className="row wrap gap-12">
        <Seg value={f.horizon ?? 'month'} onChange={(horizon: Horizon) => set({ horizon })} options={HORIZONS.map((h) => ({ id: h.id, label: h.label }))} />
        <Seg value={f.scope ?? 'personal'} onChange={(scope) => set({ scope })} options={[{ id: 'personal', label: 'Personnel' }, { id: 'professional', label: 'Professionnel' }]} />
      </div>
      <div className="grid grid-2">
        <Field label="Domaine"><AreaSelect value={f.area ?? 'personal'} onChange={(area) => set({ area })} /></Field>
        <Field label="Échéance"><DatePicker label="Échéance" value={f.targetDate ?? null} clearable onChange={(targetDate) => set({ targetDate })} /></Field>
      </div>
      <Switch on={!!f.pinned} onChange={(pinned) => set({ pinned })} hint="Affiché en premier sur le tableau de bord">Objectif prioritaire</Switch>
      <div className="col">
        <span className="small muted" style={{ fontWeight: 550 }}>Étapes ({steps.filter((s) => s.done).length}/{steps.length})</span>
        <div className="list">
          {steps.map((s: GoalStep, i) => (
            <div className="item" key={s.id}>
              <Check2 on={s.done} label="Étape faite" onClick={() => set({ steps: steps.map((x) => x.id === s.id ? { ...x, done: !x.done, doneAt: !x.done ? Date.now() : null } : x) })} />
              <input className="input bare grow" value={s.title} onChange={(e) => set({ steps: steps.map((x) => x.id === s.id ? { ...x, title: e.target.value } : x) })} />
              <div className="row gap-4">
                <button className="btn ghost sm icon" disabled={i === 0} aria-label="Monter l'étape" onClick={() => { const a = [...steps]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; set({ steps: a }); }}><ArrowUp size={14} /></button>
                <button className="btn ghost sm icon" aria-label="Retirer l'étape" onClick={() => set({ steps: steps.filter((x) => x.id !== s.id) })}><X size={14} /></button>
              </div>
            </div>
          ))}
        </div>
        <div className="row">
          <input className="input" placeholder="Ajouter une étape concrète…" value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } }} />
          <button className="btn" onClick={addStep}><Plus size={15} />Ajouter</button>
        </div>
        {!steps.length && (
          <Field label={`Avancement manuel : ${f.manualProgress ?? 0} %`}>
            <Slider value={f.manualProgress ?? 0} label="Avancement" format={(v) => `${v} %`} onChange={(manualProgress) => set({ manualProgress })} />
          </Field>
        )}
      </div>
      {node}
    </Modal>
  );
}

/* ---------- Habitude ---------- */

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export function HabitEditor({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Habit>>(() => habit ?? { name: '', icon: '✨', area: 'personal', frequency: { type: 'daily' }, reminderTime: null });
  const set = (p: Partial<Habit>) => setF((x) => ({ ...x, ...p }));
  const freq = f.frequency as HabitFrequency;
  const save = async () => {
    if (!f.name?.trim()) return;
    if (freq.type === 'weekdays' && !freq.days.length) return;
    if (habit) await updateHabit(habit.id, { ...f, name: f.name.trim() });
    else await createHabit({ ...f, name: f.name.trim() });
    toast(habit ? 'Habitude mise à jour' : 'Habitude créée');
    onClose();
  };
  return (
    <Modal title={habit ? 'Modifier l\'habitude' : 'Nouvelle habitude'} onClose={onClose}
      footer={<>
        {habit && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${habit.name} » et tout son historique ? Pour la mettre en pause sans perdre l'historique, archivez-la.`)) { await deleteHabit(habit); toast('Habitude supprimée'); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
        {habit && <button className="btn" onClick={async () => { await updateHabit(habit.id, { archived: !habit.archived }); toast(habit.archived ? 'Habitude réactivée' : 'Habitude archivée'); onClose(); }}>{habit.archived ? 'Réactiver' : 'Archiver'}</button>}
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn primary" onClick={save} disabled={!f.name?.trim()}>{habit ? 'Enregistrer' : 'Créer'}</button>
      </>}>
      <div className="row">
        <span className="tile-icon lg"><HabitIcon icon={f.icon ?? '✨'} size={22} /></span>
        <input className="input title" data-autofocus aria-label="Nom de l'habitude" placeholder="Ex. Méditer 10 minutes" value={f.name ?? ''} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <div className="icon-grid" role="group" aria-label="Icône">
        {HABIT_ICONS.map((h) => <button key={h.key} type="button" className={f.icon === h.key ? 'on' : ''} onClick={() => set({ icon: h.key })} aria-pressed={f.icon === h.key} aria-label={h.label} title={h.label}><HabitIcon icon={h.key} /></button>)}
      </div>
      <Field label="Fréquence" group>
        <Seg value={freq.type} onChange={(type) => set({ frequency: type === 'daily' ? { type } : type === 'weekly' ? { type, times: 3 } : { type, days: [1, 2, 3, 4, 5] } })}
          options={[{ id: 'daily', label: 'Chaque jour' }, { id: 'weekdays', label: 'Certains jours' }, { id: 'weekly', label: 'Par semaine' }]} />
      </Field>
      {freq.type === 'weekdays' && (
        <div className="week-dots">
          {DAYS.map((d, i) => {
            const on = freq.days.includes(i + 1);
            return <button type="button" key={i} className={on ? 'done' : ''} aria-pressed={on}
              onClick={() => set({ frequency: { type: 'weekdays', days: on ? freq.days.filter((x) => x !== i + 1) : [...freq.days, i + 1] } })}>{d}</button>;
          })}
        </div>
      )}
      {freq.type === 'weekly' && (
        <Seg value={freq.times} onChange={(times) => set({ frequency: { type: 'weekly', times } })} options={[1, 2, 3, 4, 5, 6].map((n) => ({ id: n, label: `${n} fois` }))} />
      )}
      <div className="grid grid-2">
        <Field label="Domaine"><AreaSelect value={f.area ?? 'personal'} onChange={(area) => set({ area })} /></Field>
        <Field label="Rappel (facultatif)"><TimePicker label="Rappel" value={f.reminderTime ?? null} clearable onChange={(reminderTime) => set({ reminderTime })} /></Field>
      </div>
      {node}
    </Modal>
  );
}
