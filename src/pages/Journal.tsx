import { useLiveQuery } from 'dexie-react-hooks';
import { Check, LineChart, Lightbulb, NotebookPen, Pin, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { JournalEntry, Note } from '../db/schema';
import { EMPTY_JOURNAL, deleteJournal, saveJournal, saveMood, saveNote } from '../db/repo';
import { DayNav } from '../components/controls';
import { FaceIcon, MOOD_LABELS } from '../components/icons';
import { Page } from '../components/layout';
import { Card, Empty, Rating, SearchField, Seg, Tabs, useConfirm, useDebouncedSave } from '../components/ui';
import { cap, fmt, fmtShort } from '../lib/dates';
import { journalStarters, journalText, withStarter } from '../lib/journal';
import { dayMood } from '../lib/mood';
import { keyOf } from '../lib/stats';
import { useIsMobile, useNow, useToday } from '../lib/hooks';
import { count, excerpt, matches } from '../lib/text';
import { NoteEditor } from './Growth';

type Tab = 'journal' | 'notes';
type Kind = 'all' | 'note' | 'idea';

export default function Journal() {
  const [params, setParams] = useSearchParams();
  const mobile = useIsMobile();
  const today = useToday();
  const tab: Tab = params.get('tab') === 'notes' ? 'notes' : 'journal';
  const date = params.get('date') || today;
  const setDate = (d: string) => setParams(d === today ? {} : { date: d });
  const [kind, setKind] = useState<Kind>('all');
  const [creating, setCreating] = useState(false);
  const nav = <DayNav date={date} today={today} onChange={setDate} max={today} />;
  return (
    <Page title="Journal" sub={mobile ? undefined : 'Votre espace d\'écriture, visible de vous seul'} toolbar={tab === 'journal' && !mobile ? nav : undefined}
      add={tab === 'notes' ? { label: kind === 'idea' ? 'Nouvelle idée' : 'Nouvelle note', run: () => setCreating(true) } : null}>
      <Tabs label="Journal" value={tab} onChange={(t) => setParams(t === 'notes' ? { tab: 'notes' } : {})} options={[{ id: 'journal', label: 'Journal quotidien' }, { id: 'notes', label: 'Notes et idées' }]} />
      {tab === 'journal'
        ? <>{mobile && <div className="toolbar">{nav}</div>}<Daily date={date} today={today} setDate={setDate} /></>
        : <Notes kind={kind} setKind={setKind} creating={creating} setCreating={setCreating} />}
    </Page>
  );
}

const PROMPTS: { k: 'wins' | 'lessons' | 'gratitude' | 'tomorrow'; label: string; ph: string }[] = [
  { k: 'wins', label: 'Réussites du jour', ph: 'Ce qui s\'est bien passé, même petit…' },
  { k: 'lessons', label: 'Ce que j\'ai appris', ph: 'Une leçon, une prise de conscience…' },
  { k: 'gratitude', label: 'Gratitude', ph: 'Ce pour quoi je suis reconnaissant…' },
  { k: 'tomorrow', label: 'Priorité de demain', ph: 'La chose la plus importante demain…' },
];

function Daily({ date, today, setDate }: { date: string; today: string; setDate: (d: string) => void }) {
  const loaded = useLiveQuery(async () => {
    const [entry, health] = await Promise.all([db.journal.get(date), db.health.get(date)]);
    return { date, entry: entry ?? null, mood: dayMood(health, entry) };
  }, [date]);
  const entry = loaded?.date === date ? loaded.entry : undefined;
  const [form, setForm] = useState<JournalEntry | null>(null);
  const [saved, setSaved] = useState(true);
  const { confirm, node } = useConfirm();

  // Recharge le formulaire au changement de jour (pas à chaque enregistrement, pour ne pas écraser la frappe).
  const ready = entry !== undefined;
  useEffect(() => {
    if (ready) { setForm(entry ?? EMPTY_JOURNAL(date)); setSaved(true); } else setForm(null);
  }, [date, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const persist = useDebouncedSave(async (f: JournalEntry) => {
    // L'humeur a son propre enregistrement (`saveMood`) : l'écriture ne doit pas remettre une ancienne valeur.
    const { date: d, updatedAt: _u, mood: _m, ...rest } = f;
    await saveJournal(d, rest);
    setSaved(true);
  }, 600, date);
  const update = (p: Partial<JournalEntry>) => {
    if (!form) return;
    const f = { ...form, ...p };
    setForm(f);
    setSaved(false);
    persist(f);
  };
  const remove = async () => {
    if (!(await confirm(`Supprimer la page de ce jour ?${loaded?.mood ? ' L\'humeur notée reste dans Santé & énergie.' : ''}`))) return;
    await deleteJournal(date);
    setForm(EMPTY_JOURNAL(date));
  };

  return (
    <div className="split">
      <Card className="journal-paper" title={cap(fmt(date, date.slice(0, 4) === today.slice(0, 4) ? 'EEEE d MMMM' : 'EEEE d MMMM yyyy'))}
        actions={(entry || loaded?.mood || !saved) && <span className="tiny muted row gap-4" aria-live="polite">{saved ? <><Check size={13} />Enregistré</> : 'Enregistrement…'}</span>}>
        {form && form.date === date && (
          <div className="col gap-16">
            <div className="journal-mood">
              <div className="col gap-4">
                <span className="mood-head"><span className="small muted">Humeur</span><Link className="link" to="/health?chart=mood"><LineChart size={14} aria-hidden />Voir l'historique</Link></span>
                <Rating label="Humeur" value={loaded?.mood} onChange={(mood) => saveMood(date, mood)} />
              </div>
              <div className="col gap-4"><span className="small muted">Note de la journée</span>
                <Seg label="Note de la journée, sur 5" value={form.rating ?? 0} onChange={(r) => update({ rating: r === form.rating ? null : r })} options={[1, 2, 3, 4, 5].map((n) => ({ id: n, label: `${n}` }))} />
              </div>
            </div>
            <Writing key={date} form={form} date={date} today={today} update={update} />
            {entry && <button className="btn ghost sm danger self-start" onClick={remove}><Trash2 size={14} />Supprimer cette page</button>}
          </div>
        )}
        {node}
      </Card>
      <PastPages date={date} today={today} setDate={setDate} />
    </div>
  );
}

function Writing({ form, date, today, update }: { form: JournalEntry; date: string; today: string; update: (p: Partial<JournalEntry>) => void }) {
  const mobile = useIsMobile();
  const now = useNow();
  const area = useRef<HTMLTextAreaElement>(null);
  const tasks = useLiveQuery(() => db.tasks.where('date').equals(date).toArray(), [date]);
  const [help, setHelp] = useState(false);
  const [opened, setOpened] = useState<string[]>([]);
  const empty = !form.content.trim();
  const starters = tasks && (empty || help) ? journalStarters(date, tasks, today, now) : [];
  const start = (s: string) => {
    const content = withStarter(form.content, s);
    update({ content });
    setHelp(false);
    // Le curseur se place à la fin, prêt à continuer la phrase.
    requestAnimationFrame(() => { area.current?.focus(); area.current?.setSelectionRange(content.length, content.length); });
  };
  // Sur mobile, les questions sans réponse restent repliées ; sur ordinateur, elles sont toutes visibles.
  const shown = PROMPTS.filter((p) => !mobile || form[p.k]?.trim() || opened.includes(p.k));
  const folded = PROMPTS.filter((p) => !shown.includes(p));
  return (
    <>
      <div className="writing">
        <textarea ref={area} className="textarea bare" placeholder="Écrivez librement : ce que vous avez vécu, pensé, ressenti…" value={form.content}
          onChange={(e) => update({ content: e.target.value })} aria-label="Journal libre" />
        {starters.length > 0 && (
          <div className="starters">
            <span className="small muted">{empty ? 'Pour démarrer' : 'Pour continuer'}</span>
            <div className="row wrap gap-8">{starters.map((s) => <button type="button" className="starter" key={s} onClick={() => start(s)}><span className="ellipsis">{s.trim()}…</span></button>)}</div>
          </div>
        )}
        {!empty && !help && <button type="button" className="btn ghost sm self-start" onClick={() => setHelp(true)}><Sparkles size={14} />Besoin d'une amorce ?</button>}
      </div>
      {shown.length > 0 && (
        <div className="grid grid-2 prompts">
          {shown.map((p) => (
            <label className="prompt-card" key={p.k}>
              <span>{p.label}</span>
              <textarea className="textarea bare" autoFocus={opened.at(-1) === p.k} placeholder={p.ph} value={form[p.k] ?? ''}
                onChange={(e) => update({ [p.k]: e.target.value })} />
            </label>
          ))}
        </div>
      )}
      {folded.length > 0 && (
        <div className="prompt-folded">
          {folded.map((p) => <button type="button" key={p.k} onClick={() => setOpened([...opened, p.k])}><Plus size={16} aria-hidden />{p.label}</button>)}
        </div>
      )}
    </>
  );
}

const FIRST = 8;

function PastPages({ date, today, setDate }: { date: string; today: string; setDate: (d: string) => void }) {
  const all = useLiveQuery(async () => {
    const health = new Map((await db.health.toArray()).map((h) => [h.date, h]));
    return (await db.journal.orderBy('date').reverse().toArray()).map((j) => ({ ...j, mood: dayMood(health.get(j.date), j) }));
  }, []);
  const [q, setQ] = useState('');
  const [more, setMore] = useState(false);
  const pages = useMemo(() => (all ?? []).filter((j) => { const t = journalText(j); return t && (!q.trim() || matches(q, t)); }), [all, q]);
  const shown = more || q.trim() ? pages : pages.slice(0, FIRST);
  const months = [...new Set(shown.map((j) => j.date.slice(0, 7)))];
  const total = (all ?? []).filter(journalText).length;
  return (
    <Card title="Pages écrites" icon={<NotebookPen size={16} />} actions={total > 0 && <span className="small muted">{count(total, 'page')}</span>}>
      {total > 3 && <SearchField label="Rechercher dans le journal" value={q} onChange={setQ} />}
      {months.map((m) => (
        <div key={m} className="page-month">
          <h3 className="eyebrow">{cap(fmt(`${m}-01`, m.slice(0, 4) === today.slice(0, 4) ? 'MMMM' : 'MMMM yyyy'))}</h3>
          <div className="event-list">
            {shown.filter((j) => j.date.startsWith(m)).map((j) => (
              <button key={j.date} className={`event-line ${j.date === date ? 'on' : ''}`} aria-current={j.date === date || undefined} onClick={() => { setDate(j.date); if (innerWidth <= 900) scrollTo({ top: 0 }); }}>
                <span className="event-date"><b>{fmt(j.date, 'd')}</b><span>{fmt(j.date, 'EEE')}</span></span>
                <span className="grow small clamp-2">{q.trim() ? excerpt(journalText(j), q) : j.content.trim() || journalText(j)}</span>
                {j.mood && <span className="muted" role="img" aria-label={`Humeur : ${MOOD_LABELS[j.mood - 1].toLowerCase()}`} title={`Humeur : ${MOOD_LABELS[j.mood - 1].toLowerCase()}`}><FaceIcon level={j.mood} size={18} /></span>}
              </button>
            ))}
          </div>
        </div>
      ))}
      {shown.length < pages.length && <button className="btn sm mt-8" onClick={() => setMore(true)}>Voir les {pages.length - shown.length} autres</button>}
      {all && !pages.length && <p className="small muted">{q ? 'Aucune page ne contient ces mots.' : 'Vos pages passées apparaîtront ici.'}</p>}
    </Card>
  );
}

function Notes({ kind, setKind, creating, setCreating }: { kind: Kind; setKind: (k: Kind) => void; creating: boolean; setCreating: (v: boolean) => void }) {
  const [params, setParams] = useSearchParams();
  const notes = useLiveQuery(() => db.notes.filter((n) => n.kind !== 'reflection').toArray(), []);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Note | null>(null);
  const openId = params.get('open');
  useEffect(() => {
    if (openId && notes) {
      const n = notes.find((x) => x.id === openId) ?? null;
      if (n) setEdit(n);
      params.delete('open');
      setParams(params, { replace: true });
    }
  }, [openId, notes]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = (notes ?? [])
    .filter((n) => (kind === 'all' || n.kind === kind) && (!q.trim() || matches(q, n.title, n.body, ...n.tags)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  let empty: ReactNode = null;
  if (notes && !list.length) {
    empty = q.trim()
      ? <Empty icon={<Search size={20} />} title="Aucun résultat">Essayez un autre mot.</Empty>
      : (
        <Empty icon={<Lightbulb size={20} />} title={kind === 'idea' ? 'Aucune idée pour l\'instant' : 'Aucune note pour l\'instant'}
          action={<button className="btn sm" onClick={() => setCreating(true)}>{kind === 'idea' ? 'Noter une idée' : 'Écrire une note'}</button>}>
          Tout ce que vous notez ici se retrouve avec la recherche.
        </Empty>
      );
  }
  return (
    <>
      <div className="filters">
        <Seg label="Type" value={kind} onChange={setKind} options={[{ id: 'all', label: 'Tout' }, { id: 'note', label: 'Notes' }, { id: 'idea', label: 'Idées' }]} />
        <SearchField label="Rechercher dans les notes" value={q} onChange={setQ} />
      </div>
      {empty ? <div className="card">{empty}</div> : (
        <div className="grid grid-3">
          {list.map((n) => (
            <article className="card note" key={n.id}>
              <button className="note-open" onClick={() => setEdit(n)}>
                <span className="tiny muted row gap-4">{n.kind === 'idea' ? <Lightbulb size={13} aria-hidden /> : <NotebookPen size={13} aria-hidden />}{n.kind === 'idea' ? 'Idée' : 'Note'}, {fmtShort(keyOf(n.updatedAt))}</span>
                <h3 className="clamp-2">{n.title || 'Sans titre'}</h3>
                {n.body && <span className="note-body">{n.body}</span>}
                {n.tags.length > 0 && <span className="tiny muted ellipsis note-tags">{n.tags.join(', ')}</span>}
              </button>
              <button className={`btn ghost sm icon note-pin ${n.pinned ? 'pinned' : ''}`} onClick={() => saveNote({ kind: n.kind, pinned: !n.pinned }, n.id)} aria-pressed={n.pinned} aria-label={`Épingler : ${n.title || 'Sans titre'}`} title={n.pinned ? 'Ne plus épingler' : 'Épingler'}>
                <Pin size={15} fill={n.pinned ? 'currentColor' : 'none'} />
              </button>
            </article>
          ))}
        </div>
      )}
      {(edit || creating) && <NoteEditor note={edit ?? undefined} kind={edit?.kind ?? (kind === 'idea' ? 'idea' : 'note')} onClose={() => { setEdit(null); setCreating(false); }} />}
    </>
  );
}
