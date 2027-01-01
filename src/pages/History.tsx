import { useLiveQuery } from 'dexie-react-hooks';
import { History as HistoryIcon } from 'lucide-react';
import { useState } from 'react';
import { db } from '../db/db';
import type { HistoryEvent } from '../db/schema';
import { Page } from '../components/layout';
import { Empty, SearchField, Seg } from '../components/ui';
import { cap, fmt, fmtTime } from '../lib/dates';
import { useToday } from '../lib/hooks';
import { keyOf } from '../lib/stats';
import { count, matches } from '../lib/text';

const ENTITY: Record<HistoryEvent['entity'], string> = {
  task: 'Tâche', goal: 'Objectif', habit: 'Habitude', book: 'Livre', learning: 'Formation', skill: 'Compétence',
  note: 'Note', journal: 'Journal', health: 'Santé', review: 'Bilan', country: 'Pays', document: 'Document', birthday: 'Anniversaire', city: 'Ville', data: 'Données',
};
const ACTION: Record<HistoryEvent['action'], string> = {
  create: 'ajout', update: 'progrès', complete: 'réalisation', reopen: 'réouverture', delete: 'suppression', import: 'import', reset: 'réinitialisation',
};

export default function HistoryPage() {
  const today = useToday();
  const [filter, setFilter] = useState<'all' | 'complete' | 'create' | 'delete'>('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(200);
  // Les libellés enregistrés contiennent parfois une date brute : elle est affichée en clair.
  const label = (t: string) => t.replace(/\d{4}-\d{2}-\d{2}/g, (d) => fmt(d, 'd MMMM yyyy'));
  const events = useLiveQuery(() => db.history.orderBy('at').reverse().limit(limit).toArray(), [limit]);
  const total = useLiveQuery(() => db.history.count(), []);
  const list = (events ?? []).filter((e) => (filter === 'all' || e.action === filter) && (!q.trim() || matches(q, label(e.label), e.label, ENTITY[e.entity])));
  const groups = new Map<string, HistoryEvent[]>();
  for (const e of list) {
    const k = keyOf(e.at);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return (
    <Page title="Historique" sub={!total ? undefined : count(total, 'événement')} add={null}>
      <div className="filters">
        <Seg label="Type d'événement" value={filter} onChange={setFilter} options={[{ id: 'all', label: 'Tout' }, { id: 'complete', label: 'Réalisés' }, { id: 'create', label: 'Créés' }, { id: 'delete', label: 'Supprimés' }]} />
        <SearchField label="Rechercher dans l'historique" value={q} onChange={setQ} />
      </div>
      {groups.size ? (
        <div className="card log">
          {[...groups.entries()].map(([day, evs]) => (
            <section key={day}>
              <h2>{day === today ? 'Aujourd\'hui' : cap(fmt(day, 'EEEE d MMMM'))}</h2>
              {evs.map((e) => (
                <div className="log-line" key={e.id}>
                  <span className="tiny muted num">{fmtTime(e.at)}</span>
                  <span className="log-text"><span className="name">{label(e.label)}</span><span className={`tiny muted ${e.action}`}>{ENTITY[e.entity]} · {ACTION[e.action]}</span></span>
                </div>
              ))}
            </section>
          ))}
          {(events?.length ?? 0) >= limit && <button className="btn mt-16" onClick={() => setLimit(limit + 300)}>Voir la suite</button>}
        </div>
      ) : events && (
        <div className="card">
          {q.trim() || filter !== 'all'
            ? <Empty icon={<HistoryIcon size={20} />} title="Aucun résultat" action={<button className="btn sm" onClick={() => { setQ(''); setFilter('all'); }}>Tout afficher</button>} />
            : <Empty icon={<HistoryIcon size={20} />} title="Rien pour l'instant">Ce que vous créez, terminez ou supprimez se retrouve ici.</Empty>}
        </div>
      )}
    </Page>
  );
}
