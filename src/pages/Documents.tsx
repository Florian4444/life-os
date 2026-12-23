import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowLeft, ArrowUp, Check, ClipboardPaste, FileText, Heading, Network, Search, Table2, Trash2, Type } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { deleteDoc, getCovers, getDoc, getDocs, saveDoc, setCover } from '../db/repo';
import { DocDiagram } from '../components/DocDiagram';
import { DocTable, Tool } from '../components/DocTable';
import { Page } from '../components/layout';
import { Empty, GrowText, Modal, SearchField, useConfirm, useDebouncedSave, useToast } from '../components/ui';
import { fmtShort } from '../lib/dates';
import { docContents, docIntro, docLegend, docText, emptyDoc, isBlank, newBlock, parsePasted, type Block, type Doc } from '../lib/docs';
import { uid } from '../lib/id';
import { keyOf } from '../lib/stats';
import { excerpt, matches } from '../lib/text';

export default function Documents() {
  const { id } = useParams();
  return id ? <Editor key={id} id={id} /> : <List />;
}

function List() {
  const nav = useNavigate();
  const docs = useLiveQuery(getDocs, []);
  const [q, setQ] = useState('');
  const create = () => nav(`/documents/${uid()}`);
  const list = (docs ?? []).filter((d) => !q.trim() || matches(q, d.title, docText(d)));
  return (
    <Page title="Documents" sub="Tableaux, schémas et textes" add={{ label: 'Nouveau document', run: create }}>
      {!!docs && docs.length > 3 && <div className="filters"><SearchField label="Rechercher dans les documents" value={q} onChange={setQ} /></div>}
      {docs && !list.length && (
        <div className="card">
          {q.trim() ? <Empty icon={<Search size={20} />} title="Aucun résultat">Essayez un autre mot.</Empty>
            : <Empty icon={<FileText size={20} />} title="Aucun document pour l'instant" action={<button className="btn sm" onClick={create}>Créer un document</button>}>Rangez ici ce que vous voulez garder : listes, inventaires, schémas. Vous pouvez aussi y coller une page Notion.</Empty>}
        </div>
      )}
      <div className="grid grid-3">
        {list.map((d) => {
          const text = docText(d);
          return (
            <article className="card note" key={d.id}>
              <Link className="note-open" to={`/documents/${d.id}`}>
                <span className="tiny muted">Modifié le {fmtShort(keyOf(d.updatedAt))}</span>
                <h3 className="clamp-2">{d.title.trim() || 'Sans titre'}</h3>
                {text && <span className="note-body">{q.trim() ? excerpt(text, q) : docIntro(d)}</span>}
                {docContents(d) && <span className="tiny muted note-tags">{docContents(d)}</span>}
              </Link>
            </article>
          );
        })}
      </div>
    </Page>
  );
}

const KINDS: { type: Block['type']; label: string; icon: typeof Type }[] = [
  { type: 'text', label: 'Texte', icon: Type }, { type: 'heading', label: 'Titre', icon: Heading },
  { type: 'table', label: 'Tableau', icon: Table2 }, { type: 'diagram', label: 'Schéma', icon: Network },
];
const kindOf = (b: Block) => KINDS.find((k) => k.type === b.type)!.label;

function Editor({ id }: { id: string }) {
  const nav = useNavigate();
  const back = useLocation().state?.from === 'projects' ? { to: '/projects', label: 'Projets IA' } : { to: '/documents', label: 'Tous les documents' };
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [saved, setSaved] = useState(true);
  const [pasting, setPasting] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const gone = useRef(false);
  const added = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const current = useRef<Doc | null>(null);
  current.current = doc;
  useEffect(() => {
    let on = true;
    getDoc(id).then((d) => { if (on) setDoc(d ?? emptyDoc(id)); });
    return () => { on = false; };
  }, [id]);
  const persist = useDebouncedSave(async (d: Doc) => {
    if (gone.current) return; // supprimé entre-temps
    await saveDoc(d);
    setSaved(true);
  }, 500, id);
  // Chaque changement part de la dernière version : deux modifications rapprochées ne s'effacent pas.
  const change = (fn: (d: Doc) => Doc) => {
    const cur = current.current;
    if (!cur) return;
    const next = fn(cur);
    if (next === cur) return;
    current.current = next;
    setDoc(next);
    setSaved(false);
    persist(next);
  };
  const setBlock = (k: string, fn: (b: never) => Block) => change((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === k ? fn(b as never) : b)) }));
  const append = (list: Block[], title = '') => {
    added.current = list[0]?.id ?? null;
    change((d) => ({ ...d, title: d.title.trim() ? d.title : title, blocks: [...d.blocks, ...list] }));
  };
  const move = (i: number, step: number) => change((d) => {
    const blocks = [...d.blocks];
    [blocks[i], blocks[i + step]] = [blocks[i + step], blocks[i]];
    return { ...d, blocks };
  });
  const drop = (b: Block, i: number) => {
    change((d) => ({ ...d, blocks: d.blocks.filter((x) => x.id !== b.id) }));
    toast(`${kindOf(b)} : supprimé`, { label: 'Annuler', run: () => change((d) => ({ ...d, blocks: [...d.blocks.slice(0, i), b, ...d.blocks.slice(i)] })) });
  };
  const remove = async () => {
    if (!doc || !(await confirm('Supprimer ce document et tout son contenu ?'))) return;
    gone.current = true;
    const last = current.current!;
    const cover = (await getCovers())[id];
    await deleteDoc(last);
    nav(back.to, { replace: true });
    toast('Document supprimé', { label: 'Annuler', run: async () => { await saveDoc(last); await setCover(id, cover); } });
  };
  // Un bloc ajouté est amené à l'écran, prêt à être rempli.
  useEffect(() => {
    if (!added.current) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-block="${added.current}"]`);
    added.current = null;
    el?.scrollIntoView({ block: 'nearest' });
    el?.querySelector<HTMLElement>('textarea')?.focus({ preventScroll: true });
  }, [doc?.blocks.length]);

  if (!doc) return <Page title="Documents" add={null}>{null}</Page>;
  const legend = docLegend(doc);
  return (
    <Page title="Documents" add={null}>
      <div className={`doc ${organizing ? 'organizing' : ''}`} ref={root}>
        <div className="row between doc-top">
          <Link to={back.to} className="more"><ArrowLeft size={14} aria-hidden />{back.label}</Link>
          <span className="grow" />
          {(doc.updatedAt > 0 || !saved || !isBlank(doc)) && <span className="tiny muted row gap-4" aria-live="polite">{saved ? <><Check size={13} aria-hidden />Enregistré</> : 'Enregistrement…'}</span>}
          {doc.blocks.length > 0 && <button type="button" className={`btn sm ${organizing ? 'on' : ''}`} aria-pressed={organizing} onClick={() => setOrganizing(!organizing)}>{organizing ? 'Terminer' : 'Organiser'}</button>}
        </div>
        <div className="doc-title"><GrowText value={doc.title} label="Titre du document" placeholder="Titre du document" autoFocus={!doc.updatedAt} onChange={(title) => change((d) => ({ ...d, title: title.replace(/\n/g, ' ') }))} /></div>
        {doc.blocks.map((b, i) => (
          <section key={b.id} data-block={b.id} className={`doc-block ${b.type}`} aria-label={`${kindOf(b)} ${i + 1}`}>
            {organizing && <div className="block-tools">
              <span className="small muted">{kindOf(b)}</span>
              <Tool icon={ArrowUp} label={`Monter : ${kindOf(b).toLowerCase()}`} disabled={!i} run={() => move(i, -1)} />
              <Tool icon={ArrowDown} label={`Descendre : ${kindOf(b).toLowerCase()}`} disabled={i === doc.blocks.length - 1} run={() => move(i, 1)} />
              <Tool icon={Trash2} label={`Supprimer : ${kindOf(b).toLowerCase()}`} run={() => drop(b, i)} />
            </div>}
            {b.type === 'heading' && <GrowText value={b.text} label="Titre de partie" placeholder="Titre" onChange={(text) => setBlock(b.id, () => ({ ...b, text: text.replace(/\n/g, ' ') }))} />}
            {b.type === 'text' && <GrowText value={b.text} label="Texte" placeholder="Écrivez ici…" onChange={(text) => setBlock(b.id, () => ({ ...b, text }))} />}
            {b.type === 'table' && <DocTable table={b} name={doc.title} onChange={(fn) => setBlock(b.id, fn as (x: never) => Block)} />}
            {b.type === 'diagram' && <DocDiagram diagram={b} legend={legend} onLegend={(k, text) => change((d) => ({ ...d, legend: { ...d.legend, [k]: text } }))} onChange={(fn) => setBlock(b.id, fn as (x: never) => Block)} />}
          </section>
        ))}
        <div className="doc-add">
          <span className="small muted">{doc.blocks.length ? 'Ajouter à la suite' : 'Commencer par'}</span>
          <div className="row wrap">
            {KINDS.map((k) => <button key={k.type} type="button" className="btn" onClick={() => append([newBlock(k.type)])}><k.icon size={16} aria-hidden />{k.label}</button>)}
            <button type="button" className="btn" onClick={() => setPasting(true)}><ClipboardPaste size={16} aria-hidden />Coller depuis Notion</button>
          </div>
        </div>
        {!!doc.updatedAt || !isBlank(doc) ? <button className="btn ghost sm danger self-start" onClick={remove}><Trash2 size={14} aria-hidden />Supprimer ce document</button> : null}
        {node}
        {pasting && <Paste onClose={() => setPasting(false)} onDone={(r) => { setPasting(false); append(r.blocks, r.title); toast(`Ajouté : ${docContents({ ...emptyDoc(''), blocks: r.blocks }) || 'texte'}`); }} />}
      </div>
    </Page>
  );
}

function Paste({ onClose, onDone }: { onClose: () => void; onDone: (r: ReturnType<typeof parsePasted>) => void }) {
  const [text, setText] = useState('');
  const r = text.trim() ? parsePasted(text) : null;
  const found = r && docContents({ ...emptyDoc(''), blocks: r.blocks });
  return (
    <Modal title="Coller depuis Notion" onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn primary" disabled={!r || (!r.blocks.length && !r.title)} onClick={() => r && onDone(r)}>Ajouter au document</button>
      </>}>
      <p className="small muted">Dans Notion, sélectionnez le contenu de la page, copiez-le, puis collez-le ici. Les tableaux et les schémas Mermaid sont reconnus et deviennent modifiables. Un tableau copié depuis un tableur fonctionne aussi.</p>
      <textarea className="textarea paste-area" value={text} onChange={(e) => setText(e.target.value)} aria-label="Contenu copié" placeholder="Collez ici…" />
      <p className="small muted" role="status">{r ? (found ? `Reconnu : ${found}.` : 'Aucun tableau ni schéma reconnu : le contenu sera ajouté comme texte.') : 'Rien n\'est envoyé : la lecture se fait sur votre appareil.'}</p>
    </Modal>
  );
}
