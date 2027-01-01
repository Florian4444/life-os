import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Moon, Smile, Utensils, Zap, type LucideIcon } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { db } from '../db/db';
import { saveHealth, saveMood } from '../db/repo';
import { dayMood } from '../lib/mood';
import { usePrefs } from '../lib/settings';
import { dec } from '../lib/text';
import { ENERGY_LABELS, MEAL_LABELS, MOOD_LABELS, SLEEP_LABELS } from './icons';
import { AutoText, Rating, Stepper } from './ui';

/**
 * Mesures d'un jour, enregistrées au fur et à mesure : le même réglage dans Point du jour et dans Santé.
 * `brief` : l'essentiel, sans la qualité du sommeil ni les précisions.
 */
export function DayMeasures({ date, brief, onReady }: { date: string; brief?: boolean; onReady?: () => void }) {
  const prefs = usePrefs();
  const loaded = useLiveQuery(async () => {
    const [entry, page] = await Promise.all([db.health.get(date), db.journal.get(date)]);
    return { date, entry, mood: dayMood(entry, page) };
  }, [date]);
  const ready = !!prefs && loaded?.date === date;
  useEffect(() => { if (ready) onReady?.(); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!prefs) return null;
  const goals = prefs.goals;
  const entry = ready ? loaded.entry : undefined;
  const mood = ready ? loaded.mood : null;
  const set = (p: Parameters<typeof saveHealth>[1]) => saveHealth(date, p);
  return (
    <div className="measures">
      <Measure icon={Moon} label="Sommeil" hint={`Objectif : ${dec(goals.sleep)} h`} onClear={entry?.sleepHours != null ? () => set({ sleepHours: null }) : undefined}>
        <Stepper label="Sommeil" value={entry?.sleepHours} start={goals.sleep} step={0.5} max={16} format={(v) => `${dec(v)} h`} onChange={(sleepHours) => set({ sleepHours })} />
      </Measure>
      {!brief && (
        <Measure wide label="Qualité du sommeil" hint={level(entry?.sleepQuality, SLEEP_LABELS)}>
          <Rating bare label="Qualité du sommeil" value={entry?.sleepQuality} labels={SLEEP_LABELS} onChange={(sleepQuality) => set({ sleepQuality })} />
        </Measure>
      )}
      <Measure wide icon={Zap} label="Énergie" hint={level(entry?.energy, ENERGY_LABELS)}>
        <Rating bare kind="energy" label="Énergie" value={entry?.energy} labels={ENERGY_LABELS} onChange={(energy) => set({ energy })} />
      </Measure>
      <Measure wide icon={Smile} label="Humeur" hint={level(mood, MOOD_LABELS)}>
        <Rating bare label="Humeur" value={mood} labels={MOOD_LABELS} onChange={(m) => saveMood(date, m)} />
      </Measure>
      <Measure wide icon={Utensils} label="Qualité de repas" hint={level(entry?.mealQuality, MEAL_LABELS)}>
        <Rating bare label="Qualité de repas" value={entry?.mealQuality} labels={MEAL_LABELS} onChange={(mealQuality) => set({ mealQuality })} />
      </Measure>
      <Measure icon={Activity} label="Activité" hint={`Objectif : ${goals.activity} min`} onClear={entry?.activityMinutes != null ? () => set({ activityMinutes: null }) : undefined}>
        <Stepper label="Activité physique" value={entry?.activityMinutes} start={goals.activity} step={5} max={600} format={(v) => `${v} min`} onChange={(activityMinutes) => set({ activityMinutes })} />
      </Measure>
      {!brief && ready && (
        <div className="measure-texts" key={date}>
          <AutoText scope={date} label="Type d'activité" placeholder="Type d'activité (marche, yoga…)" value={entry?.activityType ?? ''} onSave={(d, activityType) => saveHealth(d, { activityType })} />
          <AutoText scope={date} label="Note du jour" placeholder="Note : douleurs, stress, contexte…" value={entry?.note ?? ''} onSave={(d, note) => saveHealth(d, { note })} />
        </div>
      )}
    </div>
  );
}

const level = (v: number | null | undefined, labels: string[]) => (v ? <span className="set">{labels[v - 1]}</span> : 'Non renseigné');

/** Une mesure : intitulé et précision à gauche, réglage à droite (dessous sur mobile pour les échelles, `wide`). */
function Measure({ icon: Icon, label, hint, wide, onClear, children }: {
  icon?: LucideIcon; label: string; hint?: ReactNode; wide?: boolean; children: ReactNode;
  onClear?: () => void; // retire la valeur : le jour redevient « non saisi » et ne compte plus dans les moyennes (zéro, lui, compte)
}) {
  return (
    <div className={`measure ${wide ? 'wide' : ''} ${Icon ? '' : 'sub'}`}>
      <span className="measure-icon" aria-hidden>{Icon && <Icon size={18} />}</span>
      <div className="measure-text">
        <span className="name">{label}</span><span className="tiny muted">{hint}</span>
        {onClear && <button type="button" className="measure-clear" onClick={onClear} aria-label={`Retirer la saisie : ${label}`}>Retirer la saisie</button>}
      </div>
      {children}
    </div>
  );
}
