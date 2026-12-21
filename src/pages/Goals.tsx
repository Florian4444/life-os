import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive, CheckCircle2, ChevronDown, Pencil, Pin, PinOff, RotateCcw, SlidersHorizontal, Target, Trophy,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Goal, HistoryEvent, Horizon } from '../db/schema';
import { setGoalStatus, toggleStep, updateGoal } from '../db/repo';
import { GoalEditor } from '../components/editors';
import { Select, Slider } from '../components/controls';
import { Page } from '../components/layout';
import { Card, Check2, Empty, Field, Modal, Progress, Seg, Stats, useToast } from '../components/ui';
import { areaColor, areaLabel } from '../lib/areas';
import { fmtDateTime, fmtShort, todayKey } from '../lib/dates';
import { HORIZONS, deadline, goalProgress, horizonLabel } from '../lib/goals';
import { useIsMobile } from '../lib/hooks';
import { goalRateDisplay, goalStats, keyOf } from '../lib/stats';
import { count } from '../lib/text';

type HorizonFilter = 'all' | Horizon;
type ScopeFilter = 'all' | Goal['scope'];

const HORIZON_OPTIONS: { id: HorizonFilter; label: string }[] = [{ id: 'all', label: 'Tous les horizons' }, ...HORIZONS.map((h) => ({ id: h.id, label: h.label }))];
const SCOPE_OPTIONS: { id: ScopeFilter; label: string }[] = [{ id: 'all', label: 'Perso et pro' }, { id: 'personal', label: 'Personnels' }, { id: 'professional', label: 'Professionnels' }];
const ACTION: Record<HistoryEvent['action'], string> = { create: 'créé', complete: 'atteint', update: 'progrès', reopen: 'rouvert', delete: 'supprimé', import: 'importé', reset: 'réinitialisé' };

export default function Goals() {
  const [params] = useSearchParams();
  const mobile = useIsMobile();
  const goals = useLiveQuery(() => db.goals.toArray(), []);
  const history = useLiveQuery(() => db.history.where('entity').equals('goal').reverse().limit(40).toArray(), []);
  const [horizon, setHorizon] = useState<HorizonFilter>('all');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [status, setStatus] = useState<Goal['status']>('active');
  const [sheet, setSheet] = useState(false);
  const [edit, setEdit] = useState<Goal | null | 'new'>(null);
  const [openId, setOpenId] = useState<string | null>(params.get('open'));

  // Un lien direct montre toujours son objectif, quels que soient les filtres laissés actifs.
  const asked = params.get('open');
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!asked) { shown.current = null; return; }
    const goal = goals?.find((g) => g.id === asked);
    if (!goal || shown.current === asked) return;
    shown.current = asked;
    setHorizon('all'); setScope('all'); setStatus(goal.status); setOpenId(asked);
  }, [asked, goals]);

  const inStatus = (goals ?? []).filter((g) => g.status === status);
  const list = inStatus
    .filter((g) => (horizon === 'all' || g.horizon === horizon) && (scope === 'all' || g.scope === scope))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999'));
  const active = Number(horizon !== 'all') + Number(scope !== 'all');
  const clear = () => { setHorizon('all'); setScope('all'); };
  const st = goalStats(goals ?? []);
  const rate = goalRateDisplay(st);
  const achievements = (goals ?? []).filter((g) => g.status === 'done').sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const filters = (
    <>
      <Field label="Horizon"><Select label="Horizon" value={horizon} onChange={setHorizon} options={HORIZON_OPTIONS} /></Field>
      <Field label="Type"><Select label="Type" value={scope} onChange={setScope} options={SCOPE_OPTIONS} /></Field>
    </>
  );

  return (
    <Page title="Objectifs" sub={mobile ? undefined : 'Ce qui compte, découpé en étapes concrètes'}
      add={{ label: 'Nouvel objectif', run: () => setEdit('new') }}>
      <Stats items={[
        { label: 'En cours', value: st.active },
        { label: 'Avancement moyen', value: st.avgProgress === null ? '–' : `${Math.round(st.avgProgress)} %` },
        { label: 'Atteints', value: st.done },
        { label: 'Taux de réussite', value: rate.value, hint: rate.hint },
      ]} />

      <div className="filters">
        <Seg value={status} onChange={setStatus} label="Statut" options={[{ id: 'active', label: 'En cours' }, { id: 'done', label: 'Atteints' }, { id: 'archived', label: 'Archivés' }]} />
        {mobile
          ? <button className={`btn icon ${active ? 'on' : ''}`} onClick={() => setSheet(true)} aria-label={active ? `Filtrer (${count(active, 'filtre actif', 'filtres actifs')})` : 'Filtrer'} aria-haspopup="dialog"><SlidersHorizontal size={18} />{!!active && <i className="badge-count" aria-hidden>{active}</i>}</button>
          : <div className="filter-fields">{filters}</div>}
      </div>

      <div className="split">
        <div className="col gap-12">
          {list.map((g) => <GoalCard key={g.id} goal={g} open={openId === g.id} onToggle={() => setOpenId(openId === g.id ? null : g.id)} onEdit={() => setEdit(g)} />)}
          {goals && !list.length && (
            <div className="card">
              {inStatus.length
                ? <Empty icon={<SlidersHorizontal size={20} />} title="Aucun objectif avec ces filtres" action={<button className="btn sm" onClick={clear}>Retirer les filtres</button>} />
                : (
                  <Empty icon={<Target size={20} />} title={{ active: 'Aucun objectif en cours', done: 'Aucun objectif atteint pour l\'instant', archived: 'Aucun objectif archivé' }[status]}
                    action={status === 'active' ? <button className="btn sm" onClick={() => setEdit('new')}>Créer un objectif</button> : undefined}>
                    {status === 'active' && 'Un bon objectif tient en une phrase, a une échéance et se découpe en 3 à 5 étapes.'}
                  </Empty>
                )}
            </div>
          )}
        </div>
        <div className="col gap-16">
          <Card title="Réussites" icon={<Trophy size={16} />}>
            {achievements.length ? (
              <div className="list">
                {achievements.slice(0, 6).map((g) => (
                  <div className="item flush" key={g.id}>
                    <CheckCircle2 size={16} style={{ color: 'var(--good-text)' }} aria-hidden />
                    <span className="grow"><span className="ellipsis name">{g.title}</span><span className="tiny muted">{g.completedAt ? fmtDateTime(g.completedAt) : ''}</span></span>
                  </div>
                ))}
              </div>
            ) : <p className="small muted">Vos objectifs atteints s'afficheront ici.</p>}
          </Card>
          {!!history?.length && (
            <Card title="Activité récente">
              <div className="list">
                {history.slice(0, mobile ? 5 : 10).map((h) => (
                  <div className="item flush small" key={h.id}>
                    <span className="grow ellipsis">{h.label}</span>
                    <span className="tiny muted">{ACTION[h.action]} · {fmtShort(keyOf(h.at))}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
      {sheet && (
        <Modal title="Filtrer les objectifs" onClose={() => setSheet(false)} footer={<>
          {!!active && <button className="btn ghost left" onClick={clear}>Tout retirer</button>}
          <button className="btn primary" onClick={() => setSheet(false)}>Voir {count(list.length, 'objectif')}</button>
        </>}>{filters}</Modal>
      )}
      {edit && <GoalEditor goal={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Page>
  );
}

function GoalCard({ goal: g, open, onToggle, onEdit }: { goal: Goal; open: boolean; onToggle: () => void; onEdit: () => void }) {
  const toast = useToast();
  const p = goalProgress(g);
  const due = g.status === 'active' ? deadline(g.targetDate, todayKey()) : null;
  const next = g.status === 'active' ? g.steps.find((s) => !s.done) : undefined;
  return (
    <article className={`card goal ${open ? 'open' : ''}`} id={g.id}>
      <button className="goal-head" onClick={onToggle} aria-expanded={open}>
        <span className="goal-top">
          <h3 className="clamp-2">{g.pinned && <><Pin size={15} className="pin" aria-hidden /><span className="sr-only">Prioritaire : </span></>}{g.title}</h3>
          <span className="goal-pct">{p}<small> %</small></span>
        </span>
        <Progress value={p} label={`Avancement : ${g.title}`} />
        <span className="goal-facts">
          <span className="row gap-4"><span className="dot" style={{ background: areaColor(g.area) }} />{areaLabel(g.area)}</span>
          {g.steps.length > 0 && <span>{g.steps.filter((s) => s.done).length} sur {count(g.steps.length, 'étape')}</span>}
          {due && <span className={due.tone}>{due.text}</span>}
        </span>
        {!open && next && <span className="goal-next ellipsis"><span className="faint">Prochaine étape</span> {next.title}</span>}
        <ChevronDown size={18} className="chev" aria-hidden />
      </button>
      {open && (
        <div className="goal-body">
          <p className="small muted">{horizonLabel(g.horizon)}, {g.scope === 'professional' ? 'professionnel' : 'personnel'}{g.targetDate ? `, échéance le ${fmtShort(g.targetDate)}` : ''}</p>
          {g.description && <p>{g.description}</p>}
          {g.steps.length ? (
            <div className="list steps">
              {g.steps.map((s) => (
                <div className="step" key={s.id}>
                  <Check2 on={s.done} label={`${s.done ? 'Étape à refaire' : 'Étape franchie'} : ${s.title}`} onClick={async () => { await toggleStep(g, s.id); if (!s.done) toast('Étape franchie'); }} />
                  <span className={`grow ${s.done ? 'strike' : ''}`}>{s.title}</span>
                </div>
              ))}
            </div>
          ) : (
            <Field label="Avancement (cet objectif n'a pas d'étapes)">
              <Slider value={g.manualProgress} label={`Avancement : ${g.title}`} format={(v) => `${v} %`} onChange={(manualProgress) => updateGoal(g.id, { manualProgress })} />
            </Field>
          )}
          <div className="row wrap gap-8">
            {g.status === 'active' && <button className="btn sm primary" onClick={async () => { await setGoalStatus(g, 'done'); toast('Objectif atteint, bravo !', { label: 'Annuler', run: () => setGoalStatus(g, 'active') }); }}><Trophy size={14} />Objectif atteint</button>}
            {g.status !== 'active' && <button className="btn sm" onClick={() => setGoalStatus(g, 'active')}><RotateCcw size={14} />Reprendre</button>}
            <button className="btn sm" onClick={onEdit}><Pencil size={14} />Modifier</button>
            {g.status === 'active' && <button className="btn sm ghost" onClick={() => updateGoal(g.id, { pinned: !g.pinned })}>{g.pinned ? <PinOff size={14} /> : <Pin size={14} />}{g.pinned ? 'Retirer des priorités' : 'Rendre prioritaire'}</button>}
            {g.status === 'active' && <button className="btn sm ghost" onClick={async () => { await setGoalStatus(g, 'archived'); toast('Objectif archivé', { label: 'Annuler', run: () => setGoalStatus(g, 'active') }); }}><Archive size={14} />Archiver</button>}
          </div>
        </div>
      )}
    </article>
  );
}
