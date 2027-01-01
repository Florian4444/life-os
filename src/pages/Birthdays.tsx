import { Cake } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BirthdayEditor, BirthdayLine } from '../components/birthday';
import { Page, useEditors } from '../components/layout';
import { Card, Empty, SearchField } from '../components/ui';
import { upcoming, type Occurrence } from '../lib/birthdays';
import { cap, fmt } from '../lib/dates';
import { useBirthdays, useToday } from '../lib/hooks';
import { count, matches } from '../lib/text';

/** Les anniversaires des proches, du plus proche au plus lointain, un bloc par mois. Ils s'affichent aussi dans le calendrier. */
export default function Birthdays() {
  const today = useToday();
  const { open } = useEditors();
  const list = useBirthdays();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const edit = list?.find((b) => b.id === params.get('open')); // l'adresse dit lequel est ouvert : la recherche peut y mener
  const show = (id?: string) => setParams(id ? { open: id } : {}, { replace: true });

  const months = new Map<string, Occurrence[]>();
  for (const o of upcoming((list ?? []).filter((b) => !q.trim() || matches(q, b.name, b.note)), today)) {
    const k = o.date.slice(0, 7);
    months.set(k, [...(months.get(k) ?? []), o]);
  }
  return (
    <Page title="Anniversaires" sub={list?.length ? `${count(list.length, 'proche')}, du prochain au plus lointain` : undefined}
      add={{ label: 'Ajouter un anniversaire', run: () => open({ kind: 'birthday' }) }}>
      {(list?.length ?? 0) > 8 && <div className="filters"><SearchField label="Rechercher un anniversaire" value={q} onChange={setQ} /></div>}
      {months.size ? (
        <div className="grid grid-3 top months">
          {[...months].map(([k, items]) => (
            <Card key={k} title={cap(fmt(`${k}-01`, k.slice(0, 4) === today.slice(0, 4) ? 'MMMM' : 'MMMM yyyy'))} actions={<span className="small faint tabular">{items.length}</span>}>
              <div className="event-list">{items.map((o) => <BirthdayLine key={o.birthday.id} item={o} today={today} note onOpen={() => show(o.birthday.id)} />)}</div>
            </Card>
          ))}
        </div>
      ) : list && (
        <div className="card">
          {list.length
            ? <Empty icon={<Cake size={20} />} title="Aucun résultat" action={<button className="btn sm" onClick={() => setQ('')}>Tout afficher</button>} />
            : <Empty icon={<Cake size={20} />} title="Aucun anniversaire pour l'instant" action={<button className="btn sm" onClick={() => open({ kind: 'birthday' })}>Ajouter un anniversaire</button>}>Notez ceux de vos proches une seule fois : ils reviennent chaque année dans le calendrier.</Empty>}
        </div>
      )}
      {edit && <BirthdayEditor key={edit.id} birthday={edit} onClose={() => show()} />}
    </Page>
  );
}
