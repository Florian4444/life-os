import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, GraduationCap, Lightbulb, Star, Target, Trash2, TrendingUp } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Book, Learning, Note, Skill } from '../db/schema';
import {
  deleteBook, deleteLearning, deleteNote, deleteSkill, saveBook, saveLearning, saveNote, saveSkill,
} from '../db/repo';
import { Page, useEditors } from '../components/layout';
import {
  AreaSelect, Card, Empty, Field, Modal, Progress, Seg, Stars, Tabs, useConfirm, useToast,
} from '../components/ui';
import { NumberField, Select, Slider } from '../components/controls';
import { areaColor, areaLabel } from '../lib/areas';
import { REVIEW_QUESTIONS } from '../lib/coach';
import { fmtShort, shiftKey, todayKey } from '../lib/dates';
import { deadline, goalProgress } from '../lib/goals';
import { useIsMobile } from '../lib/hooks';
import { keyOf } from '../lib/stats';
import { count } from '../lib/text';

type Tab = 'overview' | 'books' | 'learning' | 'skills' | 'reflections';
interface Creating { creating: boolean; setCreating: (v: boolean) => void }

const TABS: { id: Tab; label: string; add?: string }[] = [
  { id: 'overview', label: 'Vue d\'ensemble' },
  { id: 'books', label: 'Livres', add: 'Ajouter un livre' },
  { id: 'learning', label: 'Formations', add: 'Ajouter une formation' },
  { id: 'skills', label: 'Compétences', add: 'Ajouter une compétence' },
  { id: 'reflections', label: 'Réflexions', add: 'Nouvelle réflexion' },
];

export default function Growth() {
  const [params, setParams] = useSearchParams();
  const mobile = useIsMobile();
  const [creating, setCreating] = useState(false);
  // Une adresse inconnue ou ancienne (`?tab=goals`) mène à la vue d'ensemble, qui montre ces objectifs.
  const tab = TABS.find((t) => t.id === params.get('tab')) ?? TABS[0];
  const go = (id: Tab) => { setCreating(false); setParams(id === 'overview' ? {} : { tab: id }); };
  const c = { creating, setCreating };
  return (
    <Page title="Développement" sub={mobile ? undefined : 'Ce que vous lisez, apprenez et améliorez'}
      add={tab.add ? { label: tab.add, run: () => setCreating(true) } : null}>
      <Tabs label="Développement" value={tab.id} onChange={go} options={TABS} />
      {tab.id === 'overview' && <Overview go={go} />}
      {tab.id === 'books' && <Books {...c} />}
      {tab.id === 'learning' && <Learnings {...c} />}
      {tab.id === 'skills' && <Skills {...c} />}
      {tab.id === 'reflections' && <Reflections {...c} />}
    </Page>
  );
}

/* ---------- Vue d'ensemble ---------- */

function Overview({ go }: { go: (t: Tab) => void }) {
  const { open } = useEditors();
  const [edit, setEdit] = useState<{ book?: Book; learning?: Learning; skill?: Skill; note?: Note } | null>(null);
  const data = useLiveQuery(async () => ({
    books: await db.books.toArray(), learnings: await db.learnings.toArray(), skills: await db.skills.toArray(),
    notes: await db.notes.where('kind').equals('reflection').reverse().sortBy('updatedAt'),
    goals: await db.goals.filter((g) => g.status === 'active' && (g.area === 'learning' || g.area === 'personal')).toArray(),
  }), []);
  if (!data) return null;
  const today = todayKey();
  const reading = data.books.filter((b) => b.status === 'reading');
  const studying = data.learnings.filter((l) => l.status === 'inprogress');
  const goals = data.goals.sort((a, b) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999'));
  // Les compétences où l'écart entre le niveau actuel et le niveau visé est le plus grand d'abord.
  const skills = [...data.skills].sort((a, b) => (b.target - b.level) - (a.target - a.level)).slice(0, 5);
  const more = (label: string, to: Tab) => <button className="more link-btn" onClick={() => go(to)}>{label}</button>;
  const none = (text: string, label: string, run: () => void) => <div className="none"><p className="small muted">{text}</p><button className="btn sm" onClick={run}>{label}</button></div>;
  return (
    <div className="split">
      <div className="col gap-16">
        <Card title="En cours" icon={<BookOpen size={16} />}>
          {reading.length + studying.length ? (
            <div className="list rows">
              {reading.map((b) => <BookRow key={b.id} b={b} onClick={() => setEdit({ book: b })} />)}
              {studying.map((l) => <LearningRow key={l.id} l={l} onClick={() => setEdit({ learning: l })} />)}
            </div>
          ) : none('Aucune lecture ni formation commencée.', 'Voir mes livres', () => go('books'))}
        </Card>
        <Card title="Objectifs liés" icon={<Target size={16} />} actions={goals.length > 0 && <Link className="more" to="/goals">Tous les objectifs</Link>}>
          {goals.length ? (
            <div className="list rows">
              {goals.map((g) => {
                const due = deadline(g.targetDate, today);
                return (
                  <Link to={`/goals?open=${g.id}`} className="line" key={g.id}>
                    <span className="line-top"><span className="name clamp-2">{g.title}</span><span className="num">{goalProgress(g)} %</span></span>
                    <Progress value={goalProgress(g)} thin label={`Avancement : ${g.title}`} />
                    <span className="tiny muted row gap-12"><Area id={g.area} />{due && <span className={due.tone}>{due.text}</span>}</span>
                  </Link>
                );
              })}
            </div>
          ) : none('Vos objectifs des domaines Apprentissage et Personnel s\'affichent ici.', 'Créer un objectif', () => open({ kind: 'goal' }))}
        </Card>
      </div>
      <div className="col gap-16">
        <Card title="Compétences" icon={<TrendingUp size={16} />} actions={data.skills.length > 0 && more('Tout voir', 'skills')}>
          {skills.length ? (
            <div className="list rows">{skills.map((s) => <SkillRow key={s.id} s={s} onClick={() => setEdit({ skill: s })} />)}</div>
          ) : none('Situez votre niveau actuel et celui que vous visez.', 'Évaluer une compétence', () => go('skills'))}
        </Card>
        <Card title="Dernières réflexions" icon={<Lightbulb size={16} />} actions={data.notes.length > 0 && more('Tout voir', 'reflections')}>
          {data.notes.length ? (
            <div className="list rows">
              {data.notes.slice(0, 3).map((n) => (
                <button className="line" key={n.id} onClick={() => setEdit({ note: n })}>
                  <span className="line-top"><span className="name clamp-2">{n.title || 'Sans titre'}</span><span className="tiny muted">{fmtShort(keyOf(n.updatedAt))}</span></span>
                  <span className="small muted clamp-2">{n.body}</span>
                </button>
              ))}
            </div>
          ) : none('Prenez du recul : ce qui marche, ce qui coince.', 'Écrire une réflexion', () => go('reflections'))}
        </Card>
      </div>
      {edit?.book && <BookEditor book={edit.book} onClose={() => setEdit(null)} />}
      {edit?.learning && <LearningEditor item={edit.learning} onClose={() => setEdit(null)} />}
      {edit?.skill && <SkillEditor skill={edit.skill} onClose={() => setEdit(null)} />}
      {edit?.note && <NoteEditor note={edit.note} kind="reflection" onClose={() => setEdit(null)} />}
    </div>
  );
}

const Area = ({ id }: { id: Skill['area'] }) => <span className="row gap-4"><span className="dot" style={{ background: areaColor(id) }} />{areaLabel(id)}</span>;

/** Une ligne cliquable : titre et valeur, avancement, précision. */
function Line({ title, value, progress, children, onClick }: { title: string; value?: ReactNode; progress?: number | null; children?: ReactNode; onClick: () => void }) {
  return (
    <button className="line" onClick={onClick}>
      <span className="line-top"><span className="name clamp-2">{title}</span>{value}</span>
      {progress != null && <Progress value={progress} thin label={`Avancement : ${title}`} />}
      {children && <span className="tiny muted">{children}</span>}
    </button>
  );
}

/* ---------- Livres ---------- */

const bookProgress = (b: Book) => (b.status === 'reading' && b.pages && b.currentPage != null ? Math.min(100, (b.currentPage / b.pages) * 100) : null);

function BookRow({ b, onClick }: { b: Book; onClick: () => void }) {
  const p = bookProgress(b);
  const facts = [b.author,
    b.status === 'reading' && b.currentPage != null && (b.pages ? `page ${b.currentPage} sur ${b.pages}` : `page ${b.currentPage}`),
    b.status === 'toread' && b.pages && count(b.pages, 'page'),
    b.status === 'done' && b.finishedAt && `terminé le ${fmtShort(b.finishedAt)}${b.finishedAt.slice(0, 4) === todayKey().slice(0, 4) ? '' : ` ${b.finishedAt.slice(0, 4)}`}`].filter(Boolean).join(' · ');
  return (
    <Line title={b.title} progress={p} onClick={onClick}
      value={b.status === 'done' ? (b.rating ? <Stars value={b.rating} /> : undefined) : p !== null ? <span className="num">{Math.round(p)} %</span> : undefined}>
      {facts || undefined}
    </Line>
  );
}

function Books({ creating, setCreating }: Creating) {
  const books = useLiveQuery(() => db.books.toArray(), []);
  const [edit, setEdit] = useState<Book | null>(null);
  if (!books) return null;
  const year = todayKey().slice(0, 4);
  const of = (s: Book['status']) => books.filter((b) => b.status === s).sort((a, b) => (s === 'done' ? (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '') : 0) || b.updatedAt - a.updatedAt);
  const readThisYear = books.filter((b) => b.status === 'done' && b.finishedAt?.startsWith(year)).length;
  const col = (s: Book['status'], title: string, empty: string) => (
    <Card title={title} actions={of(s).length > 0 && <span className="small muted">{s === 'done' ? `${readThisYear} en ${year}` : count(of(s).length, 'livre')}</span>}>
      {of(s).length ? <div className="list rows">{of(s).map((b) => <BookRow key={b.id} b={b} onClick={() => setEdit(b)} />)}</div> : <p className="small muted">{empty}</p>}
    </Card>
  );
  return (
    <>
      {books.length ? (
        <div className="col gap-16">
          {col('reading', 'En cours de lecture', 'Aucune lecture en cours. Ouvrez un livre de votre liste et passez-le « En cours ».')}
          <div className="grid grid-2 top">{col('toread', 'À lire', 'Rien en attente.')}{col('done', 'Lus', 'Les livres terminés s\'ajoutent ici.')}</div>
        </div>
      ) : <div className="card"><Empty icon={<BookOpen size={20} />} title="Votre bibliothèque est vide" action={<button className="btn sm" onClick={() => setCreating(true)}>Ajouter un livre</button>}>Suivez vos lectures, vos notes et vos citations.</Empty></div>}
      {(edit || creating) && <BookEditor book={edit ?? undefined} onClose={() => { setEdit(null); setCreating(false); }} />}
    </>
  );
}

function BookEditor({ book, onClose }: { book?: Book; onClose: () => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Book>>(book ?? { title: '', author: '', status: 'toread', pages: null, currentPage: null, rating: null, notes: '' });
  const set = (p: Partial<Book>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!f.title?.trim()) return;
    const patch = { ...f, title: f.title.trim() };
    if (f.status === 'reading' && !f.startedAt) patch.startedAt = todayKey();
    if (f.status === 'done' && !f.finishedAt) { patch.finishedAt = todayKey(); if (f.pages) patch.currentPage = f.pages; }
    await saveBook(patch as Book, book?.id);
    toast(book ? 'Livre mis à jour' : 'Livre ajouté');
    onClose();
  };
  return (
    <Modal title={book ? 'Livre' : 'Nouveau livre'} onClose={onClose} footer={<>
      {book && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${book.title} » ?`)) { await deleteBook(book); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={save} disabled={!f.title?.trim()}>Enregistrer</button>
    </>}>
      <input className="input title" placeholder="Titre" value={f.title ?? ''} onChange={(e) => set({ title: e.target.value })} />
      <div className="grid grid-2">
        <Field label="Auteur"><input className="input" value={f.author ?? ''} onChange={(e) => set({ author: e.target.value })} /></Field>
        <Field label="Statut">
          <Select value={f.status ?? 'toread'} onChange={(status) => set({ status })} options={[{ id: 'toread', label: 'À lire' }, { id: 'reading', label: 'En cours' }, { id: 'done', label: 'Lu' }]} />
        </Field>
        <Field label="Pages" group><NumberField nullable label="Nombre de pages" step={10} value={f.pages ?? null} onChange={(pages) => set({ pages })} /></Field>
        <Field label="Page actuelle" group><NumberField nullable label="Page actuelle" step={10} value={f.currentPage ?? null} onChange={(currentPage) => set({ currentPage })} /></Field>
      </div>
      {f.status === 'done' && (
        <Field label="Note" group>
          <div className="row gap-4">{[1, 2, 3, 4, 5].map((n) => (
            <button key={n} className="btn sm icon" onClick={() => set({ rating: f.rating === n ? null : n })} aria-pressed={(f.rating ?? 0) >= n} aria-label={count(n, 'étoile')} style={{ color: (f.rating ?? 0) >= n ? 'var(--series-6)' : 'var(--text-3)' }}><Star size={16} fill={(f.rating ?? 0) >= n ? 'currentColor' : 'none'} /></button>
          ))}</div>
        </Field>
      )}
      <Field label="Notes, idées clés, citations"><textarea className="textarea" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      {node}
    </Modal>
  );
}

/* ---------- Formations ---------- */

const LEARNING_STATUS = { planned: 'Prévue', inprogress: 'En cours', done: 'Terminée' };

function LearningRow({ l, onClick }: { l: Learning; onClick: () => void }) {
  return (
    <Line title={l.title} progress={l.status === 'inprogress' ? l.progress : null} onClick={onClick} value={l.status === 'inprogress' ? <span className="num">{l.progress} %</span> : undefined}>
      {[l.provider, l.status === 'done' && l.finishedAt ? `terminée le ${fmtShort(l.finishedAt)}` : l.status === 'inprogress' ? null : LEARNING_STATUS[l.status].toLowerCase()].filter(Boolean).join(' · ') || undefined}
    </Line>
  );
}

function Learnings({ creating, setCreating }: Creating) {
  const items = useLiveQuery(() => db.learnings.toArray(), []);
  const [edit, setEdit] = useState<Learning | null>(null);
  if (!items) return null;
  const groups = ([['inprogress', 'En cours'], ['planned', 'Prévues'], ['done', 'Terminées']] as const).map(([id, label]) => ({ id, label, list: items.filter((l) => l.status === id) })).filter((g) => g.list.length);
  return (
    <>
      {items.length ? (
        <div className="col gap-16">
          {groups.map((g) => (
            <Card key={g.id} title={g.label} actions={<span className="small muted">{count(g.list.length, 'formation')}</span>}>
              <div className="list rows">{g.list.map((l) => <LearningRow key={l.id} l={l} onClick={() => setEdit(l)} />)}</div>
            </Card>
          ))}
        </div>
      ) : <div className="card"><Empty icon={<GraduationCap size={20} />} title="Aucune formation suivie" action={<button className="btn sm" onClick={() => setCreating(true)}>Ajouter une formation</button>}>Cours, certifications, langues : suivez votre progression.</Empty></div>}
      {(edit || creating) && <LearningEditor item={edit ?? undefined} onClose={() => { setEdit(null); setCreating(false); }} />}
    </>
  );
}

function LearningEditor({ item, onClose }: { item?: Learning; onClose: () => void }) {
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Learning>>(item ?? { title: '', provider: '', status: 'planned', progress: 0, notes: '' });
  const set = (p: Partial<Learning>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!f.title?.trim()) return;
    const patch = { ...f, title: f.title.trim() };
    if (f.status === 'inprogress' && !f.startedAt) patch.startedAt = todayKey();
    if (f.status === 'done') { patch.progress = 100; patch.finishedAt = f.finishedAt ?? todayKey(); }
    await saveLearning(patch as Learning, item?.id);
    onClose();
  };
  return (
    <Modal title={item ? 'Formation' : 'Nouvelle formation'} onClose={onClose} footer={<>
      {item && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${item.title} » ?`)) { await deleteLearning(item); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={save} disabled={!f.title?.trim()}>Enregistrer</button>
    </>}>
      <input className="input title" placeholder="Intitulé" value={f.title ?? ''} onChange={(e) => set({ title: e.target.value })} />
      <div className="grid grid-2">
        <Field label="Organisme ou support"><input className="input" value={f.provider ?? ''} onChange={(e) => set({ provider: e.target.value })} /></Field>
        <Field label="Statut">
          <Select value={f.status ?? 'planned'} onChange={(status) => set({ status })} options={[{ id: 'planned', label: 'Prévue' }, { id: 'inprogress', label: 'En cours' }, { id: 'done', label: 'Terminée' }]} />
        </Field>
      </div>
      <Field label={`Avancement : ${f.progress ?? 0} %`}><Slider value={f.progress ?? 0} label="Avancement" format={(v) => `${v} %`} onChange={(progress) => set({ progress })} /></Field>
      <Field label="Notes et apprentissages"><textarea className="textarea" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      {node}
    </Modal>
  );
}

/* ---------- Compétences ---------- */

const LEVELS = ['Débutant', 'Notions', 'Intermédiaire', 'Avancé', 'Expert'];

function SkillRow({ s, onClick, detail }: { s: Skill; onClick: () => void; detail?: boolean }) {
  const reached = s.level >= s.target;
  return (
    <button className="line skill" onClick={onClick}>
      <span className="grow">
        <span className="name">{s.name}</span>
        <span className="tiny muted">{LEVELS[s.level - 1]}{reached ? ', niveau visé atteint' : `, vise ${LEVELS[s.target - 1].toLowerCase()}`}</span>
        {detail && <span className="tiny muted row wrap gap-12"><Area id={s.area} />{s.history.length > 1 && <span>{count(s.history.length - 1, 'changement')} de niveau depuis le {fmtShort(s.history[0].date)}</span>}</span>}
      </span>
      <span className="level-dots" role="img" aria-label={`Niveau ${s.level} sur 5, niveau visé ${s.target}`}>
        {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= s.level ? 'on' : n <= s.target ? 'target' : ''} />)}
      </span>
    </button>
  );
}

function Skills({ creating, setCreating }: Creating) {
  const skills = useLiveQuery(() => db.skills.toArray(), []);
  const [edit, setEdit] = useState<Skill | null>(null);
  if (!skills) return null;
  return (
    <>
      <div className="card">
        {skills.length ? (
          <>
            <div className="legend skill-legend"><span><span className="level-dots"><i className="on" /></span>Niveau actuel</span><span><span className="level-dots"><i className="target" /></span>Niveau visé</span><span>De 1 (débutant) à 5 (expert)</span></div>
            <div className="list rows">{skills.map((s) => <SkillRow key={s.id} s={s} detail onClick={() => setEdit(s)} />)}</div>
          </>
        ) : <Empty icon={<TrendingUp size={20} />} title="Aucune compétence suivie" action={<button className="btn sm" onClick={() => setCreating(true)}>Ajouter une compétence</button>}>Évaluez-vous honnêtement et fixez un niveau visé.</Empty>}
      </div>
      {(edit || creating) && <SkillEditor skill={edit ?? undefined} onClose={() => { setEdit(null); setCreating(false); }} />}
    </>
  );
}

function SkillEditor({ skill, onClose }: { skill?: Skill; onClose: () => void }) {
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Skill>>(skill ?? { name: '', area: 'learning', level: 1, target: 3 });
  const set = (p: Partial<Skill>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!f.name?.trim()) return;
    await saveSkill({ name: f.name.trim(), area: f.area, level: f.level, target: f.target }, skill?.id);
    onClose();
  };
  const lv = (k: 'level' | 'target') => (
    <Seg label={k === 'level' ? 'Niveau actuel' : 'Niveau visé'} value={f[k] ?? 1} onChange={(n) => set({ [k]: n })} options={[1, 2, 3, 4, 5].map((n) => ({ id: n, label: `${n}` }))} />
  );
  return (
    <Modal title={skill ? 'Compétence' : 'Nouvelle compétence'} onClose={onClose} footer={<>
      {skill && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${skill.name} » ?`)) { await deleteSkill(skill); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={save} disabled={!f.name?.trim()}>Enregistrer</button>
    </>}>
      <input className="input title" placeholder="Ex. Prise de parole" value={f.name ?? ''} onChange={(e) => set({ name: e.target.value })} />
      <Field label="Domaine"><AreaSelect value={f.area ?? 'learning'} onChange={(area) => set({ area })} /></Field>
      <Field group label={`Niveau actuel : ${LEVELS[(f.level ?? 1) - 1]}`}>{lv('level')}</Field>
      <Field group label={`Niveau visé : ${LEVELS[(f.target ?? 3) - 1]}`}>{lv('target')}</Field>
      {skill && skill.history.length > 0 && (
        <div className="col gap-4"><span className="small muted">Historique</span>
          {skill.history.map((h, i) => <span key={i} className="tiny faint">{fmtShort(h.date)} : niveau {h.level}</span>)}
        </div>
      )}
      {node}
    </Modal>
  );
}

/* ---------- Réflexions et bilans ---------- */

function Reflections({ creating, setCreating }: Creating) {
  const notes = useLiveQuery(() => db.notes.where('kind').equals('reflection').reverse().sortBy('updatedAt'), []);
  const reviews = useLiveQuery(() => db.reviews.orderBy('week').reverse().toArray(), []);
  const [edit, setEdit] = useState<Note | null>(null);
  if (!notes || !reviews) return null;
  return (
    <div className="split">
      <Card title="Réflexions" icon={<Lightbulb size={16} />}>
        {notes.length ? (
          <div className="list rows">
            {notes.map((n) => (
              <button className="line" key={n.id} onClick={() => setEdit(n)}>
                <span className="line-top"><span className="name clamp-2">{n.title || 'Sans titre'}</span><span className="tiny muted">{fmtShort(keyOf(n.updatedAt))}</span></span>
                <span className="note-body">{n.body}</span>
              </button>
            ))}
          </div>
        ) : <Empty icon={<Lightbulb size={20} />} title="Aucune réflexion" action={<button className="btn sm" onClick={() => setCreating(true)}>Écrire une réflexion</button>}>Prenez du recul : ce qui marche, ce qui coince, ce que vous en retenez.</Empty>}
      </Card>
      <Card title="Bilans de la semaine" actions={<Link to="/coach?tab=review" className="more">Faire mon bilan</Link>}>
        {reviews.length ? (
          <div className="col gap-4">
            {reviews.map((r) => (
              <details key={r.week} className="done-list review">
                <summary>Du {fmtShort(r.week)} au {fmtShort(shiftKey(r.week, 6))}</summary>
                <dl>
                  {Object.entries(r.answers).filter(([, v]) => v.trim()).map(([k, v]) => <div key={k}><dt className="tiny muted">{REVIEW_QUESTIONS.find((q) => q.id === k)?.q ?? k}</dt><dd className="small">{v}</dd></div>)}
                  {!Object.values(r.answers).some((v) => v.trim()) && <p className="small muted">Bilan enregistré sans réponse.</p>}
                </dl>
              </details>
            ))}
          </div>
        ) : <p className="small muted">Vos bilans de fin de semaine, faits avec le coach, se rangent ici.</p>}
      </Card>
      {(edit || creating) && <NoteEditor note={edit ?? undefined} kind="reflection" onClose={() => { setEdit(null); setCreating(false); }} />}
    </div>
  );
}

export function NoteEditor({ note, kind, onClose }: { note?: Note; kind: Note['kind']; onClose: () => void }) {
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Note>>(note ?? { title: '', body: '', tags: [], kind });
  const [tags, setTags] = useState((note?.tags ?? []).join(', '));
  const save = async () => {
    if (!f.title?.trim() && !f.body?.trim()) return;
    await saveNote({ ...f, kind: f.kind ?? kind, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) } as Note, note?.id);
    onClose();
  };
  return (
    <Modal wide title={note ? { note: 'Note', idea: 'Idée', reflection: 'Réflexion' }[note.kind] : { note: 'Nouvelle note', idea: 'Nouvelle idée', reflection: 'Nouvelle réflexion' }[kind]} onClose={onClose} footer={<>
      {note && <button className="btn danger left" onClick={async () => { if (await confirm('Supprimer cette note ?')) { await deleteNote(note); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={save} disabled={!f.title?.trim() && !f.body?.trim()}>Enregistrer</button>
    </>}>
      <input className="input title" placeholder="Titre" value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <textarea className="textarea" style={{ minHeight: 220 }} aria-label="Texte" placeholder="Écrivez librement…" value={f.body ?? ''} onChange={(e) => setF({ ...f, body: e.target.value })} />
      <div className="grid grid-2">
        <Field label="Type">
          <Select value={f.kind ?? kind} onChange={(k) => setF({ ...f, kind: k })} options={[{ id: 'note', label: 'Note' }, { id: 'idea', label: 'Idée' }, { id: 'reflection', label: 'Réflexion' }]} />
        </Field>
        <Field label="Étiquettes (séparées par des virgules)"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
      </div>
      {node}
    </Modal>
  );
}
