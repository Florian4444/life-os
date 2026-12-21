import { Flame } from 'lucide-react';
import { useState } from 'react';
import type { Habit } from '../db/schema';
import { toggleHabit } from '../db/repo';
import { range, weekStart } from '../lib/dates';
import { currentStreak } from '../lib/habits';
import { count } from '../lib/text';
import { HabitIcon } from './icons';
import { CheckBox, useToast } from './ui';

/** Habitude du jour : toute la tuile se coche. */
export function HabitTile({ habit: h, done, today }: { habit: Habit; done: Set<string>; today: string }) {
  const toast = useToast();
  const [pop, setPop] = useState(false);
  const on = done.has(today);
  const streak = currentStreak(h, done, today);
  // Habitude « n fois par semaine » : ce qui compte est l'avancée de la semaine, pas la journée.
  const f = h.frequency;
  const week = f.type === 'weekly' ? range(weekStart(today), today).filter((d) => done.has(d)).length : 0;
  const sub = f.type === 'weekly' ? `${week} sur ${f.times} cette semaine` : streak > 0 ? `${count(streak, 'jour')} d'affilée` : null;
  return (
    <button type="button" className={`habit-tile ${on ? 'on' : ''} ${pop ? 'pop' : ''}`} aria-pressed={on}
      onClick={async () => { setPop(!on); await toggleHabit(h, today); if (!on) toast(`${h.name} : fait`, { label: 'Annuler', run: () => toggleHabit(h, today) }); }}>
      <span className="tile-icon"><HabitIcon icon={h.icon} /></span>
      <span className="grow">
        <span className="ellipsis name">{h.name}</span>
        {sub && <span className="tiny muted ellipsis sub">{f.type !== 'weekly' && <Flame size={12} aria-hidden />}{sub}</span>}
      </span>
      <CheckBox on={on} round />
    </button>
  );
}
