import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Minus, Plus, X } from 'lucide-react';
import {
  useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { cap, fmt, fmtDay, fmtLong, fromKey, dayKey, isoDay, parseTime, range, shiftKey, toHHMM, toMinutes, todayKey } from '../lib/dates';

// Contrôles dessinés pour l'application, utilisables à la souris, au doigt et au clavier.

/** Garde la tabulation à l'intérieur d'un panneau ou d'une fenêtre. */
export function cycleFocus(e: globalThis.KeyboardEvent, root: HTMLElement | null) {
  const items = [...(root?.querySelectorAll<HTMLElement>('button, input, textarea, a[href], summary, [tabindex="0"]') ?? [])]
    .filter((x) => x.tabIndex >= 0 && !(x as HTMLButtonElement).disabled && x.offsetParent !== null);
  if (!items.length) return;
  const k = items.indexOf(document.activeElement as HTMLElement);
  if (k === -1 || (e.shiftKey ? k === 0 : k === items.length - 1)) { e.preventDefault(); items[e.shiftKey ? items.length - 1 : 0].focus(); }
}

/* ---------- Panneau flottant ---------- */

/** Panneau ancré sous (ou au-dessus de) son déclencheur, toujours dans l'écran. Échap ou un clic à côté le ferme. */
function Popover({ anchor, onClose, children, className = '', matchWidth }: {
  anchor: RefObject<HTMLElement | null>; onClose: () => void; children: ReactNode; className?: string; matchWidth?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [pos, setPos] = useState<CSSProperties>({ opacity: 0, top: 0, left: 0 }) /* opacity et non visibility : un élément masqué ne peut pas recevoir le focus */;
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const el = ref.current;
      if (!a || !el) return;
      const vw = document.documentElement.clientWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const below = vh - a.bottom - 14;
      const up = below < h && a.top > below;
      setPos({
        left: Math.max(8, Math.min(a.left, vw - w - 8)),
        top: up ? Math.max(8, a.top - h - 6) : Math.min(a.bottom + 6, Math.max(8, vh - h - 8)),
        minWidth: matchWidth ? a.width : undefined,
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [anchor, matchWidth]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.current?.contains(t)) close.current();
    };
    // Échap ferme la bulle seule, où que soit le focus : la fenêtre du dessous ne doit pas réagir.
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); } };
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', esc, true); };
  }, [anchor]);
  return createPortal(
    <div ref={ref} className={`popover ${className}`} style={pos}
      onKeyDown={(e) => {
        if (e.key === 'Tab') cycleFocus(e.nativeEvent, ref.current);
        e.stopPropagation();
      }}>
      {children}
    </div>,
    document.body,
  );
}

/* ---------- Liste de choix ---------- */

export interface Option<T extends string | number> { id: T; label: string; icon?: ReactNode }

export function Select<T extends string | number>({ value, options, onChange, disabled, label }: {
  value: T; options: Option<T>[]; onChange: (v: T) => void; disabled?: boolean; label?: string;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const typed = useRef({ text: '', at: 0 });
  const current = options.find((o) => o.id === value);
  const show = () => { setI(Math.max(0, options.findIndex((o) => o.id === value))); setOpen(true); };
  const pick = (k: number) => { if (options[k]) onChange(options[k].id); setOpen(false); btn.current?.focus(); };
  useEffect(() => { if (open) list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [open, i]);
  const onKey = (e: KeyboardEvent) => {
    if (disabled) return;
    const last = options.length - 1;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); show(); }
      return;
    }
    e.stopPropagation();
    if (e.key === 'Tab') { setOpen(false); return; }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(i); return; }
    const to = { ArrowDown: Math.min(last, i + 1), ArrowUp: Math.max(0, i - 1), Home: 0, End: last }[e.key];
    if (to !== undefined) { e.preventDefault(); setI(to); return; }
    if (e.key.length === 1) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
      const k = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (k >= 0) setI(k);
    }
  };
  return (
    <>
      <button ref={btn} type="button" className="input picker" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${i}` : undefined} aria-label={label} disabled={disabled} onKeyDown={onKey} onClick={() => (open ? setOpen(false) : show())}>
        {current?.icon}<span className="grow ellipsis">{current?.label ?? '–'}</span><ChevronDown size={16} className="faint" aria-hidden />
      </button>
      {open && (
        <Popover anchor={btn} onClose={() => setOpen(false)} matchWidth>
          <div role="listbox" id={id} ref={list} className="options" aria-label={label}>
            {options.map((o, k) => (
              <div key={String(o.id)} id={`${id}-${k}`} role="option" aria-selected={o.id === value} className={`option ${k === i ? 'on' : ''}`}
                onPointerMove={() => setI(k)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(k)}>
                {o.icon}<span className="grow ellipsis">{o.label}</span>{o.id === value && <Check size={15} aria-hidden />}
              </div>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

/* ---------- Date ---------- */

export function DatePicker({ value, onChange, clearable, label, compact, max }: {
  value: string | null; onChange: (v: string | null) => void; clearable?: boolean; label?: string; compact?: boolean; max?: string;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => { setOpen(false); btn.current?.focus(); }, []);
  const text = value ? (compact ? fmtDay(value) : cap(fmt(value, 'EEE d MMM yyyy'))) : 'Sans date';
  return (
    <>
      <button ref={btn} type="button" className="input picker" aria-haspopup="dialog" aria-expanded={open}
        aria-label={`${label ?? 'Date'} : ${value ? fmtLong(value) : 'sans date'}`} onClick={() => setOpen((v) => !v)}>
        <CalendarDays size={16} className="faint" aria-hidden /><span className={`grow ellipsis ${value ? '' : 'faint'}`}>{text}</span>
      </button>
      {open && (
        <Popover anchor={btn} onClose={close}>
          <MonthGrid value={value} max={max} onPick={(d) => { onChange(d); close(); }} onClear={clearable ? () => { onChange(null); close(); } : undefined} />
        </Popover>
      )}
    </>
  );
}

/** Passer d'un jour à l'autre : même barre sur Point du jour, Santé et Journal. */
export function DayNav({ date, today, onChange, max }: { date: string; today: string; onChange: (d: string) => void; max?: string }) {
  return (
    <div className="date-nav">
      <button type="button" className="btn icon" onClick={() => onChange(shiftKey(date, -1))} aria-label="Jour précédent"><ChevronLeft size={18} /></button>
      <DatePicker compact label="Jour affiché" value={date} max={max} onChange={(d) => d && onChange(d)} />
      <button type="button" className="btn icon" onClick={() => onChange(shiftKey(date, 1))} disabled={!!max && date >= max} aria-label="Jour suivant"><ChevronRight size={18} /></button>
      {date !== today && <button type="button" className="btn" onClick={() => onChange(today)}>Aujourd'hui</button>}
    </div>
  );
}

const DOW = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

function shiftMonth(k: string, n: number): string {
  const d = fromKey(k);
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return dayKey(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)));
}

function MonthGrid({ value, max, onPick, onClear }: { value: string | null; max?: string; onPick: (d: string) => void; onClear?: () => void }) {
  const today = todayKey();
  const [cur, setCur] = useState(value ?? today);
  const grid = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(true);
  const first = `${cur.slice(0, 7)}-01`;
  const start = shiftKey(first, 1 - isoDay(first));
  const days = range(start, shiftKey(start, 41));
  const go = (d: string, focus = true) => { moveFocus.current = focus; setCur(max && d > max ? max : d); };
  useEffect(() => { if (moveFocus.current) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(); }, [cur]);
  const onKey = (e: KeyboardEvent) => {
    const to = {
      ArrowLeft: () => shiftKey(cur, -1), ArrowRight: () => shiftKey(cur, 1), ArrowUp: () => shiftKey(cur, -7), ArrowDown: () => shiftKey(cur, 7),
      Home: () => shiftKey(cur, 1 - isoDay(cur)), End: () => shiftKey(cur, 7 - isoDay(cur)), PageUp: () => shiftMonth(cur, -1), PageDown: () => shiftMonth(cur, 1),
    }[e.key];
    if (to) { e.preventDefault(); go(to()); }
  };
  return (
    <div role="dialog" aria-label="Choisir une date" className="month">
      <div className="row between">
        <button type="button" className="btn ghost sm icon" onClick={() => go(shiftMonth(cur, -1), false)} aria-label="Mois précédent"><ChevronLeft size={16} /></button>
        <strong aria-live="polite">{cap(fmt(cur, 'MMMM yyyy'))}</strong>
        <button type="button" className="btn ghost sm icon" onClick={() => go(shiftMonth(cur, 1), false)} aria-label="Mois suivant"><ChevronRight size={16} /></button>
      </div>
      <div className="month-grid" ref={grid} onKeyDown={onKey}>
        {DOW.map((d) => <abbr key={d} title={d}>{d.slice(0, 1).toUpperCase()}</abbr>)}
        {days.map((d) => (
          <button key={d} type="button" tabIndex={d === cur ? 0 : -1} disabled={!!max && d > max} aria-label={fmtLong(d)} aria-pressed={d === value} aria-current={d === today ? 'date' : undefined}
            className={`${d.slice(0, 7) !== cur.slice(0, 7) ? 'out' : ''} ${d === value ? 'on' : ''}`} onClick={() => onPick(d)}>{+d.slice(8)}</button>
        ))}
      </div>
      <div className="row between">
        <button type="button" className="btn ghost sm" onClick={() => onPick(today)}>Aujourd'hui</button>
        {onClear && <button type="button" className="btn ghost sm" onClick={onClear}>Sans date</button>}
      </div>
    </div>
  );
}

/* ---------- Heure ---------- */

const SLOTS = Array.from({ length: 96 }, (_, i) => toHHMM(i * 15));

/** Champ libre (« 9h30 », « 930 ») complété par une liste de quarts d'heure. */
export function TimePicker({ value, onChange, clearable, label = 'Heure' }: {
  value: string | null; onChange: (v: string | null) => void; clearable?: boolean; label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null); // saisie en cours, null sinon
  const [i, setI] = useState(-1);
  const near = (v: string | null) => { const m = toMinutes(v ?? '09:00'); return SLOTS.findIndex((s) => toMinutes(s) >= m); };
  useEffect(() => {
    if (!open || !list.current) return;
    const el = list.current.children[Math.max(0, i >= 0 ? i : near(value))] as HTMLElement | undefined;
    if (el) list.current.scrollTop = el.offsetTop - 70;
  }, [open, i]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    if (text === null) return;
    const t = parseTime(text);
    if (t) onChange(t);
    else if (!text.trim() && clearable) onChange(null);
    setText(null); // saisie incompréhensible : la valeur précédente revient
  };
  const pick = (v: string) => { setText(null); onChange(v); setOpen(false); };
  return (
    <div className="input picker time" ref={box}>
      <Clock size={16} className="faint" aria-hidden />
      <input role="combobox" aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} aria-autocomplete="none" aria-activedescendant={open && i >= 0 ? `${id}-${i}` : undefined}
        inputMode="numeric" autoComplete="off" placeholder="–" value={text ?? value ?? ''}
        onChange={(e) => { setText(e.target.value); const t = parseTime(e.target.value); setI(t ? SLOTS.indexOf(t) : -1); }}
        onFocus={(e) => e.target.select()} onClick={() => setOpen(true)}
        onBlur={() => { commit(); setOpen(false); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) { setOpen(true); setI(near(value)); } else setI((x) => Math.max(0, Math.min(95, (x < 0 ? near(value) - 1 : x) + (e.key === 'ArrowDown' ? 1 : -1))));
          } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (open && i >= 0) pick(SLOTS[i]); else { commit(); setOpen(false); } }
          else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setText(null); setOpen(false); }
        }} />
      {clearable && value && <button type="button" className="clear" aria-label={`Effacer : ${label}`} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.preventDefault(); setText(null); onChange(null); setOpen(false); }}><X size={14} /></button>}
      {open && (
        <Popover anchor={box} onClose={() => setOpen(false)} matchWidth>
          <div className="options times" role="listbox" id={id} ref={list} aria-label={label}>
            {SLOTS.map((s, k) => (
              <div key={s} id={`${id}-${k}`} role="option" aria-selected={s === value} className={`option tabular ${k === i ? 'on' : ''}`}
                onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}>
                <span className="grow">{s}</span>{s === value && <Check size={15} aria-hidden />}
              </div>
            ))}
          </div>
        </Popover>
      )}
    </div>
  );
}

/* ---------- Nombre ---------- */

export function NumberField({ value, onChange, min = 0, max = 99999, step = 1, unit, label, nullable }: {
  value: number | null; onChange: (v: number | null) => void; min?: number; max?: number; step?: number; unit?: string; label?: string; nullable?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const bump = (d: number) => {
    setText(null);
    const v = value ?? 0;
    // Aligne sur le pas : 47 devient 50 puis 55, et non 52 puis 57.
    onChange(clamp(d > 0 ? Math.floor(v / step) * step + step : Math.ceil(v / step) * step - step));
  };
  return (
    <div className="input picker number">
      <button type="button" onClick={() => bump(-1)} disabled={value !== null && value <= min} aria-label="Diminuer" tabIndex={-1}><Minus size={15} /></button>
      <input role="spinbutton" aria-label={label} aria-valuenow={value ?? undefined} aria-valuemin={min} aria-valuemax={max} aria-valuetext={value === null ? 'non renseigné' : `${value} ${unit ?? ''}`.trim()}
        inputMode="numeric" autoComplete="off" placeholder="–" value={text ?? value ?? ''} style={{ width: `${Math.max(2, String(text ?? value ?? '').length) + 0.6}ch` }}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').slice(0, 5);
          setText(t);
          if (t && +t >= min && +t <= max) onChange(+t);
          else if (!t && nullable) onChange(null);
        }}
        onFocus={(e) => e.target.select()} onBlur={() => { if (text) onChange(clamp(+text)); setText(null); }}
        onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); bump(e.key === 'ArrowUp' ? 1 : -1); } }} />
      {unit && <span className="unit faint">{unit}</span>}
      <button type="button" onClick={() => bump(1)} disabled={value !== null && value >= max} aria-label="Augmenter" tabIndex={-1}><Plus size={15} /></button>
    </div>
  );
}

/* ---------- Curseur et interrupteur ---------- */

export function Slider({ value, onChange, min = 0, max = 100, step = 5, label, format }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; label?: string; format?: (v: number) => string;
}) {
  return (
    <input type="range" className="slider" min={min} max={max} step={step} value={value} aria-label={label} aria-valuetext={format?.(value)}
      style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties} onChange={(e) => onChange(+e.target.value)} />
  );
}

export function Switch({ on, onChange, children, hint }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode; hint?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="switch-row" onClick={() => onChange(!on)}>
      <span className="grow">{children}{hint && <span className="small faint" style={{ display: 'block' }}>{hint}</span>}</span>
      <span className="switch" aria-hidden><i /></span>
    </button>
  );
}
