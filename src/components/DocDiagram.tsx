import { Link2, Maximize2, Minimize2, Trash2 } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { LINE, layoutDiagram } from '../lib/diagram';
import { NODE_COLORS, addNode, linkNodes, removeNode, type DiagramBlock, type DiagramNode } from '../lib/docs';
import { uid } from '../lib/id';
import { Select, Switch } from './controls';
import { Tool } from './DocTable';
import { Field, GrowText, Seg, useToast } from './ui';

type Change = (fn: (d: DiagramBlock) => DiagramBlock) => void;

let ctx: CanvasRenderingContext2D | null | undefined;
function measure(text: string, size: number): number {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * size * 0.6;
  ctx.font = `${size === 13 ? 550 : 500} ${size}px 'Inter Variable', system-ui, sans-serif`;
  return ctx.measureText(text).width;
}

const MIN_SCALE = 0.62; // en dessous, le texte ne se lit plus : le schéma défile alors sur le côté

/** Schéma à cases reliées. Les cases se placent seules ; on en choisit une pour la modifier ou la relier. */
export function DocDiagram({ diagram: d, onChange }: { diagram: DiagramBlock; onChange: Change }) {
  const toast = useToast();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [zoom, setZoom] = useState<'auto' | 'whole' | 'full'>('auto');
  const [width, setWidth] = useState(0);
  const [fonts, setFonts] = useState(0); // les largeurs sont remesurées une fois la police chargée
  const fresh = useRef(false);
  useEffect(() => { let on = true; document.fonts?.ready.then(() => on && setFonts(1)); return () => { on = false; }; }, []);
  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const l = useMemo(() => layoutDiagram(d, measure), [d, fonts]); // eslint-disable-line react-hooks/exhaustive-deps
  const fit = width && l.w > width ? width / l.w : 1;
  const scale = zoom === 'full' ? 1 : zoom === 'whole' ? fit : Math.max(MIN_SCALE, fit);
  const node = d.nodes.find((n) => n.id === sel);
  const nameOf = (n?: DiagramNode) => n?.label.trim().replace(/\n/g, ' ') || 'Sans nom';
  const byId = new Map(d.nodes.map((n) => [n.id, n]));

  // Une nouvelle case : son nom est prêt à être écrit.
  useEffect(() => {
    if (!fresh.current) return;
    fresh.current = false;
    const t = panel.current?.querySelector('textarea');
    t?.focus();
    t?.select();
  }, [sel]);

  const create = (from?: DiagramNode) => {
    const n: DiagramNode = { id: uid(), label: 'Nouvelle case', color: from?.color ?? 'blue' };
    fresh.current = true;
    onChange((x) => addNode(x, n, from?.id));
    setLinking(false);
    setSel(n.id);
  };
  const choose = (n: string) => {
    if (linking && sel && n !== sel) {
      onChange((x) => linkNodes(x, sel, n));
      setLinking(false);
      return;
    }
    setLinking(false);
    setSel(n === sel ? null : n);
  };
  const edit = (p: Partial<DiagramNode>) => onChange((x) => ({ ...x, nodes: x.nodes.map((n) => (n.id === sel ? { ...n, ...p } : n)) }));
  const editLink = (k: string, p: Partial<DiagramBlock['links'][number]>) => onChange((x) => ({ ...x, links: x.links.map((y) => (y.id === k ? { ...y, ...p } : y)) }));
  const drop = () => {
    if (!node) return;
    const i = d.nodes.indexOf(node);
    const links = d.links.filter((y) => y.from === node.id || y.to === node.id);
    onChange((x) => removeNode(x, node.id));
    setSel(null);
    toast('Case supprimée', {
      label: 'Annuler',
      run: () => onChange((x) => {
        const has = new Set([...x.nodes.map((n) => n.id), node.id]);
        return { ...x, nodes: [...x.nodes.slice(0, i), node, ...x.nodes.slice(i)], links: [...x.links, ...links.filter((y) => has.has(y.from) && has.has(y.to))] };
      }),
    });
  };
  const linked = node ? d.links.filter((y) => y.from === node.id || y.to === node.id) : [];

  return (
    <div className="doc-diagram">
      <div className={`diagram-box ${linking ? 'linking' : ''}`} ref={box}>
        {d.nodes.length ? (
          <svg width={l.w * scale} height={l.h * scale} viewBox={`0 0 ${l.w} ${l.h}`} role="group" aria-label={`Schéma de ${d.nodes.length} cases`}
            onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Escape') { if (linking) setLinking(false); else setSel(null); } }}>
            <defs>
              {['', 'on'].map((k) => <marker key={k} id={`${id}a${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto"><path className={`arrow ${k}`} d="M0,0.8 L9.5,5 L0,9.2 Z" /></marker>)}
            </defs>
            {l.links.map((r) => {
              const k = d.links.find((y) => y.id === r.id)!;
              const on = sel && (k.from === sel || k.to === sel) ? 'on' : '';
              return <path key={r.id} d={r.path} className={`link-path ${k.dashed ? 'dashed' : ''} ${on}`} markerEnd={`url(#${id}a${on})`} />;
            })}
            {l.links.map((r) => r.label && (
              <g key={r.id} className="link-label">
                <rect x={r.label.x - r.label.w / 2} y={r.label.y - r.label.h / 2} width={r.label.w} height={r.label.h} rx={6} />
                <text x={r.label.x} y={r.label.y + 4} textAnchor="middle">{r.label.text}</text>
              </g>
            ))}
            {l.nodes.map((p) => {
              const n = byId.get(p.id)!;
              return (
                <g key={p.id} className={`node c-${n.color} ${n.dashed ? 'dashed' : ''} ${sel === p.id ? 'on' : ''}`} role="button" tabIndex={0} aria-pressed={sel === p.id}
                  aria-label={linking && sel !== p.id ? `Relier à : ${nameOf(n)}` : nameOf(n)} onClick={() => choose(p.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(p.id); } }}>
                  <rect className="halo" x={p.x - p.w / 2 - 4} y={p.y - p.h / 2 - 4} width={p.w + 8} height={p.h + 8} rx={13} />
                  <rect className="body" x={p.x - p.w / 2} y={p.y - p.h / 2} width={p.w} height={p.h} rx={10} />
                  <text textAnchor="middle">{p.lines.map((s, i) => <tspan key={i} x={p.x} y={p.y + 4.5 + (i - (p.lines.length - 1) / 2) * LINE}>{s}</tspan>)}</text>
                </g>
              );
            })}
          </svg>
        ) : <p className="small muted">Ce schéma est vide. Ajoutez une première case.</p>}
      </div>
      {linking && node ? (
        <div className="doc-tools"><span className="small grow" role="status">Choisissez la case à relier à « {nameOf(node)} ».</span><button type="button" className="btn ghost sm" onClick={() => setLinking(false)}>Annuler</button></div>
      ) : (
        <div className="doc-tools">
          <button type="button" className="btn sm" onClick={() => create()}>Ajouter une case</button>
          {d.nodes.length > 1 && <Seg label="Sens du schéma" value={d.dir} onChange={(dir) => onChange((x) => ({ ...x, dir }))} options={[{ id: 'TB', label: 'Vertical' }, { id: 'LR', label: 'Horizontal' }]} />}
          {fit < 1 && zoom !== 'full' && <button type="button" className="btn ghost sm" onClick={() => setZoom('full')}><Maximize2 size={14} aria-hidden />Agrandir</button>}
          {fit < 1 && (zoom === 'full' || (zoom === 'auto' && fit < MIN_SCALE)) && <button type="button" className="btn ghost sm" onClick={() => setZoom('whole')}><Minimize2 size={14} aria-hidden />Voir en entier</button>}
          {!node && d.nodes.length > 0 && <span className="small muted">Choisissez une case pour la modifier ou la relier.</span>}
        </div>
      )}
      {node && !linking && (
        <div className="node-panel" ref={panel}>
          <Field label="Texte de la case"><div className="input grow-field"><GrowText key={node.id} value={node.label} label="Texte de la case" onChange={(label) => edit({ label })} /></div></Field>
          <Field label="Couleur" group>
            <div className="swatches" role="radiogroup" aria-label="Couleur">
              {NODE_COLORS.map((c) => <button key={c.id} type="button" role="radio" aria-checked={node.color === c.id} aria-label={c.label} title={c.label} className={`swatch c-${c.id} ${node.color === c.id ? 'on' : ''}`} onClick={() => edit({ color: c.id })}><i /></button>)}
            </div>
          </Field>
          <Switch on={!!node.dashed} onChange={(dashed) => edit({ dashed })} hint="Pour ce qui est prévu ou facultatif">Contour en pointillé</Switch>
          {linked.length > 0 && (
            <div className="col gap-8">
              <span className="small muted">Liens</span>
              {linked.map((k) => {
                const out = k.from === node.id;
                const other = out ? k.to : k.from;
                return (
                  <div className="link-row" key={k.id} role="group" aria-label={`Lien ${out ? 'vers' : 'depuis'} ${nameOf(byId.get(other))}`}>
                    <span className="small muted">{out ? 'Vers' : 'Depuis'}</span>
                    <Select label={out ? 'Case d\'arrivée' : 'Case de départ'} value={other} onChange={(v) => editLink(k.id, out ? { to: v } : { from: v })}
                      options={d.nodes.filter((n) => n.id !== node.id).map((n) => ({ id: n.id, label: nameOf(n) }))} />
                    <input className="input" value={k.label ?? ''} placeholder="Texte du lien (facultatif)" aria-label="Texte du lien" onChange={(e) => editLink(k.id, { label: e.target.value })} />
                    <button type="button" className={`btn sm ${k.dashed ? 'on' : ''}`} aria-pressed={!!k.dashed} onClick={() => editLink(k.id, { dashed: !k.dashed })}>Pointillé</button>
                    <Tool icon={Trash2} label="Supprimer ce lien" run={() => onChange((x) => ({ ...x, links: x.links.filter((y) => y.id !== k.id) }))} />
                  </div>
                );
              })}
            </div>
          )}
          <div className="row wrap">
            <button type="button" className="btn sm" onClick={() => create(node)}>Ajouter une case reliée</button>
            {d.nodes.length > 1 && <button type="button" className="btn sm" onClick={() => setLinking(true)}><Link2 size={14} aria-hidden />Relier à une autre case</button>}
            <button type="button" className="btn ghost sm danger" onClick={drop}><Trash2 size={14} aria-hidden />Supprimer la case</button>
          </div>
        </div>
      )}
    </div>
  );
}
