import { MapPin, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { addCities, removeCity, restoreCity } from '../db/repo';
import type { City } from '../db/schema';
import type { Country } from '../lib/countries';
import { count } from '../lib/text';
import { Empty, useToast } from './ui';

/** À côté du globe : chaque pays visité, ses villes juste en dessous. */
export function VisitedPanel({ countries, cities }: { countries: Country[]; cities: City[] }) {
  const [adding, setAdding] = useState<string | null>(null); // pays dont la saisie est ouverte
  const total = countries.reduce((n, c) => n + cities.filter((v) => v.country === c.code).length, 0);
  return (
    <aside className="visited-side" aria-labelledby="visited-title">
      <div className="card visited-panel">
        <header className="card-head">
          <span className="icon" aria-hidden><MapPin size={17} /></span>
          <h2 id="visited-title">Pays et villes</h2>
          {!!countries.length && <span className="actions small muted tabular">{count(total, 'ville')}</span>}
        </header>
        {countries.length ? (
          <ul className="visited-list">
            {countries.map((c) => <CountryCities key={c.code} country={c} cities={cities.filter((v) => v.country === c.code)} adding={adding === c.code} onAdding={(on) => setAdding(on ? c.code : null)} />)}
          </ul>
        ) : <Empty title="Aucun pays coché">Cochez un pays sur le globe : vous pourrez ensuite noter ses villes ici.</Empty>}
      </div>
    </aside>
  );
}

function CountryCities({ country, cities, adding, onAdding }: { country: Country; cities: City[]; adding: boolean; onAdding: (on: boolean) => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const add = async () => {
    if (!text.trim()) return;
    const typed = text;
    setText(''); // le champ reste ouvert : on enchaîne les villes
    if (!(await addCities(country, typed))) toast('Cette ville est déjà dans la liste');
  };
  const remove = async (v: City) => { await removeCity(v); toast(`${v.name} : retirée`, { label: 'Annuler', run: () => restoreCity(v) }); };
  const close = () => { setText(''); onAdding(false); };
  return (
    <li>
      <div className="visited-country">
        <h3 className="ellipsis" title={country.name}>{country.name}</h3>
        <button type="button" className="btn ghost sm icon" aria-expanded={adding} aria-label={adding ? `Fermer la saisie, ${country.name}` : `Ajouter une ville, ${country.name}`} title={adding ? 'Fermer' : 'Ajouter une ville'} onClick={() => (adding ? close() : onAdding(true))}>
          {adding ? <X size={16} /> : <Plus size={16} />}
        </button>
      </div>
      {!!cities.length && (
        <ul className="visited-cities" aria-label={`Villes visitées, ${country.name}`}>
          {cities.map((v) => (
            <li key={v.name} className="chip"><span className="ellipsis" title={v.name}>{v.name}</span>
              <button type="button" onClick={() => remove(v)} aria-label={`Retirer ${v.name}`} title="Retirer"><X size={13} /></button>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <form className="visited-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input className="input" autoFocus maxLength={200} enterKeyHint="done" aria-label={`Ville visitée, ${country.name}`} placeholder="Ville, ou plusieurs : Lyon, Nice" value={text}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }} />
          <button className="btn primary icon" disabled={!text.trim()} aria-label="Ajouter la ville" title="Ajouter"><Plus size={17} /></button>
        </form>
      )}
    </li>
  );
}
