import { ArrowDown, ArrowDownUp, ArrowLeft, ArrowRight, ArrowUp, Download, Trash2 } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ClipboardEvent, type KeyboardEvent } from 'react';
import { download, toCSV } from '../db/backup';
import { useIsMobile } from '../lib/hooks';
import {
  fitCols, insertCol, insertRow, moveCol, moveRow, parseCells, pasteCells, removeCol, removeRow, setCell, sortRows, type TableBlock,
} from '../lib/docs';
import { measure } from '../lib/measure';
import { GrowText, useToast } from './ui';

type Change = (fn: (t: TableBlock) => TableBlock) => void;
interface At { row: number; col: number } // ligne -1 : les intitulés

/** Tableau modifiable : on écrit dans les cases ; les actions portent sur la ligne et la colonne de la dernière case touchée. */
export function DocTable({ table: t, onChange, name }: { table: TableBlock; onChange: Change; name: string }) {
  const toast = useToast();
  const mobile = useIsMobile();
  const root = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<At | null>(null);
  const goTo = useRef<At | null>(null); // case à atteindre une fois le tableau redessiné
  useEffect(() => {
    if (!goTo.current) return;
    const { row, col } = goTo.current;
    goTo.current = null;
    root.current?.querySelector<HTMLElement>(`[data-cell="${row}:${col}"] textarea`)?.focus();
  }, [t]);
  // Sur téléphone, jusqu'à trois colonnes tiennent dans la largeur ; au-delà, le tableau défile dans son cadre.
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = frame.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const fit = useMemo(() => (mobile && width && t.cols.length <= 3 ? fitCols(t, width, 20, (s, size) => measure(s, size, 600)) : null), [t, width, mobile]);
  const focusCell = (row: number, col: number) => root.current?.querySelector<HTMLElement>(`[data-cell="${row}:${col}"] textarea`)?.focus();

  // Fonctions stables : seule la ligne modifiée est redessinée, même dans un grand tableau.
  const live = useRef({ onChange, t, mobile });
  live.current = { onChange, t, mobile };
  const h = useRef<Handlers>({
    write: (row, col, v) => live.current.onChange((x) => setCell(x, row, col, v)),
    focus: (row, col) => setAt((a) => (a?.row === row && a.col === col ? a : { row, col })),
    key: (e, row, col) => {
      // À l'ordinateur, Entrée passe à la case du dessous et Maj+Entrée va à la ligne ; au doigt, Entrée va à la ligne.
      if (e.key !== 'Enter' || e.shiftKey || live.current.mobile || e.nativeEvent.isComposing) return;
      e.preventDefault();
      if (row + 1 < live.current.t.rows.length) focusCell(row + 1, col);
      else { goTo.current = { row: row + 1, col }; live.current.onChange((x) => insertRow(x, x.rows.length)); }
    },
    paste: (e, row, col) => {
      const text = e.clipboardData.getData('text/plain');
      if (!text.includes('\t') && !(/<table/i.test(e.clipboardData.getData('text/html')) && text.trim().includes('\n'))) return;
      e.preventDefault();
      live.current.onChange((x) => pasteCells(x, row, col, parseCells(text)));
    },
  }).current;

  const row = at && at.row >= 0 && at.row < t.rows.length ? at.row : null;
  const col = at && at.col < t.cols.length ? at.col : null;
  const colName = col === null ? '' : t.cols[col].trim() || `Colonne ${col + 1}`;
  const dropRow = (i: number) => {
    const old = t.rows[i];
    onChange((x) => removeRow(x, i));
    setAt(null);
    toast('Ligne supprimée', { label: 'Annuler', run: () => onChange((x) => insertRow(x, Math.min(i, x.rows.length), old)) });
  };
  const dropCol = (i: number) => {
    const [head, values] = [t.cols[i], t.rows.map((r) => r[i])];
    onChange((x) => removeCol(x, i));
    setAt(null);
    toast('Colonne supprimée', { label: 'Annuler', run: () => onChange((x) => insertCol(x, Math.min(i, x.cols.length), head, values)) });
  };
  const sort = (i: number) => {
    const before = t.rows;
    const sorted = sortRows(t, i).rows;
    onChange((x) => ({ ...x, rows: sorted }));
    toast(`Trié par « ${colName} »`, { label: 'Annuler', run: () => onChange((x) => (x.rows === sorted ? { ...x, rows: before } : x)) });
  };
  const csv = () => {
    const keys = t.cols.map((_, i) => String(i));
    const rows = [t.cols, ...t.rows].map((r) => Object.fromEntries(r.map((v, i) => [String(i), v])));
    download(`${name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'tableau'}.csv`, `\ufeff${toCSV(rows, keys).split('\n').slice(1).join('\n')}`, 'text/csv;charset=utf-8');
  };

  return (
    <div className="doc-table" ref={root}>
      <div className="doc-table-scroll" ref={frame}>
        <table className={fit ? 'fit' : ''} style={fit ? ({ '--cell': `${fit.size}px` } as CSSProperties) : undefined}>
          {fit && <colgroup>{fit.cols.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>}
          <thead><Row cells={t.cols} row={-1} active={at?.row === -1 ? at.col : null} col={col} heads={t.cols} h={h} /></thead>
          <tbody>{t.rows.map((r, i) => <Row key={i} cells={r} row={i} active={at?.row === i ? at.col : null} col={col} heads={t.cols} h={h} />)}</tbody>
        </table>
      </div>
      <div className="doc-tools">
        <button type="button" className="btn sm" onClick={() => { const i = row === null ? t.rows.length : row + 1; goTo.current = { row: i, col: col ?? 0 }; onChange((x) => insertRow(x, i)); }}>{row === null || row === t.rows.length - 1 ? 'Ajouter une ligne' : 'Insérer une ligne dessous'}</button>
        <button type="button" className="btn sm" onClick={() => { const i = col === null ? t.cols.length : col + 1; goTo.current = { row: -1, col: i }; onChange((x) => insertCol(x, i)); }}>{col === null || col === t.cols.length - 1 ? 'Ajouter une colonne' : 'Insérer une colonne à droite'}</button>
        <button type="button" className="btn ghost sm" onClick={csv}><Download size={14} aria-hidden />Fichier CSV</button>
      </div>
      {(row !== null || col !== null) && (
        <div className="doc-tools at">
          {row !== null && (
            <div className="tool-group" role="group" aria-label={`Ligne ${row + 1}`}>
              <span className="small muted">Ligne {row + 1}</span>
              <Tool icon={ArrowUp} label="Monter la ligne" disabled={!row} run={() => { onChange((x) => moveRow(x, row, -1)); setAt({ row: row - 1, col: at!.col }); }} />
              <Tool icon={ArrowDown} label="Descendre la ligne" disabled={row === t.rows.length - 1} run={() => { onChange((x) => moveRow(x, row, 1)); setAt({ row: row + 1, col: at!.col }); }} />
              <Tool icon={Trash2} label="Supprimer la ligne" run={() => dropRow(row)} />
            </div>
          )}
          {col !== null && (
            <div className="tool-group" role="group" aria-label={`Colonne ${colName}`}>
              <span className="small muted ellipsis">{colName}</span>
              <Tool icon={ArrowDownUp} label="Trier selon cette colonne" disabled={t.rows.length < 2} run={() => sort(col)} />
              <Tool icon={ArrowLeft} label="Déplacer la colonne à gauche" disabled={!col} run={() => { onChange((x) => moveCol(x, col, -1)); setAt({ row: at!.row, col: col - 1 }); }} />
              <Tool icon={ArrowRight} label="Déplacer la colonne à droite" disabled={col === t.cols.length - 1} run={() => { onChange((x) => moveCol(x, col, 1)); setAt({ row: at!.row, col: col + 1 }); }} />
              <Tool icon={Trash2} label="Supprimer la colonne" disabled={t.cols.length < 2} run={() => dropCol(col)} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function Tool({ icon: Icon, label, run, disabled }: { icon: typeof ArrowUp; label: string; run: () => void; disabled?: boolean }) {
  return <button type="button" className="btn ghost sm icon" onClick={run} disabled={disabled} aria-label={label} title={label}><Icon size={15} /></button>;
}

interface Handlers {
  write: (row: number, col: number, v: string) => void;
  focus: (row: number, col: number) => void;
  key: (e: KeyboardEvent<HTMLTextAreaElement>, row: number, col: number) => void;
  paste: (e: ClipboardEvent<HTMLTextAreaElement>, row: number, col: number) => void;
}

const Row = memo(function Row({ cells, row, active, col, heads, h }: { cells: string[]; row: number; active: number | null; col: number | null; heads: string[]; h: Handlers }) {
  const Cell = row < 0 ? 'th' : 'td';
  return (
    <tr>
      {cells.map((v, i) => (
        <Cell key={i} data-cell={`${row}:${i}`} className={active === i ? 'on' : col === i ? 'in-col' : ''} scope={row < 0 ? 'col' : undefined}>
          <GrowText value={v} label={row < 0 ? `Intitulé de la colonne ${i + 1}` : `${heads[i].trim() || `Colonne ${i + 1}`}, ligne ${row + 1}`} placeholder={row < 0 ? 'Intitulé' : ''}
            onChange={(x) => h.write(row, i, x)} onFocus={() => h.focus(row, i)} onKeyDown={(e) => h.key(e, row, i)} onPaste={(e) => h.paste(e, row, i)} />
        </Cell>
      ))}
    </tr>
  );
});
