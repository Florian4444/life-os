import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle, CalendarRange, Check, CheckCircle2, ChevronLeft, ChevronRight, Lightbulb, MessageCircleQuestion, ShieldCheck, ThumbsUp, type Info,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { saveNote, saveReview, updateTask } from '../db/repo';
import { Page } from '../components/layout';
import { Card, Empty, Field, Progress, Stats, Tabs, useToast } from '../components/ui';
import {
  REVIEW_QUESTIONS, dataCoverage, insights, planWeek, reflectionQuestions, weekSnapshot, type Tone,
} from '../lib/coach';
import { cap, durationLabel, fmt, fmtShort, isoDay, shiftKey, weekStart } from '../lib/dates';
import { useIsMobile, useSnapshot, useToday } from '../lib/hooks';
import { usePrefs } from '../lib/settings';
import { count } from '../lib/text';
import { Slider } from '../components/controls';
import { PriorityTag } from '../components/icons';

type Tab = 'analysis' | 'review' | 'week' | 'reflect';
const TABS: { id: Tab; label: string }[] = [{ id: 'analysis', label: 'Conseils' }, { id: 'review', label: 'Bilan' }, { id: 'week', label: 'Ma semaine' }, { id: 'reflect', label: 'Réflexion' }];

export default function Coach() {
  const [params, setParams] = useSearchParams();
  const mobile = useIsMobile();
  const tab = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'analysis';
  return (
    <Page title="Coach" sub={mobile ? undefined : 'Des conseils tirés uniquement de vos données'} add={null}>
      <Tabs label="Coach" value={tab} onChange={(t) => setParams(t === 'analysis' ? {} : { tab: t })} options={TABS} />
      {tab === 'analysis' && <Analysis />}
      {tab === 'review' && <Review />}
      {tab === 'week' && <WeekPlan />}
      {tab === 'reflect' && <Reflect />}
    </Page>
  );
}

const GROUPS: { tone: Tone; title: string; icon: typeof Info }[] = [
  { tone: 'attention', title: 'À surveiller', icon: AlertTriangle },
  { tone: 'info', title: 'Suggestions', icon: Lightbulb },
  { tone: 'positive', title: 'Points forts', icon: ThumbsUp },
];

function Analysis() {
  const s = useSnapshot();
  const prefs = usePrefs();
  if (!s || !prefs) return null;
  const ins = insights(s, prefs);
  const cov = dataCoverage(s);
  const sources: [string, string | number][] = [
    ['Jours avec des saisies', `${cov.active} sur ${cov.days}`],
    ['Tâches', s.tasks.filter((t) => t.kind === 'task').length],
    ['Événements', s.tasks.filter((t) => t.kind === 'event').length],
    ['Habitudes actives', s.habits.filter((h) => !h.archived).length],
    ['Objectifs en cours', s.goals.filter((g) => g.status === 'active').length],
    ['Saisies santé', s.health.length],
    ['Pages de journal', s.journal.length],
  ];
  return (
    <div className="split">
      <div className="col gap-16">
        {GROUPS.map((g) => ({ ...g, list: ins.filter((i) => i.tone === g.tone) })).filter((g) => g.list.length).map((g) => (
          <Card key={g.tone} className={`insights ${g.tone}`} title={g.title} icon={<g.icon size={17} />} actions={<span className="small muted">{g.list.length}</span>}>
            {g.list.map((i) => (
              <article key={i.id} className="insight">
                <h3>{i.title}</h3>
                <p className="muted">{i.detail}</p>
                <p className="basis">{i.basis}</p>
                {i.action && <Link to={i.action.to} className="btn sm">{i.action.label}</Link>}
              </article>
            ))}
          </Card>
        ))}
        {!ins.length && <div className="card"><Empty icon={<CheckCircle2 size={20} />} title="Rien à signaler">Vos données récentes ne montrent rien de particulier. Continuez ainsi.</Empty></div>}
      </div>
      <Card title="Ce que le coach regarde" icon={<ShieldCheck size={17} />}>
        <dl className="facts">{sources.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="num">{v}</dd></div>)}</dl>
        <p className="small muted mt-16">Chaque conseil cite les chiffres sur lesquels il repose. Le coach ne lit que ce que vous avez saisi ici, n'invente rien, et tout se calcule sur votre appareil.</p>
      </Card>
    </div>
  );
}

function Review() {
  const s = useSnapshot();
  const today = useToday();
  const toast = useToast();
  // Le bilan porte sur la semaine en cours à partir du vendredi, sinon sur la semaine précédente.
  const [week, setWeek] = useState(() => (isoDay(today) >= 5 ? weekStart(today) : shiftKey(weekStart(today), -7)));
  const loaded = useLiveQuery(async () => ({ week, review: await db.reviews.get(week) }), [week]);
  const existing = loaded?.week === week ? loaded.review : undefined;
  // Réponses en cours de saisie, gardées par semaine : changer de semaine ne perd rien.
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  if (!s) return null;
  const answers = drafts[week] ?? existing?.answers ?? {};
  const snap = weekSnapshot(s, week, today);
  const n = (v: number | null) => (v === null ? '–' : v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }));
  return (
    <div className="col gap-16">
      <div className="date-nav week-nav">
        <button className="btn icon" onClick={() => setWeek(shiftKey(week, -7))} aria-label="Semaine précédente"><ChevronLeft size={18} /></button>
        <strong aria-live="polite">Du {fmtShort(week)} au {fmtShort(shiftKey(week, 6))}</strong>
        <button className="btn icon" onClick={() => setWeek(shiftKey(week, 7))} disabled={week >= weekStart(today)} aria-label="Semaine suivante"><ChevronRight size={18} /></button>
        {existing && !drafts[week] && <span className="small muted row gap-4 hide-sm"><Check size={14} />Bilan enregistré</span>}
      </div>
      <Stats items={[
        { label: 'Tâches faites', value: snap.tasksTotal ? <>{snap.tasksDone}<small> sur {snap.tasksTotal}</small></> : '–' },
        { label: 'Habitudes tenues', value: snap.habitRate === null ? '–' : `${Math.round(snap.habitRate * 100)} %` },
        { label: 'Sommeil moyen', value: <>{n(snap.sleep)}{snap.sleep !== null && <small> h</small>}</> },
        { label: 'Énergie moyenne', value: <>{n(snap.energy)}{snap.energy !== null && <small> sur 5</small>}</> },
        { label: 'Activité', value: snap.activity === null ? '–' : durationLabel(snap.activity) },
        { label: 'Étapes franchies', value: snap.steps },
        { label: 'Objectifs atteints', value: snap.goalsDone },
        { label: 'Pages de journal', value: snap.journal },
      ]} />
      <Card title="Vos réponses">
        <div className="col gap-16">
          {REVIEW_QUESTIONS.map((q) => (
            <Field key={q.id} label={q.q}>
              <textarea className="textarea auto" value={answers[q.id] ?? ''} onChange={(e) => setDrafts({ ...drafts, [week]: { ...answers, [q.id]: e.target.value } })} />
            </Field>
          ))}
          <div className="row wrap gap-12">
            <button className="btn primary" disabled={!!existing && !drafts[week]} onClick={async () => {
              await saveReview({ week, answers, snapshot: { tasksDone: snap.tasksDone, tasksTotal: snap.tasksTotal, habitRate: snap.habitRate ?? -1, sleep: snap.sleep ?? -1, energy: snap.energy ?? -1 } });
              setDrafts(({ [week]: _saved, ...others }) => others);
              toast('Bilan enregistré');
            }}>Enregistrer le bilan</button>
            <Link to="/growth?tab=reflections" className="more">Mes bilans précédents</Link>
          </div>
        </div>
      </Card>
    </div>
  );
}

function WeekPlan() {
  const s = useSnapshot();
  const prefs = usePrefs();
  const today = useToday();
  const toast = useToast();
  const [capacity, setCapacity] = useState(240);
  if (!s || !prefs) return null;
  const { moves, left, load } = planWeek(s.tasks, capacity, today);
  return (
    <div className="split">
      <Card title="Proposition" icon={<CalendarRange size={16} />}>
        <p className="small muted" style={{ marginBottom: 12 }}>
          Vos tâches sans date et en retard, réparties sur les jours les moins chargés de la semaine, les plus importantes d'abord.
        </p>
        <Field label={`Temps de tâches par jour : ${durationLabel(capacity)} au plus`}>
          <Slider min={60} max={600} step={30} value={capacity} label="Temps de tâches par jour" format={durationLabel} onChange={setCapacity} />
        </Field>
        {moves.length ? (
          <>
            <div className="list mt-16">
              {moves.map((m) => (
                <div className="item flush" key={m.task.id}>
                  <span className="grow"><span className="name clamp-2">{m.task.title}</span><span className="tiny muted row wrap gap-12"><PriorityTag priority={m.task.priority} /><span>{m.task.date ? `prévue le ${fmtShort(m.task.date)}` : 'sans date'}</span><span>{durationLabel(m.task.duration || 30)}</span></span></span>
                  <strong className="small">{m.to === today ? 'Aujourd\'hui' : cap(fmt(m.to, 'EEEE'))}</strong>
                </div>
              ))}
            </div>
            <button className="btn primary mt-16" onClick={async () => {
              for (const m of moves) await updateTask(m.task.id, { date: m.to, start: null });
              toast(count(moves.length, 'tâche planifiée'), { label: 'Annuler', run: async () => { for (const m of moves) await updateTask(m.task.id, { date: m.task.date, start: m.task.start }); } });
            }}>Appliquer cette répartition</button>
          </>
        ) : <Empty icon={<CheckCircle2 size={20} />} title="Rien à répartir">Aucune tâche sans date ou en retard : votre semaine est à jour.</Empty>}
        {!!left.length && <div className="notice mt-16"><AlertTriangle size={16} /><span>Ne tiennent pas dans la semaine à ce rythme : {left.map((t) => t.title).join(', ')}.</span></div>}
      </Card>
      <Card title="Charge des jours restants">
        <div className="col gap-8">
          {load.map((l) => (
            <div key={l.date} className="col gap-4">
              <div className="row between small"><span>{l.date === today ? 'Aujourd\'hui' : cap(fmt(l.date, 'EEEE d MMMM'))}</span><span className="muted">{l.minutes ? durationLabel(l.minutes) : 'libre'}</span></div>
              <Progress thin value={(l.minutes / capacity) * 100} label={`Charge : ${fmt(l.date, 'EEEE d MMMM')}`} />
            </div>
          ))}
        </div>
        <p className="small muted mt-16">Avant répartition. Pensez à garder un créneau pour <Link to="/goals" className="inline-link">vos objectifs</Link>.</p>
      </Card>
    </div>
  );
}

function Reflect() {
  const s = useSnapshot();
  const today = useToday();
  const prefs = usePrefs();
  const toast = useToast();
  const [answers, setAnswers] = useState<Record<number, string>>({});
  if (!s || !prefs) return null;
  const qs = reflectionQuestions(insights(s, prefs));
  return (
    <Card title="Prenez quelques minutes" icon={<MessageCircleQuestion size={16} />}>
      <p className="small muted" style={{ marginBottom: 16 }}>Questions choisies selon vos données récentes. Vos réponses sont enregistrées comme réflexions.</p>
      <div className="col gap-16">
        {qs.map((q, i) => (
          <Field key={q} label={q}>
            <textarea className="textarea auto" value={answers[i] ?? ''} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })} />
          </Field>
        ))}
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={!Object.values(answers).some((a) => a.trim())} onClick={async () => {
          const body = qs.map((q, i) => (answers[i]?.trim() ? `${q}\n${answers[i].trim()}` : '')).filter(Boolean).join('\n\n');
          await saveNote({ kind: 'reflection', title: `Réflexion du ${fmtShort(today)}`, body, tags: ['coach'] });
          setAnswers({});
          toast('Réflexion enregistrée');
        }}>Enregistrer mes réponses</button>
      </div>
    </Card>
  );
}
