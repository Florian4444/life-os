import { BarChart3 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Page } from '../components/layout';
import { BarChart, ChartCard, HBars, LineChart, SegBar } from '../components/charts';
import { HabitIcon } from '../components/icons';
import { Empty, Seg, Stats } from '../components/ui';
import { AREAS, areaColor, areaLabel } from '../lib/areas';
import { cap, durationLabel, fmt, fmtLong, fmtShort, lastDays } from '../lib/dates';
import { useSnapshot, useToday } from '../lib/hooks';
import {
  activeDays, dayScores, goalRateDisplay, goalStats, habitRanking, progressByArea, regularityStreak, timeByArea, weeklyScores,
} from '../lib/stats';
import { count } from '../lib/text';

const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)} %`);

export default function Analytics() {
  const s = useSnapshot();
  const today = useToday();
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  const data = useMemo(() => {
    if (!s) return null;
    const days = lastDays(period, today);
    const from = days[0];
    const scores = dayScores(s, days);
    const active = activeDays(s);
    const tasks = s.tasks.filter((t) => t.kind === 'task' && t.date && t.date >= from && t.date <= today);
    const habitsDone = scores.reduce((a, x) => a + x.habitsDone, 0);
    const habitsDue = scores.reduce((a, x) => a + x.habitsDue, 0);
    // Mensuel : 6 derniers mois, score moyen des jours avec quelque chose de prévu.
    const months: { key: string; score: number | null }[] = [];
    const allDays = lastDays(186, today);
    const allScores = dayScores(s, allDays);
    for (const m of [...new Set(allDays.map((d) => d.slice(0, 7)))].slice(-6)) {
      const ms = allScores.filter((x) => x.date.startsWith(m) && x.score !== null);
      const done = ms.reduce((a, x) => a + x.tasksDone + x.habitsDone, 0);
      const total = ms.reduce((a, x) => a + x.tasksTotal + x.habitsDue, 0);
      months.push({ key: m, score: total ? done / total : null });
    }
    return {
      days, scores,
      streak: regularityStreak(active, today),
      activeCount: days.filter((d) => active.has(d)).length,
      taskRate: tasks.length ? tasks.filter((t) => t.done).length / tasks.length : null,
      tasksDone: tasks.filter((t) => t.done).length, tasksTotal: tasks.length,
      habitRate: habitsDue ? habitsDone / habitsDue : null, habitsDone, habitsDue,
      goals: goalStats(s.goals, today),
      ranking: habitRanking(s, period, today),
      weeks: weeklyScores(s, 12, today),
      months,
      time: timeByArea(s.timeLogs, from, today),
      areas: progressByArea(s, period, today),
      doneByArea: AREAS.map((a) => ({ area: a.id, n: tasks.filter((t) => t.done && t.area === a.id).length })),
    };
  }, [s, period, today]);
  if (!data || !s) return null;
  const goals = goalRateDisplay(data.goals);
  const fmtPct = (v: number) => `${Math.round(v)} %`;
  const whole = (v: number | null) => (v === null ? null : Math.round(v * 100));

  return (
    <Page title="Statistiques" sub={`Du ${fmtShort(data.days[0])} au ${fmtShort(today)}`} add={null}
      toolbar={<Seg value={period} onChange={setPeriod} label="Période" options={[{ id: 7, label: '7 jours' }, { id: 30, label: '30 jours' }, { id: 90, label: '90 jours' }]} />}>
      {!data.activeCount && (
        <div className="card" style={{ marginBottom: 16 }}>
          <Empty icon={<BarChart3 size={20} />} title="Pas encore de données sur cette période">Les statistiques se construisent à partir de ce que vous enregistrez : tâches terminées, habitudes cochées, saisies santé et journal.</Empty>
        </div>
      )}
      <Stats items={[
        { label: 'Tâches faites', value: pct(data.taskRate), hint: data.tasksTotal ? `${data.tasksDone} sur ${count(data.tasksTotal, 'prévue')}` : 'aucune tâche prévue' },
        { label: 'Habitudes tenues', value: pct(data.habitRate), hint: data.habitsDue ? `${data.habitsDone} fois sur ${data.habitsDue}` : 'aucune habitude prévue' },
        { label: 'Jours actifs', value: <>{data.activeCount}<small> sur {period}</small></>, hint: data.streak ? `${count(data.streak, 'jour')} d'affilée` : undefined },
        { label: 'Objectifs atteints', value: goals.value, hint: goals.hint },
      ]} />

      <div className="col gap-16">
        <ChartCard title="Jour après jour" subtitle="Part des tâches et habitudes prévues qui sont faites"
          table={{ head: ['Jour', 'Part faite', 'Tâches', 'Habitudes'], rows: data.scores.map((x) => [fmtLong(x.date), pct(x.score), `${x.tasksDone} sur ${x.tasksTotal}`, `${x.habitsDone} sur ${x.habitsDue}`]) }}>
          <LineChart labels={data.days.map((d) => fmt(d, period > 7 ? 'd/M' : 'EEE'))} fullLabels={data.days.map(fmtLong)} min={0} max={100} format={fmtPct} height={210}
            series={[{ name: 'Part faite', color: 'var(--series-1)', values: data.scores.map((x) => whole(x.score)) }]} />
        </ChartCard>
        <div className="grid grid-2">
          <ChartCard title="Semaine après semaine" subtitle="Part faite, 12 dernières semaines"
            table={{ head: ['Semaine du', 'Part faite', 'Tâches', 'Habitudes'], rows: data.weeks.map((w) => [fmtShort(w.week), pct(w.score), w.tasksDone, w.habitsDone]) }}>
            <BarChart max={100} format={fmtPct} data={data.weeks.map((w) => ({ label: fmt(w.week, 'd/M'), full: `Semaine du ${fmtShort(w.week)}`, value: whole(w.score) }))} />
          </ChartCard>
          <ChartCard title="Mois après mois" subtitle="Part faite, 6 derniers mois"
            table={{ head: ['Mois', 'Part faite'], rows: data.months.map((m) => [cap(fmt(`${m.key}-01`, 'MMMM yyyy')), pct(m.score)]) }}>
            <BarChart max={100} format={fmtPct} color="var(--series-4)" data={data.months.map((m) => ({ label: fmt(`${m.key}-01`, 'MMM'), full: cap(fmt(`${m.key}-01`, 'MMMM yyyy')), value: whole(m.score) }))} />
          </ChartCard>
          <ChartCard title="Habitudes les plus suivies" subtitle="Part des fois prévues qui sont faites"
            table={{ head: ['Habitude', 'Fait', 'Prévu', 'Part'], rows: data.ranking.map((r) => [r.habit.name, r.done, r.expected, pct(r.rate)]) }}>
            {data.ranking.length ? <HBars rows={data.ranking.slice(0, 8).map((r) => ({ label: <span className="row gap-8"><HabitIcon icon={r.habit.icon} size={15} /><span className="ellipsis">{r.habit.name}</span></span>, value: r.rate, color: areaColor(r.habit.area), title: `${r.done} sur ${r.expected}` }))} />
              : <p className="small muted">Aucune habitude active.</p>}
          </ChartCard>
          <ChartCard title="Avancée par domaine de vie" subtitle="Moyenne des tâches, habitudes et objectifs suivis"
            table={{ head: ['Domaine', 'Tâches', 'Habitudes', 'Objectifs', 'Ensemble'], rows: data.areas.map((a) => [a.label, pct(a.taskRate), pct(a.habitRate), pct(a.goalRate), pct(a.score)]) }}>
            <HBars rows={data.areas.map((a) => ({ label: a.label, value: a.score, color: areaColor(a.area), title: `${count(a.tasks, 'tâche')} · ${count(a.habits, 'habitude')} · ${count(a.goals, 'objectif')}` }))} />
            {data.areas.some((a) => a.score === null) && <p className="tiny faint mt-8">« – » : rien dans ce domaine sur la période.</p>}
          </ChartCard>
          <ChartCard title="Tâches faites par domaine" subtitle="Nombre de tâches terminées sur la période"
            table={{ head: ['Domaine', 'Tâches'], rows: data.doneByArea.map((d) => [areaLabel(d.area), d.n]) }}>
            <HBars format={(v) => String(v)} max={Math.max(1, ...data.doneByArea.map((d) => d.n))} rows={data.doneByArea.map((d) => ({ label: areaLabel(d.area), value: d.n, color: areaColor(d.area) }))} />
          </ChartCard>
          <ChartCard title="Répartition du temps" subtitle="Temps noté dans Santé & énergie, par domaine"
            table={{ head: ['Domaine', 'Temps'], rows: data.time.map((t) => [areaLabel(t.area), durationLabel(t.minutes)]) }}>
            {data.time.length ? <SegBar format={durationLabel} parts={data.time.map((t) => ({ name: areaLabel(t.area), value: t.minutes, color: areaColor(t.area) }))} />
              : <p className="small muted">Aucun temps noté sur la période.</p>}
          </ChartCard>
        </div>
      </div>
      <p className="tiny faint mt-16">Calculé sur cet appareil, uniquement à partir de vos saisies.</p>
    </Page>
  );
}
