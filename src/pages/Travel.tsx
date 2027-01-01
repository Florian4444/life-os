import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, Earth } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { getCities, getVisited, setVisited } from '../db/repo';
import { Page } from '../components/layout';
import { CheckBox, Empty, Progress, SearchField, Seg, Stats, useToast } from '../components/ui';
import { Globe } from '../components/Globe';
import { VisitedPanel } from '../components/VisitedPanel';
import { WorldMap } from '../components/WorldMap';
import { CONTINENTS, COUNTRIES, COUNTRY, TOTAL, searchCountries, travelStats, type ContinentId, type Country } from '../lib/countries';

const NONE: ReadonlySet<string> = new Set();

export default function Travel() {
  const toast = useToast();
  const data = useLiveQuery(getVisited, []);
  const cities = useLiveQuery(getCities, []);
  const visited = useMemo(() => (data ? new Set(Object.keys(data).filter((c) => COUNTRY.has(c))) : NONE), [data]);
  const stats = useMemo(() => travelStats(visited), [visited]);
  const [filter, setFilter] = useState<'all' | 'visited'>('all');
  const [flat2d, setFlat2d] = useState(false);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<ReadonlySet<ContinentId>>(new Set());

  const toggle = useCallback(async (code: string) => {
    const c = COUNTRY.get(code);
    if (!c) return;
    const on = !(code in await getVisited());
    await setVisited(c, on);
    toast(`${c.name} : ${on ? 'ajouté' : 'retiré'}`, { label: 'Annuler', run: () => setVisited(c, !on) });
  }, [toast]);

  if (!data || !cities) return <Page title="Voyages" add={null}>{null}</Page>;
  const mine = COUNTRIES.filter((c) => visited.has(c.code)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const searching = !!q.trim();
  const list = searchCountries(q, filter === 'visited' ? COUNTRIES.filter((c) => visited.has(c.code)) : COUNTRIES);
  const flat = searching || filter === 'visited'; // liste courte : tout est déplié
  const share = (stats.countries / TOTAL) * 100;
  const figures = [
    { label: 'Pays visités', value: <>{stats.countries}<small> sur {TOTAL}</small></> },
    { label: 'Part des pays', value: `${share > 0 && share < 1 ? '< 1' : Math.round(share)} %` },
    { label: 'Continents', value: <>{stats.continents}<small> sur {CONTINENTS.length}</small></> },
    { label: 'Territoires', value: stats.territories },
  ];
  return (
    <Page title="Voyages" sub={visited.size ? 'Le monde que vous avez parcouru' : 'Cochez les pays que vous avez visités'} add={null}>
      {flat2d && <Stats items={figures} />}
      <div className="travel-top"><div className="travel-view">
        {flat2d ? <WorldMap visited={visited} onToggle={toggle} onGlobe={() => setFlat2d(false)} />
          : <Globe visited={visited} onToggle={toggle} onFlat={() => setFlat2d(true)} stats={figures} />}
        <VisitedPanel countries={mine} cities={cities} />
      </div></div>
      <div className="filters travel-filters">
        <Seg label="Pays affichés" value={filter} onChange={setFilter} options={[{ id: 'all', label: 'Tous les pays' }, { id: 'visited', label: 'Visités' }]} />
        <SearchField label="Rechercher un pays" value={q} onChange={setQ} />
      </div>
      {!list.length ? (
        <div className="card">
          {searching
            ? <Empty icon={<Earth size={20} />} title="Aucun pays trouvé" action={<button className="btn sm" onClick={() => { setQ(''); setFilter('all'); }}>Tout afficher</button>} />
            : <Empty icon={<Earth size={20} />} title="Aucun pays coché">Cochez un pays sur le globe ou dans la liste complète.</Empty>}
        </div>
      ) : (
        <div className="card continents">
          {CONTINENTS.map((k) => {
            const items = list.filter((c) => c.continent === k.id);
            if (!items.length) return null;
            const s = stats.byContinent[k.id];
            const shown = flat || open.has(k.id);
            const head = <><span className="name">{k.label}</span><Progress thin value={(s.done / s.total) * 100} label={`${k.label} : part des pays visités`} /><span className="small muted tabular">{s.done} sur {s.total}</span></>;
            return (
              <section key={k.id}>
                <h2>{flat ? <span className="continent">{head}</span> : (
                  <button type="button" className={`continent turn ${shown ? 'open' : ''}`} aria-expanded={shown} onClick={() => setOpen((o) => { const n = new Set(o); if (!n.delete(k.id)) n.add(k.id); return n; })}>
                    {head}<ChevronDown size={18} aria-hidden />
                  </button>
                )}</h2>
                {shown && <div className="country-grid">{items.map((c) => <CountryTile key={c.code} c={c} on={visited.has(c.code)} onToggle={toggle} />)}</div>}
              </section>
            );
          })}
        </div>
      )}
      <p className="tiny muted mt-16">
        {TOTAL} pays : les 193 membres de l'ONU, le Vatican, la Palestine, le Kosovo et Taïwan. Les territoires, comme la Guadeloupe ou le Groenland,
        se cochent aussi mais comptent à part. Frontières : Natural Earth.
      </p>
    </Page>
  );
}

function CountryTile({ c, on, onToggle }: { c: Country; on: boolean; onToggle: (code: string) => void }) {
  return (
    <button type="button" className={`country ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onToggle(c.code)}>
      <CheckBox on={on} /><span className="ellipsis" title={c.name}>{c.name}</span>{c.territory && <span className="tiny faint">territoire</span>}
    </button>
  );
}
