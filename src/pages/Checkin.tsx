import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Check, NotebookPen, Repeat } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { saveJournal } from '../db/repo';
import { DayNav } from '../components/controls';
import { HabitTile } from '../components/habit';
import { Page, useEditors } from '../components/layout';
import { DayMeasures } from '../components/measures';
import { AutoText, Card } from '../components/ui';
import { checkinLeft } from '../lib/checkin';
import { cap, fmt } from '../lib/dates';
import { useIsMobile, useToday } from '../lib/hooks';
import { isDue } from '../lib/habits';
import { doneByHabit } from '../lib/stats';

/** Un seul écran pour tout ce qui se note chaque jour ; chaque réponse est rangée dans Santé, Habitudes ou Journal. */
export default function Checkin() {
  const today = useToday();
  const mobile = useIsMobile();
  const { open } = useEditors();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || today;
  const isToday = date === today;
  const loaded = useLiveQuery(async () => {
    const [health, page] = await Promise.all([db.health.get(date), db.journal.get(date)]);
    return { date, content: page?.content ?? '', left: checkinLeft(health, page) };
  }, [date]);
  const habits = useLiveQuery(() => db.habits.filter((h) => !h.archived).sortBy('order'), []);
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const day = loaded?.date === date ? loaded : null;
  const done = doneByHabit(logs ?? []);
  const due = (habits ?? []).filter((h) => isDue(h, date));

  return (
    <Page title="Point du jour" sub={mobile ? undefined : 'Tout ce qui se note chaque jour, au même endroit'} add={null}
      toolbar={<DayNav date={date} today={today} max={today} onChange={(d) => setParams(d === today ? {} : { date: d })} />}>
      <p className="checkin-intro muted">Notez ce que vous voulez, le reste peut rester vide. Vos réponses se rangent toutes seules dans Santé, Habitudes et Journal.</p>
      <div className="split checkin">
        <Card title={isToday ? 'Comment ça va ?' : cap(fmt(date, 'EEEE d MMMM'))}
          actions={day && !day.left.length && <span className="tiny muted row gap-4"><Check size={13} aria-hidden />Tout est noté</span>}>
          <DayMeasures date={date} brief />
          <Link className="more mt-8" to="/health?chart=mood">Voir mon évolution<ArrowRight size={14} aria-hidden /></Link>
        </Card>
        <div className="col gap-16">
          <Card title="Habitudes" icon={<Repeat size={16} />}>
            {due.length ? <div className="habit-list">{due.map((h) => <HabitTile key={h.id} habit={h} done={done.get(h.id) ?? new Set()} today={date} />)}</div>
              : habits && logs && (
                <div className="col gap-8">
                  <p className="small muted">{habits.length ? 'Aucune habitude prévue ce jour-là.' : 'Vous n\'avez pas encore d\'habitude à suivre.'}</p>
                  {!habits.length && <button className="btn sm self-start" onClick={() => open({ kind: 'habit' })}>Créer une habitude</button>}
                </div>
              )}
          </Card>
          <Card title="Quelques mots" icon={<NotebookPen size={16} />}>
            {day && (
              <div className="col gap-8 checkin-words" key={date}>
                <AutoText multiline scope={date} label="Quelques mots sur la journée" placeholder="Une phrase suffit : ce qui a compté, ce que vous ressentez…" value={day.content} onSave={(d, content) => saveJournal(d, { content })} />
                <Link className="more" to={isToday ? '/journal' : `/journal?date=${date}`}>Écrire plus longuement dans le Journal<ArrowRight size={14} aria-hidden /></Link>
              </div>
            )}
          </Card>
        </div>
      </div>
      <p className="tiny faint mt-16">Tout s'enregistre au fur et à mesure, sans bouton à presser.</p>
    </Page>
  );
}
