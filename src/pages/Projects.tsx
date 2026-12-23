import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, FileText, ImagePlus, Images, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Page } from '../components/layout';
import { Empty, useToast } from '../components/ui';
import { getCovers, getDocs, setCover } from '../db/repo';
import { faceOf, gapOf, loops, readPhoto, spotOf } from '../lib/deck';
import { docContents, type Doc } from '../lib/docs';
import { uid } from '../lib/id';

// Projets IA : chaque document est une carte. On les fait défiler, on touche celle de face pour ouvrir son document.

const FROM = { from: 'projects' };
const nameOf = (d: Doc) => d.title.trim() || 'Sans titre';
/** Premier texte écrit dans le document, pour présenter la carte. */
const introOf = (d: Doc) => d.blocks.flatMap((b) => (b.type === 'text' && b.text.trim() ? [b.text.trim()] : []))[0]?.slice(0, 300);
/** Teinte des cartes sans photo : à tour de rôle, par date de création, pour ne pas changer quand on modifie un document. */
const tintsOf = (docs: Doc[]): Record<string, string> => Object.fromEntries([...docs].sort((a, b) => a.createdAt - b.createdAt).map((d, i) => [d.id, `t${i % 5}`]));
const photo = (src?: string): CSSProperties | undefined => (src ? { backgroundImage: `url("${src}")` } : undefined);
let last: string | null = null; // au retour d'un document, on retrouve sa carte

export default function Projects() {
  const nav = useNavigate();
  const data = useLiveQuery(async () => { const docs = await getDocs(); return { docs, covers: await getCovers(), tints: tintsOf(docs) }; }, []);
  const create = () => { last = uid(); nav(`/documents/${last}`, { state: FROM }); };
  return (
    <Page title="Projets IA" sub="Un document par projet" add={{ label: 'Nouveau projet', run: create }}>
      {data && !data.docs.length && (
        <div className="card">
          <Empty icon={<Images size={20} />} title="Aucun projet pour l'instant" action={<button className="btn sm" onClick={create}>Créer un projet</button>}>Chaque document devient ici une carte à faire défiler.</Empty>
        </div>
      )}
      {!!data?.docs.length && <Deck {...data} />}
      {!!data && data.docs.length > 3 && (
        <section className="card" aria-labelledby="all-projects">
          <h2 className="card-title" id="all-projects">Tous les projets</h2>
          <div className="deck-grid">
            {data.docs.map((d) => (
              <Link key={d.id} to={`/documents/${d.id}`} state={FROM} onClick={() => { last = d.id; }} className={`deck-tile ${data.covers[d.id] ? 'photo' : data.tints[d.id]}`} style={photo(data.covers[d.id])}>
                <span className="clamp-2">{nameOf(d)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </Page>
  );
}

function Deck({ docs, covers, tints }: { docs: Doc[]; covers: Record<string, string>; tints: Record<string, string> }) {
  const toast = useToast();
  const n = docs.length;
  const [face, setFace] = useState(() => Math.max(0, docs.findIndex((d) => d.id === last)));
  const stage = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const pos = useRef(face);
  const frame = useRef(0);
  const drag = useRef<{ x: number; from: number; moved: boolean; v: number; px: number; t: number } | null>(null);
  const swiped = useRef(false);
  const doc = docs[Math.min(face, n - 1)];

  const place = useCallback(() => {
    const el = stage.current;
    if (!el) return;
    const cards = [...el.children] as HTMLElement[];
    const w = cards[0]?.offsetWidth ?? 0;
    cards.forEach((c, i) => {
      const gap = gapOf(i, pos.current, n);
      const s = spotOf(gap, n);
      c.style.transform = `translate(-50%, -50%) translate3d(${s.x * w}px, 0, ${s.z * w}px) rotateY(${s.turn}deg)`;
      c.style.opacity = String(s.opacity);
      c.style.visibility = s.opacity ? 'visible' : 'hidden';
      c.style.zIndex = String(100 - Math.round(Math.abs(gap) * 10));
      c.style.setProperty('--dim', String(s.dim));
    });
  }, [n]);

  const go = useCallback((target: number) => {
    cancelAnimationFrame(frame.current);
    const to = loops(n) ? Math.round(target) : faceOf(target, n);
    const from = pos.current;
    const f = faceOf(to, n);
    last = docs[f].id;
    setFace(f);
    const end = () => { pos.current = f; place(); };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { end(); return; }
    let t0 = 0;
    const step = (t: number) => {
      t0 ||= t;
      const p = Math.min(1, (t - t0) / 420);
      pos.current = from + (to - from) * (1 - (1 - p) ** 3);
      if (p < 1) { place(); frame.current = requestAnimationFrame(step); } else end();
    };
    frame.current = requestAnimationFrame(step);
  }, [docs, n, place]);
  const move = (by: number) => go(Math.round(pos.current) === faceOf(pos.current, n) ? face + by : pos.current + by);

  // L'ordre change quand un document est modifié : la carte de face reste la même.
  const ids = docs.map((d) => d.id).join();
  useLayoutEffect(() => {
    cancelAnimationFrame(frame.current);
    const i = Math.max(0, docs.findIndex((d) => d.id === last));
    pos.current = i;
    setFace(i);
    place();
    return () => cancelAnimationFrame(frame.current);
  }, [ids, place]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ro = new ResizeObserver(place);
    ro.observe(stage.current!);
    return () => ro.disconnect();
  }, [place]);

  // Glissement horizontal du pavé tactile : une carte à la fois.
  const step = useRef(move);
  step.current = move;
  useEffect(() => {
    const el = stage.current!;
    let [sum, quiet] = [0, 0];
    const on = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (e.timeStamp < quiet) return;
      sum += e.deltaX;
      if (Math.abs(sum) < 24) return;
      step.current(Math.sign(sum));
      sum = 0;
      quiet = e.timeStamp + 380;
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);

  const width = () => (stage.current?.firstElementChild as HTMLElement).offsetWidth * 0.74;
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || drag.current) return;
    cancelAnimationFrame(frame.current);
    swiped.current = false;
    drag.current = { x: e.clientX, from: pos.current, moved: false, v: 0, px: e.clientX, t: e.timeStamp };
  };
  const slide = (e: PointerEvent) => {
    const s = drag.current;
    if (!s) return;
    if (!s.moved) {
      if (Math.abs(e.clientX - s.x) < 6) return;
      s.moved = swiped.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const dt = e.timeStamp - s.t;
    if (dt > 0) { s.v = (e.clientX - s.px) / dt; s.px = e.clientX; s.t = e.timeStamp; }
    let p = s.from - (e.clientX - s.x) / width();
    if (!loops(n)) p = p < 0 ? p / 3 : p > n - 1 ? n - 1 + (p - n + 1) / 3 : p; // butée souple
    pos.current = p;
    place();
  };
  const up = (e: PointerEvent) => {
    const s = drag.current;
    if (!s) return;
    drag.current = null;
    const v = s.moved && e.type === 'pointerup' && e.timeStamp - s.t < 80 ? s.v : 0;
    if (s.moved || pos.current !== face) go(Math.round(pos.current - Math.max(-1.4, Math.min(1.4, (v * 180) / width()))));
  };
  const pick = (e: MouseEvent, i: number) => {
    if (swiped.current) { e.preventDefault(); swiped.current = false; return; }
    if (i === face) { last = docs[i].id; return; }
    e.preventDefault();
    go(pos.current + gapOf(i, pos.current, n));
  };
  const keys = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = faceOf(face + by, n);
    move(by);
    if (stage.current?.contains(document.activeElement)) (stage.current.children[next] as HTMLElement).focus({ preventScroll: true });
  };

  const choose = async (f?: File) => {
    if (!f) return;
    const before = covers[doc.id];
    try {
      await setCover(doc.id, await readPhoto(f));
      toast(before ? 'Photo changée' : 'Photo ajoutée', { label: 'Annuler', run: () => setCover(doc.id, before) });
    } catch {
      toast('Cette image ne peut pas être lue. Essayez une photo JPEG ou PNG.');
    }
  };
  const clear = async () => {
    const before = covers[doc.id];
    await setCover(doc.id, undefined);
    toast('Photo retirée', { label: 'Annuler', run: () => setCover(doc.id, before) });
  };

  return (
    <section className="card deck" aria-roledescription="carrousel" aria-label="Projets" onKeyDown={keys}>
      <div className="deck-stage" ref={stage} onPointerDown={down} onPointerMove={slide} onPointerUp={up} onPointerCancel={up}>
        {docs.map((d, i) => {
          const src = covers[d.id];
          const on = i === face;
          return (
            <Link key={d.id} to={`/documents/${d.id}`} state={FROM} draggable={false} className={`deck-card ${src ? 'photo' : tints[d.id]}`} style={photo(src)}
              tabIndex={on ? 0 : -1} aria-hidden={!on || undefined} aria-label={`Ouvrir : ${nameOf(d)}`} onClick={(e) => pick(e, i)}>
              <span className="deck-text">
                {docContents(d) && <span className="tiny">{docContents(d)}</span>}
                <strong>{nameOf(d)}</strong>
                {!src && introOf(d) && <span className="deck-intro">{introOf(d)}</span>}
              </span>
            </Link>
          );
        })}
      </div>
      {n > 1 && (
        <div className="deck-nav">
          <button type="button" className="btn icon" onClick={() => move(-1)} disabled={!loops(n) && !face} aria-label="Projet précédent" title="Projet précédent"><ChevronLeft size={18} /></button>
          {n <= 12 && <span className="deck-dots" aria-hidden>{docs.map((d, i) => <i key={d.id} className={i === face ? 'on' : ''} />)}</span>}
          <span className={n <= 12 ? 'sr-only' : 'small muted tabular'} aria-live="polite">{`${face + 1} sur ${n}`}<span className="sr-only">{` : ${nameOf(doc)}`}</span></span>
          <button type="button" className="btn icon" onClick={() => move(1)} disabled={!loops(n) && face === n - 1} aria-label="Projet suivant" title="Projet suivant"><ChevronRight size={18} /></button>
        </div>
      )}
      <div className="deck-actions">
        <Link className="btn" to={`/documents/${doc.id}`} state={FROM} onClick={() => { last = doc.id; }}><FileText size={16} aria-hidden />Ouvrir le document</Link>
        <button type="button" className="btn ghost" onClick={() => file.current?.click()}><ImagePlus size={16} aria-hidden />{covers[doc.id] ? 'Changer la photo' : 'Ajouter une photo'}</button>
        {covers[doc.id] && <button type="button" className="btn ghost icon" onClick={clear} aria-label="Retirer la photo" title="Retirer la photo"><Trash2 size={16} /></button>}
        <input ref={file} type="file" accept="image/*" hidden aria-label="Photo du projet" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; choose(f); }} />
      </div>
    </section>
  );
}
