import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Clock, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { AreaId } from '../db/schema';
import { addTimeLog, deleteTimeLog } from '../db/repo';
import { Page } from '../components/layout';
import { BarChart, ChartCard, Legend, LineChart, SegBar } from '../components/charts';
import { DayNav, NumberField } from '../components/controls';
import { DayMeasures } from '../components/measures';
import { AreaSelect, Card, Empty, Field, Seg, Stats, useToast } from '../components/ui';
import { AREAS, areaColor, areaLabel } from '../lib/areas';
import { cap, durationLabel, fmt, fmtLong, fmtShort, lastDays } from '../lib/dates';
import { useIsMobile, useToday } from '../lib/hooks';
import { withJournalMoods } from '../lib/mood';
import { usePrefs } from '../lib/settings';
import { mean, timeByArea } from '../lib/stats';
import { count, plural } from '../lib/text';

const num = (v: number | null | undefined, d = 1) => (v == null ? '–' : v.toLocaleString('fr-FR', { maximumFractionDigits: d }));
/** Valeur et unité, ou « – » seul quand rien n'est saisi. */
const withUnit = (v: number | null, unit: string) => (v === null ? '–' : <>{num(v)}<small> {unit}</small></>);

type ChartId = 'sleep' | 'mood' | 'activity' | 'water';

export default function Health() {
  const [params, setParams] = useSearchParams();
  const today = useToday();
  const mobile = useIsMobile();
  const prefs = usePrefs();
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  const [chart, setChart] = useState<ChartId>(params.get('chart') === 'mood' ? 'mood' : 'sleep');
  const all = useLiveQuery(async () => withJournalMoods(await db.health.toArray(), await db.journal.toArray()), []);
  const timeLogs = useLiveQuery(() => db.timeLogs.toArray(), []);
  // La saisie du jour, plus haut dans la page, doit être affichée : sinon elle repousserait le graphique.
  const [measured, setMeasured] = useState(false);
  const shown = !!(prefs && all && timeLogs) && measured;
  // Arrivée depuis le Journal : on se place directement sur le graphique de l'humeur.
  const target = params.get('chart');
  useEffect(() => {
    if (!shown || target !== 'mood') return;
    const el = document.getElementById('chart-mood') ?? document.getElementById('evolution');
    el?.scrollIntoView();
    el?.focus({ preventScroll: true });
    setParams({}, { replace: true });
  }, [shown, target]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!prefs || !all || !timeLogs) return null;

  const days = lastDays(period, today);
  const by = new Map(all.map((h) => [h.date, h]));
  const pts = (k: 'sleepHours' | 'activityMinutes' | 'waterGlasses' | 'energy' | 'mood') =>
    days.map((d) => ({ label: fmt(d, period > 7 ? 'd/M' : 'EEE'), full: fmtLong(d), value: by.get(d)?.[k] ?? null }));
  const inPeriod = days.map((d) => by.get(d)).filter((h) => !!h);
  const nights = inPeriod.filter((h) => h.sleepHours != null).length;
  const active = inPeriod.filter((h) => h.activityMinutes != null);
  const dist = timeByArea(timeLogs, days[0], today);
  const goals = prefs.goals;

  const charts: Record<ChartId, ReactNode> = {
    sleep: (
      <ChartCard key="sleep" title="Sommeil" subtitle="Heures par nuit, objectif en pointillé" table={{ head: ['Jour', 'Heures'], rows: pts('sleepHours').map((p) => [p.full, num(p.value)]) }}>
        <BarChart data={pts('sleepHours')} color="var(--series-1)" format={(v) => `${num(v)} h`} reference={{ value: goals.sleep, label: `${num(goals.sleep)} h` }} />
      </ChartCard>
    ),
    mood: (
      <ChartCard key="mood" id="chart-mood" title="Humeur et énergie" subtitle="De 1 à 5" table={{ head: ['Jour', 'Énergie', 'Humeur'], rows: days.map((d) => [fmtLong(d), by.get(d)?.energy ?? '–', by.get(d)?.mood ?? '–']) }}>
        <LineChart labels={pts('energy').map((p) => p.label)} fullLabels={days.map(fmtLong)} min={0} max={5} format={(v) => num(v)} height={160}
          series={[{ name: 'Énergie', color: 'var(--series-1)', values: pts('energy').map((p) => p.value) }, { name: 'Humeur', color: 'var(--series-3)', values: pts('mood').map((p) => p.value) }]} />
        <Legend items={[{ name: 'Énergie', color: 'var(--series-1)', line: true }, { name: 'Humeur', color: 'var(--series-3)', line: true }]} />
      </ChartCard>
    ),
    activity: (
      <ChartCard key="activity" title="Activité physique" subtitle="Minutes par jour, objectif en pointillé" table={{ head: ['Jour', 'Minutes'], rows: pts('activityMinutes').map((p) => [p.full, p.value ?? '–']) }}>
        <BarChart data={pts('activityMinutes')} color="var(--series-3)" format={(v) => `${Math.round(v)} min`} reference={{ value: goals.activity, label: `${goals.activity} min` }} />
      </ChartCard>
    ),
    water: (
      <ChartCard key="water" title="Eau" subtitle="Verres de 25 cl par jour, objectif en pointillé" table={{ head: ['Jour', 'Verres'], rows: pts('waterGlasses').map((p) => [p.full, p.value ?? '–']) }}>
        <BarChart data={pts('waterGlasses')} color="var(--series-4)" format={(v) => num(v, 1)} reference={{ value: goals.water, label: `${goals.water}` }} />
      </ChartCard>
    ),
  };

  return (
    <Page title="Santé & énergie" sub={mobile ? undefined : 'Vos mesures et leur évolution'} add={null}
      toolbar={<DayNav date={date} today={today} max={today} onChange={(d) => setPicked(d === today ? null : d)} />}>
      <div className="split">
        <Card title={date === today ? 'Aujourd\'hui' : cap(fmt(date, 'EEEE d MMMM'))}>
          <DayMeasures date={date} onReady={() => setMeasured(true)} />
          <p className="tiny faint mt-16">Tout s'enregistre au fur et à mesure.</p>
        </Card>
        <TimeSpent date={date} logs={timeLogs.filter((l) => l.date === date)} />
      </div>

      <div className="section-head" id="evolution" tabIndex={-1}>
        <h2>Évolution</h2>
        <Seg value={period} onChange={setPeriod} options={[{ id: 7, label: '7 jours' }, { id: 30, label: '30 jours' }, { id: 90, label: '90 jours' }]} label="Période" />
      </div>
      {inPeriod.length ? (
        <>
          <Stats items={[
            { label: 'Sommeil moyen', value: withUnit(mean(inPeriod.map((h) => h.sleepHours)), 'h'), hint: nights ? `sur ${count(nights, 'nuit saisie')}` : undefined },
            { label: 'Énergie moyenne', value: withUnit(mean(inPeriod.map((h) => h.energy)), 'sur 5') },
            { label: 'Activité', value: active.length ? durationLabel(active.reduce((a, h) => a + h.activityMinutes!, 0)) : '–', hint: active.length ? `sur ${count(active.length, 'jour saisi')}` : undefined },
            { label: 'Eau par jour', value: ((w) => withUnit(w, plural(w ?? 0, 'verre')))(mean(inPeriod.map((h) => h.waterGlasses))) },
          ]} />
          {mobile ? (
            <>
              <div className="toolbar"><Seg label="Graphique affiché" value={chart} onChange={setChart} options={[{ id: 'sleep', label: 'Sommeil' }, { id: 'mood', label: 'Humeur' }, { id: 'activity', label: 'Activité' }, { id: 'water', label: 'Eau' }]} /></div>
              {charts[chart]}
            </>
          ) : <div className="grid grid-2">{Object.values(charts)}</div>}
        </>
      ) : <div className="card"><Empty icon={<Activity size={20} />} title="Pas encore de données sur cette période">Renseignez votre sommeil, votre énergie ou votre humeur ci-dessus : les courbes apparaîtront dès les premiers jours.</Empty></div>}

      <div className="mt-16">
        <ChartCard title="Répartition du temps" subtitle={`Temps noté du ${fmtShort(days[0])} au ${fmtShort(today)}, par domaine de vie`}
          table={{ head: ['Domaine', 'Temps'], rows: dist.map((d) => [areaLabel(d.area), durationLabel(d.minutes)]) }}>
          {dist.length ? <SegBar parts={AREAS.map((a) => ({ name: a.label, value: dist.find((d) => d.area === a.id)?.minutes ?? 0, color: areaColor(a.id) })).filter((p) => p.value > 0)} format={durationLabel} />
            : <p className="small muted">Notez le temps consacré à vos activités pour voir sa répartition.</p>}
        </ChartCard>
      </div>
    </Page>
  );
}

function TimeSpent({ date, logs }: { date: string; logs: { id: string; area: AreaId; label: string; minutes: number }[] }) {
  const toast = useToast();
  const [area, setArea] = useState<AreaId>('work');
  const [label, setLabel] = useState('');
  const [minutes, setMinutes] = useState(60);
  const add = async () => { await addTimeLog({ date, area, label: label.trim() || areaLabel(area), minutes }); setLabel(''); };
  return (
    <Card title="Temps consacré" icon={<Clock size={16} />} actions={logs.length > 0 && <span className="small muted">{durationLabel(logs.reduce((a, l) => a + l.minutes, 0))}</span>}>
      {logs.length ? (
        <div className="list">
          {logs.map((l) => (
            <div className="item flush" key={l.id}>
              <span className="dot" style={{ background: areaColor(l.area) }} />
              <span className="grow ellipsis">{l.label}</span>
              <span className="small muted">{durationLabel(l.minutes)}</span>
              <button className="btn ghost sm icon" onClick={async () => { await deleteTimeLog(l.id); toast('Temps supprimé', { label: 'Annuler', run: () => addTimeLog({ date, area: l.area, label: l.label, minutes: l.minutes }) }); }} aria-label={`Supprimer : ${l.label}`} title="Supprimer"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      ) : <p className="small muted">Rien de noté pour ce jour.</p>}
      <form className="time-form" onSubmit={(e) => { e.preventDefault(); if (minutes) add(); }}>
        <div className="grid grid-2 keep">
          <Field label="Domaine"><AreaSelect value={area} onChange={setArea} /></Field>
          <Field label="Durée" group><NumberField label="Durée en minutes" unit="min" min={1} max={1440} step={5} value={minutes} onChange={(v) => setMinutes(v ?? 1)} /></Field>
        </div>
        <div className="row">
          <input className="input" placeholder="Activité (facultatif)" aria-label="Activité" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button className="btn" type="submit" disabled={!minutes}>Ajouter</button>
        </div>
      </form>
    </Card>
  );
}
