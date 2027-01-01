import { Cake, CalendarDays, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { Birthday } from '../db/schema';
import { deleteBirthday, saveBirthday } from '../db/repo';
import { ageLabel, inDays, monthDays, upcoming, yearError, type Occurrence } from '../lib/birthdays';
import { cap, fmt, fmtLong, todayKey } from '../lib/dates';
import { uid } from '../lib/id';
import { Select } from './controls';
import { Field, Modal, useToast } from './ui';

const two = (n: number) => String(n).padStart(2, '0');
const MONTHS = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, label: cap(fmt(`2000-${two(i + 1)}-01`, 'MMMM')) }));

export function BirthdayEditor({ birthday, onClose }: { birthday?: Birthday; onClose: () => void }) {
  const toast = useToast();
  const onCalendar = useLocation().pathname === '/calendar';
  const today = todayKey();
  const [id] = useState(() => birthday?.id ?? uid());
  const [name, setName] = useState(birthday?.name ?? '');
  const [month, setMonth] = useState(birthday ? +birthday.date.slice(0, 2) : 0); // 0 : pas encore choisi
  const [day, setDay] = useState(birthday ? +birthday.date.slice(3) : 0);
  const [year, setYear] = useState(birthday?.year ? String(birthday.year) : '');
  const [note, setNote] = useState(birthday?.note ?? '');

  const date = month && day ? `${two(month)}-${two(day)}` : null;
  const error = date ? yearError(year, date, today) : null;
  // L'erreur attend que l'année soit écrite en entier : rien ne clignote pendant la frappe.
  const shown = year.trim().length >= 4 ? error : null;
  const next = date && !error ? upcoming([{ id, name, date, year: +year || null, note, createdAt: 0, updatedAt: 0 }], today)[0] : null;
  const ok = !!name.trim() && !!date && !error;

  const save = async () => {
    if (!ok) return;
    await saveBirthday({ id, name: name.trim(), date: date!, year: +year || null, note: note.trim() });
    toast(birthday ? 'Anniversaire mis à jour' : 'Anniversaire ajouté');
    onClose();
  };
  return (
    <Modal title={birthday ? 'Modifier l\'anniversaire' : 'Nouvel anniversaire'} onClose={onClose}
      footer={<>
        {birthday && <button className="btn danger left" onClick={async () => { await deleteBirthday(birthday); toast('Anniversaire supprimé', { label: 'Annuler', run: () => saveBirthday(birthday) }); onClose(); }}><Trash2 size={15} />Supprimer</button>}
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn primary" onClick={save} disabled={!ok}>{birthday ? 'Enregistrer' : 'Ajouter'}</button>
      </>}>
      <input className="input title" data-autofocus aria-label="Nom" placeholder="Prénom ou nom" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      <div className="grid birthday-fields">
        <Field label="Jour"><Select label="Jour" value={day} onChange={setDay} options={Array.from({ length: month ? monthDays(month) : 31 }, (_, i) => ({ id: i + 1, label: String(i + 1) }))} /></Field>
        <Field label="Mois"><Select label="Mois" value={month} onChange={(m) => { setMonth(m); setDay((d) => Math.min(d, monthDays(m))); }} options={MONTHS} /></Field>
        <Field label="Année (facultatif)"><input className="input" inputMode="numeric" maxLength={4} placeholder="Ex. 1990" value={year} aria-invalid={!!shown} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} /></Field>
      </div>
      <p className={`small ${shown ? 'warn' : 'muted'}`} role="status">
        {shown ?? (next ? `${next.age ? `Fêtera ses ${ageLabel(next.age)} le` : 'Prochaine fête le'} ${fmtLong(next.date).toLowerCase()}, ${inDays(next.date, today)}.` : 'L\'année sert seulement à calculer l\'âge.')}
      </p>
      <Field label="Note"><textarea className="textarea" rows={2} placeholder="Idée de cadeau, adresse…" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {birthday && next && !onCalendar && <Link className="more" to={`/calendar?date=${next.date}`} onClick={onClose}><CalendarDays size={14} aria-hidden />Voir dans le calendrier</Link>}
    </Modal>
  );
}

/** Une ligne d'anniversaire : même présentation que les événements du calendrier. */
export function BirthdayLine({ item, today, onOpen, note, label, icon }: {
  item: Occurrence; today: string; onOpen: () => void;
  note?: boolean; // affiche la note
  label?: boolean; // précise « Anniversaire », parmi d'autres événements
  icon?: boolean; // un gâteau à la place de la date, quand le jour est déjà affiché
}) {
  const { birthday: b, date, age } = item;
  return (
    <button className={`event-line birthday ${date === today ? 'on' : ''} ${date < today ? 'past' : ''}`} onClick={onOpen}>
      <span className="event-date">{icon ? <Cake size={20} className="cake" aria-hidden /> : <><b>{fmt(date, 'd')}</b><span>{fmt(date, 'EEE')}</span></>}</span>
      <span className="grow">
        <span className="ellipsis name">{b.name}</span>
        <span className="tiny muted row gap-4">{label && <Cake size={12} className="cake" aria-hidden />}{cap([(label || icon) && 'anniversaire', ageLabel(age), !icon && inDays(date, today)].filter(Boolean).join(' · '))}</span>
        {note && b.note && <span className="tiny muted ellipsis birthday-note">{b.note}</span>}
      </span>
    </button>
  );
}
