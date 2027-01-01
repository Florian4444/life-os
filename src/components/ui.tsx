import { Check, Minus, Plus, Search, Star, X } from 'lucide-react';
import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import type { AreaId, Priority } from '../db/schema';
import { AREAS, areaColor, areaLabel, PRIORITIES } from '../lib/areas';
import { Select, cycleFocus } from './controls';
import { EnergyIcon, FaceIcon, MOOD_LABELS, PriorityTag } from './icons';

/* ---------- Carte ---------- */

export function Card({ title, icon, actions, children, className = '', id }: {
  title?: ReactNode; icon?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; id?: string;
}) {
  return (
    <section className={`card ${className}`} id={id}>
      {(title || actions) && (
        <header className="card-head">
          {icon && <span className="icon" aria-hidden>{icon}</span>}
          {title && <h2>{title}</h2>}
          {actions && <div className="actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <span className="icon">{icon}</span>}
      <strong>{title}</strong>
      {children && <p className="small">{children}</p>}
      {action}
    </div>
  );
}

/** Chiffres clés d'une page : une seule surface, séparée par des filets. */
export function Stats({ items }: { items: { label: string; value: ReactNode; hint?: ReactNode }[] }) {
  return (
    <dl className="card stats">
      {items.map((x) => (
        <div className="stat" key={x.label}><dt className="label">{x.label}</dt><dd className="value">{x.value}</dd>{x.hint && <dd className="hint">{x.hint}</dd>}</div>
      ))}
    </dl>
  );
}

/** Note sur 5, en étoiles. */
export function Stars({ value }: { value: number }) {
  return <span className="stars" role="img" aria-label={`Note : ${value} sur 5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={13} fill={n <= value ? 'currentColor' : 'none'} className={n <= value ? 'on' : ''} />)}</span>;
}

/* ---------- Contrôles ---------- */

/** Case dessinée seule (décorative), pour les tuiles qui sont elles-mêmes des boutons. */
export function CheckBox({ on, round }: { on: boolean; round?: boolean }) {
  return (
    <span className={`box ${on ? 'on' : ''} ${round ? 'round' : ''}`} aria-hidden>
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.4l3 3 6-6.6" /></svg>
    </span>
  );
}

export function Check2({ on, onClick, label, round }: { on: boolean; onClick: () => void; label: string; round?: boolean }) {
  const [pop, setPop] = useState(false); // animation seulement après un geste, pas à l'affichage de la page
  return (
    <button type="button" className={`check ${pop ? 'pop' : ''}`} onClick={() => { setPop(!on); onClick(); }} aria-pressed={on} aria-label={label} title={label}>
      <CheckBox on={on} round={round} />
    </button>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label?: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={String(o.id)} className={o.id === value ? 'on' : ''} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Onglets : un seul arrêt de tabulation, puis les flèches. */
export function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // Sur mobile la rangée défile : l'onglet choisi reste visible.
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.on');
    if (el && ref.current) ref.current.scrollLeft = el.offsetLeft - (ref.current.clientWidth - el.offsetWidth) / 2;
  }, [value]);
  const move = (step: number) => {
    const i = (options.findIndex((o) => o.id === value) + step + options.length) % options.length;
    onChange(options[i].id);
    ref.current?.querySelectorAll('button')[i]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} ref={ref} onKeyDown={(e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
    }}>
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={o.id === value} tabIndex={o.id === value ? 0 : -1} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SearchField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="input search">
      <Search size={16} className="faint" aria-hidden />
      <input type="search" placeholder="Rechercher…" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
    </div>
  );
}

/** `cells` : nombre d'éléments comptés ; le thème Sapin découpe la barre en autant de cases. */
export function Progress({ value, thin, color, label, cells }: { value: number; thin?: boolean; color?: string; label?: string; cells?: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`progress ${thin ? 'thin' : ''}`} style={cells ? { '--cells': cells } as CSSProperties : undefined} role="progressbar" aria-label={label ?? 'Avancement'} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${v}%`, ...(color ? { background: color } : {}) }} />
    </div>
  );
}

/** Échelle de 1 à 5. Flèches pour choisir au clavier ; un second appui sur la valeur choisie l'efface. */
export function Rating({ value, onChange, kind = 'mood', labels = MOOD_LABELS, label, bare }: {
  value: number | null | undefined; onChange: (v: number | null) => void; kind?: 'mood' | 'energy'; labels?: string[]; label: string;
  bare?: boolean; // sans le libellé de la valeur, quand il est affiché ailleurs
}) {
  const ref = useRef<HTMLDivElement>(null);
  const Icon = kind === 'energy' ? EnergyIcon : FaceIcon;
  const move = (to: number) => {
    const n = Math.max(1, Math.min(5, to));
    onChange(n);
    ref.current?.querySelectorAll('button')[n - 1]?.focus();
  };
  return (
    <div className="rating-wrap">
      <div className="rating" role="radiogroup" aria-label={label} ref={ref} onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); move((value ?? 0) + 1); }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); move((value ?? 2) - 1); }
      }}>
        {labels.map((l, i) => (
          <button key={l} type="button" role="radio" aria-checked={value === i + 1} tabIndex={value === i + 1 || (!value && i === 0) ? 0 : -1}
            className={value === i + 1 ? 'on' : ''} title={l} aria-label={`${l} (${i + 1} sur 5)`} onClick={() => onChange(value === i + 1 ? null : i + 1)}>
            <Icon level={i + 1} />
          </button>
        ))}
      </div>
      {!bare && <span className={`small rating-value ${value ? '' : 'faint'}`}>{value ? labels[value - 1] : 'Non renseigné'}</span>}
    </div>
  );
}

export function Stepper({ value, onChange, step = 1, min = 0, max = 9999, format, start, label }: {
  value: number | null | undefined; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (v: number) => string;
  start?: number; // valeur proposée au premier clic quand rien n'est saisi
  label?: string;
}) {
  const v = value ?? (start !== undefined ? start - step : 0);
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label="Diminuer" onClick={() => onChange(Math.max(min, value == null && start !== undefined ? start : +(v - step).toFixed(2)))}><Minus size={14} /></button>
      <span className="v" aria-live="polite">{value == null ? '–' : format ? format(v) : v}</span>
      <button type="button" aria-label="Augmenter" onClick={() => onChange(Math.min(max, +(v + step).toFixed(2)))}><Plus size={14} /></button>
    </div>
  );
}

export function AreaChip({ area }: { area: AreaId }) {
  return <span className="chip"><span className="dot" style={{ background: areaColor(area) }} />{areaLabel(area)}</span>;
}

export function AreaSelect({ value, onChange }: { value: AreaId; onChange: (a: AreaId) => void }) {
  return <Select value={value} onChange={onChange} options={AREAS.map((a) => ({ id: a.id, label: a.label, icon: <span className="dot" style={{ background: areaColor(a.id) }} /> }))} />;
}

export function PrioritySelect({ value, onChange }: { value: Priority; onChange: (p: Priority) => void }) {
  return <Seg value={value} onChange={onChange} label="Priorité" options={[...PRIORITIES].reverse().map((p) => ({ id: p.id, label: <PriorityTag priority={p.id} /> }))} />;
}

/** `group` : pour un champ composé de plusieurs boutons, où cliquer l'intitulé ne doit rien déclencher. */
export function Field({ label, children, group }: { label: string; children: ReactNode; group?: boolean }) {
  return group
    ? <div className="field" role="group" aria-label={label}><span>{label}</span>{children}</div>
    : <label className="field"><span>{label}</span>{children}</label>;
}

/** Saisie libre enregistrée toute seule. Le jour (`scope`) voyage avec la valeur : rien n'est écrit sur le mauvais jour. */
export function AutoText({ value, scope, onSave, placeholder, label, multiline }: {
  value: string; scope: string; onSave: (scope: string, v: string) => void; placeholder?: string; label: string; multiline?: boolean;
}) {
  const [v, setV] = useState(value);
  const save = useDebouncedSave((x: { scope: string; v: string }) => onSave(x.scope, x.v), 500, scope);
  const props = { placeholder, 'aria-label': label, value: v, onChange: (e: { target: { value: string } }) => { setV(e.target.value); save({ scope, v: e.target.value }); } };
  return multiline ? <textarea className="textarea" {...props} /> : <input className="input" {...props} />;
}

/** Zone de texte sans cadre qui grandit avec son contenu (le double invisible en `::after` donne la hauteur). */
export function GrowText({ value, onChange, label, ...rest }: {
  value: string; onChange: (v: string) => void; label: string;
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'aria-label'>) {
  return (
    <div className="grow-text" data-value={value || rest.placeholder || ''}>
      <textarea rows={1} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </div>
  );
}

/* ---------- Modale ---------- */

export function Modal({ title, onClose, children, footer, wide }: {
  title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    (el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>('.modal-body input, .modal-body textarea, button:not(.modal-close)'))?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Fenêtres superposées (confirmation au-dessus d'un éditeur) : seule celle du dessus réagit.
      const all = document.querySelectorAll('.overlay');
      if (!el || !all[all.length - 1]?.contains(el)) return;
      if (e.key === 'Escape') close.current();
      if (e.key === 'Tab') cycleFocus(e, el);
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, []);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
        <div className="modal-head">
          <h2 id={id}>{title}</h2>
          <button className="btn ghost sm icon modal-close" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Fermer"><X size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function useConfirm() {
  const [state, setState] = useState<{ text: string; ok: string; resolve: (v: boolean) => void } | null>(null);
  const confirm = useCallback((text: string, ok = 'Supprimer') => new Promise<boolean>((resolve) => setState({ text, ok, resolve })), []);
  const node = state && (
    <Modal title="Confirmer" onClose={() => { state.resolve(false); setState(null); }}
      footer={<>
        <button className="btn ghost" onClick={() => { state.resolve(false); setState(null); }}>Annuler</button>
        <button className="btn danger solid" onClick={() => { state.resolve(true); setState(null); }}>{state.ok}</button>
      </>}>
      <p className="muted">{state.text}</p>
    </Modal>
  );
  return { confirm, node };
}

/* ---------- Notifications éphémères ---------- */

interface ToastAction { label: string; run: () => void }
const ToastCtx = createContext<(msg: string, action?: ToastAction) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; action?: ToastAction }[]>([]);
  const drop = useCallback((id: number) => setItems((x) => x.filter((t) => t.id !== id)), []);
  const push = useCallback((msg: string, action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-2), { id, msg, action }]);
    setTimeout(() => drop(id), action ? 5000 : 2800);
  }, [drop]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="toast">
            <Check size={16} /><span className="grow">{t.msg}</span>
            {t.action && <button className="btn ghost sm" onClick={() => { t.action!.run(); drop(t.id); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/**
 * Enregistrement différé (saisie libre) : écrit 500 ms après la dernière frappe, et tout de suite si l'on change
 * de jour (`scope`), de page ou d'onglet, pour ne jamais perdre les derniers mots.
 * La valeur doit contenir tout ce qu'il faut pour l'enregistrer (le jour concerné, par exemple).
 */
export function useDebouncedSave<T>(save: (v: T) => void, delay = 500, scope?: unknown) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ v: T } | null>(null);
  const latest = useRef(save);
  latest.current = save;
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (p) latest.current(p.v);
  }, []);
  useEffect(() => flush, [flush, scope]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', flush); };
  }, [flush]);
  return useCallback((v: T) => {
    pending.current = { v };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  }, [delay, flush]);
}
