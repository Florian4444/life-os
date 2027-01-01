import type { CSSProperties } from 'react';
import type { Task } from '../db/schema';
import { areaColor } from '../lib/areas';
import { durationLabel, nowMinutes, toHHMM, toMinutes } from '../lib/dates';
import { useIsMobile } from '../lib/hooks';

const MIN_BLOCK = 30; // minutes : hauteur minimale d'un bloc, pour que son titre reste lisible

/** Planning horaire d'une journée : une heure libre se touche pour y placer une tâche. */
export function Timeline({ items, dayStart, dayEnd, showNow, onEdit, onAdd }: {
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
