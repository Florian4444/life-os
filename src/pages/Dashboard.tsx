import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Check, Eye, EyeOff, GripVertical, LayoutGrid } from 'lucide-react';
import { type CSSProperties, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BackupStrip } from '../components/backup';
import { Page } from '../components/layout';
import { useToast } from '../components/ui';
import { cap, fmt, greeting } from '../lib/dates';
import { dndFr } from '../lib/dnd';
import { useIsMobile, useToday } from '../lib/hooks';
import { DEFAULT_PREFS, HERO, MID_COLS, WIDGETS, packWidgets, setPrefs, usePrefs, type Prefs, type WidgetId } from '../lib/settings';
import {
  CheckinStrip, CoachWidget, DayHero, EventsWidget, FoldCtx, GoalsWidget, HabitsWidget, JournalWidget, StreakWidget, TasksWidget, WeekWidget, WellbeingWidget,
} from '../widgets/widgets';

const RENDER: Record<WidgetId, () => ReactNode> = {
  progress: () => <DayHero />,
  tasks: () => <TasksWidget />,
  goals: () => <GoalsWidget />,
  habits: () => <HabitsWidget />,
  wellbeing: () => <WellbeingWidget />,
  week: () => <WeekWidget />,
  streak: () => <StreakWidget />,
  journal: () => <JournalWidget />,
  coach: () => <CoachWidget />,
  events: () => <EventsWidget />,
};

// Sur mobile, les premières cartes sont ouvertes ; les suivantes tiennent sur une ligne et se déplient.
const OPEN_ON_MOBILE = 2;

const labelOf = (id: WidgetId) => WIDGETS.find((w) => w.id === id)!.label;
/** Largeurs de chaque carte sur ordinateur (--span) et sur tablette (--mid). */
function layoutOf(ids: WidgetId[]): Record<string, CSSProperties> {
  const wide = packWidgets(ids);
  const mid = packWidgets(ids, MID_COLS);
  return Object.fromEntries(ids.map((id) => [id, { '--span': wide[id], '--mid': mid[id] } as CSSProperties]));
}

export default function Dashboard() {
  const prefs = usePrefs();
  const today = useToday();
  const toast = useToast();
  const mobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const edit = params.has('edit');
  const setEdit = (v: boolean) => setParams(v ? { edit: '1' } : {}, { replace: true });
  if (!prefs) return null;
  const layout = prefs.widgets;
  const heroOn = layout.some((w) => w.id === HERO && w.visible);
  const ids = layout.filter((w) => w.visible && w.id !== HERO).map((w) => w.id);
  const styles = layoutOf(ids);

  return (
    <Page
      title={`${greeting()}${prefs.name ? `, ${prefs.name}` : ''}`}
      sub={cap(fmt(today, 'EEEE d MMMM'))}
      add={edit ? null : undefined}
      actions={edit
        ? <button className="btn primary" onClick={() => { setEdit(false); toast('Disposition enregistrée'); }}><Check size={16} />Terminer</button>
        : <button className="btn icon" onClick={() => setEdit(true)} aria-label="Personnaliser le tableau de bord" title="Personnaliser le tableau de bord"><LayoutGrid size={18} /></button>}
    >
      {edit ? <Arrange prefs={prefs} /> : (
        <>
          <BackupStrip />
          {heroOn && RENDER[HERO]()}
          <CheckinStrip />
          <div className="widgets">
            {ids.map((id, i) => (
              <div key={id} className="widget" style={styles[id]}>
                <FoldCtx.Provider value={mobile && i >= OPEN_ON_MOBILE}>{RENDER[id]()}</FoldCtx.Provider>
              </div>
            ))}
          </div>
          {!heroOn && !ids.length && <div className="empty"><strong>Toutes les cartes sont masquées</strong><button className="btn" onClick={() => setEdit(true)}>Personnaliser</button></div>}
        </>
      )}
    </Page>
  );
}

/** Personnalisation : un plan du tableau de bord, à l'échelle, où l'on déplace et masque les cartes. */
function Arrange({ prefs }: { prefs: Prefs }) {
  const layout = prefs.widgets;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const shown = layout.filter((w) => w.visible && w.id !== HERO).map((w) => w.id);
  const hidden = layout.filter((w) => !w.visible).map((w) => w.id);
  const styles = layoutOf(shown);
  const toggle = (id: WidgetId) => setPrefs({ widgets: layout.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)) });
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const at = (id: unknown) => layout.findIndex((w) => w.id === id);
    setPrefs({ widgets: arrayMove(layout, at(e.active.id), at(e.over.id)) });
  };
  const heroOn = !hidden.includes(HERO);
  return (
    <div className="arrange">
      <p className="muted">Déplacez les cartes par leur poignée, masquez celles qui ne vous servent pas. Les largeurs s'ajustent seules et tout est enregistré au fur et à mesure.</p>
      {heroOn && (
        <div className="slot fixed">
          <span className="grow"><strong className="ellipsis">{labelOf(HERO)}</strong><span className="tiny muted">Toujours en tête</span></span>
          <button className="btn ghost icon" onClick={() => toggle(HERO)} aria-label={`Masquer : ${labelOf(HERO)}`} title="Masquer"><Eye size={18} /></button>
        </div>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={dndFr(shown, (id) => labelOf(id as WidgetId))}>
        <SortableContext items={shown} strategy={rectSortingStrategy}>
          <div className="widgets">{shown.map((id) => <Slot key={id} id={id} size={styles[id]} onHide={() => toggle(id)} />)}</div>
        </SortableContext>
      </DndContext>
      {!!hidden.length && (
        <div className="col">
          <h2 className="eyebrow">Cartes masquées</h2>
          <div className="row wrap">
            {hidden.map((id) => <button key={id} className="btn" onClick={() => toggle(id)} aria-label={`Afficher : ${labelOf(id)}`}><EyeOff size={16} className="faint" />{labelOf(id)}</button>)}
          </div>
        </div>
      )}
      <button className="btn ghost sm" onClick={() => setPrefs({ widgets: DEFAULT_PREFS.widgets })}>Revenir à la disposition d'origine</button>
    </div>
  );
}

function Slot({ id, size, onHide }: { id: WidgetId; size: CSSProperties; onHide: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={setNodeRef} className={`widget slot ${isDragging ? 'dragging' : ''}`} style={{ ...size, transform: CSS.Translate.toString(transform), transition }}>
      <button ref={setActivatorNodeRef} className="drag-handle" {...attributes} {...listeners} aria-label={`Déplacer : ${labelOf(id)}`}><GripVertical size={18} /></button>
      <strong className="grow ellipsis">{labelOf(id)}</strong>
      <button className="btn ghost icon" onClick={onHide} aria-label={`Masquer : ${labelOf(id)}`} title="Masquer"><Eye size={18} /></button>
    </div>
  );
}
