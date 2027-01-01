import {
  BarChart3, BookOpen, Bot, Cake, CalendarDays, ClipboardCheck, Earth, Flame, GalleryHorizontalEnd, HeartPulse, History, LayoutDashboard, Lock, MoreHorizontal,
  NotebookPen, Plus, Search, Settings, Table2, Target,
} from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import type { Task } from '../db/schema';
import { searchAll, type SearchResult } from '../lib/search';
import { useIsMobile } from '../lib/hooks';
import { uid } from '../lib/id';
import { THEMES, nextTheme, setPrefs, usePrefs } from '../lib/settings';
import { useSyncAlert } from '../sync/manager';
import { norm } from '../lib/text';
import { useBackupReminder } from './backup';
import { BirthdayEditor } from './birthday';
import { GoalEditor, HabitEditor, TaskEditor } from './editors';
import { LogoMark, THEME_ICONS } from './icons';
import { Modal } from './ui';

// `short` : libellé de la barre réduite (tablette) et de la barre du bas (mobile).
export const NAV: { to: string; label: string; short?: string; icon: typeof Search }[] = [
  { to: '/', label: 'Tableau de bord', short: 'Accueil', icon: LayoutDashboard },
  { to: '/checkin', label: 'Point du jour', icon: ClipboardCheck },
  { to: '/calendar', label: 'Calendrier', icon: CalendarDays },
  { to: '/birthdays', label: 'Anniversaires', icon: Cake },
  { to: '/goals', label: 'Objectifs', icon: Target },
  { to: '/habits', label: 'Habitudes', icon: Flame },
  { to: '/health', label: 'Santé & énergie', short: 'Santé', icon: HeartPulse },
  { to: '/growth', label: 'Développement', icon: BookOpen },
  { to: '/journal', label: 'Journal', icon: NotebookPen },
  { to: '/projects', label: 'Projets IA', icon: GalleryHorizontalEnd },
  { to: '/documents', label: 'Documents', icon: Table2 },
  { to: '/travel', label: 'Voyages', icon: Earth },
  { to: '/analytics', label: 'Statistiques', icon: BarChart3 },
  { to: '/coach', label: 'Coach', icon: Bot },
];

/* ---------- Ouverture des éditeurs depuis n'importe où ---------- */

type EditorState = { kind: 'task'; defaults?: Partial<Task> } | { kind: 'goal' } | { kind: 'habit' } | { kind: 'birthday' } | null;
const EditorCtx = createContext<{ open: (s: EditorState) => void }>({ open: () => {} });
export const useEditors = () => useContext(EditorCtx);

export function EditorProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<EditorState>(null);
  const close = useCallback(() => setS(null), []);
  return (
    <EditorCtx.Provider value={{ open: setS }}>
      {children}
      {s?.kind === 'task' && <TaskEditor defaults={s.defaults} onClose={close} />}
      {s?.kind === 'goal' && <GoalEditor onClose={close} />}
      {s?.kind === 'habit' && <HabitEditor onClose={close} />}
      {s?.kind === 'birthday' && <BirthdayEditor onClose={close} />}
    </EditorCtx.Provider>
  );
}

/* ---------- Barre latérale ---------- */

export function Sidebar({ onSearch, onLock, canLock }: { onSearch: () => void; onLock: () => void; canLock: boolean }) {
  const prefs = usePrefs();
  const alert = useSettingsAlert();
  const to = nextTheme(prefs?.theme ?? 'dark');
  const next = THEMES.find((t) => t.id === to)!;
  const NextIcon = THEME_ICONS[to];
  return (
    <aside className="sidebar">
      <div className="brand"><LogoMark /><span>Life OS</span></div>
      <nav className="col gap-4" aria-label="Navigation principale">
        {NAV.slice(0, 2).map((n) => <Item key={n.to} {...n} />)}
        <div className="nav-section">Piloter</div>
        {NAV.slice(2, 7).map((n) => <Item key={n.to} {...n} />)}
        <div className="nav-section">Grandir</div>
        {NAV.slice(7).map((n) => <Item key={n.to} {...n} />)}
      </nav>
      <div className="sidebar-foot">
        <button className="nav-link" onClick={onSearch} title="Rechercher"><Search size={18} /><Label long="Rechercher" /><span className="kbd">⌘K</span></button>
        <Item to="/history" label="Historique" icon={History} />
        <Item to="/settings" label="Réglages" icon={Settings} alert={alert} />
        <div className="row theme-row">
          <button className="nav-link grow" onClick={() => setPrefs({ theme: next.id })} aria-label={`Passer au thème ${next.label.toLowerCase()}`}>
            <NextIcon size={18} /><Label long={`Thème ${next.label.toLowerCase()}`} short={next.label} />
          </button>
          {canLock && <button className="nav-link" onClick={onLock} aria-label="Verrouiller" title="Verrouiller"><Lock size={18} /></button>}
        </div>
      </div>
    </aside>
  );
}

function useSettingsAlert(): string | undefined {
  const sync = useSyncAlert();
  const { due } = useBackupReminder();
  return sync ?? (due ? 'Sauvegarde à faire' : undefined);
}

const Label = ({ long, short = long }: { long: string; short?: string }) => <><span className="label">{long}</span><span className="label-sm">{short}</span></>;

function Item({ to, label, short, icon: Icon, alert }: { to: string; label: string; short?: string; icon: typeof Search; alert?: string }) {
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} title={alert ? `${label} : ${alert.toLowerCase()}` : label}>
      <Icon size={18} /><Label long={label} short={short} />{alert && <i className="alert-dot" role="img" aria-label={alert} />}
    </NavLink>
  );
}

export function MobileNav() {
  const [more, setMore] = useState(false);
  const loc = useLocation();
  const alert = useSettingsAlert();
  const main = NAV.filter((n) => ['/', '/checkin', '/calendar', '/journal'].includes(n.to));
  useEffect(() => setMore(false), [loc.pathname]);
  return (
    <>
      <nav className="mobile-nav" aria-label="Navigation">
        {main.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
            <n.icon size={20} />{n.short ?? n.label}
          </NavLink>
        ))}
        <button onClick={() => setMore(true)} aria-haspopup="dialog"><MoreHorizontal size={20} />Plus{alert && <i className="alert-dot" role="img" aria-label={alert} />}</button>
      </nav>
      {more && (
        <Modal title="Menu" onClose={() => setMore(false)}>
          <div className="menu-grid">
            {[...NAV.filter((n) => !main.includes(n)), { to: '/history', label: 'Historique', icon: History }, { to: '/settings', label: 'Réglages', icon: Settings }].map((n) => (
              <NavLink key={n.to} to={n.to} className="btn"><n.icon size={18} /><span className="ellipsis">{n.label}</span>{n.to === '/settings' && alert && <i className="alert-dot" role="img" aria-label={alert} />}</NavLink>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- Palette de commandes et recherche globale ---------- */

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const { open } = useEditors();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [i, setI] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    let alive = true;
    searchAll(q).then((r) => { if (alive) { setResults(r); setI(0); } });
    return () => { alive = false; };
  }, [q]);

  const actions = useMemo(() => [
    { label: 'Nouvelle tâche', icon: Plus, run: () => open({ kind: 'task' }) },
    { label: 'Nouvel événement', icon: CalendarDays, run: () => open({ kind: 'task', defaults: { kind: 'event', start: '12:00', priority: 'high' } }) },
    { label: 'Nouvel objectif', icon: Target, run: () => open({ kind: 'goal' }) },
    { label: 'Nouvelle habitude', icon: Flame, run: () => open({ kind: 'habit' }) },
    { label: 'Nouvel anniversaire', icon: Cake, run: () => open({ kind: 'birthday' }) },
    { label: 'Écrire dans le journal', icon: NotebookPen, run: () => nav('/journal') },
    { label: 'Noter ma journée : sommeil, humeur, habitudes', icon: ClipboardCheck, run: () => nav('/checkin#noter') },
    { label: 'Nouveau document', icon: Table2, run: () => nav(`/documents/${uid()}`) },
    { label: 'Marquer un pays visité', icon: Earth, run: () => nav('/travel') },
    ...NAV.map((n) => ({ label: `Aller à : ${n.label}`, icon: n.icon, run: () => nav(n.to) })),
  ], [nav, open]);

  const filteredActions = q.trim() ? actions.filter((a) => norm(a.label).includes(norm(q))) : actions;
  const items: { key: string; label: string; sub?: string; type: string; icon?: typeof Plus; run: () => void }[] = [
    ...filteredActions.map((a) => ({ key: a.label, label: a.label, type: 'Action', icon: a.icon, run: a.run })),
    ...results.map((r) => ({ key: r.type + r.id, label: r.title, sub: r.subtitle, type: r.type, run: () => nav(r.to) })),
  ];
  const go = (k: number) => { const it = items[k]; if (!it) return; onClose(); it.run(); };

  return createPortal(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Recherche et commandes">
        <div className="palette-input">
          <Search size={18} className="faint" />
          <input ref={inputRef} value={q} placeholder="Rechercher partout, ou taper une commande…" aria-label="Rechercher"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              if (e.key === 'Enter') go(i);
            }} />
          <span className="kbd">Échap</span>
        </div>
        <div className="palette-list">
          {!items.length && <div className="empty"><strong>Aucun résultat</strong><p className="small">Essayez un autre mot (tâches, objectifs, journal, notes, documents…).</p></div>}
          {items.map((it, k) => (
            <div key={it.key}>
              {(k === 0 || (items[k - 1].type === 'Action') !== (it.type === 'Action'))
                && <div className="palette-group">{it.type === 'Action' ? 'Actions' : 'Résultats'}</div>}
              <button className={`palette-item ${k === i ? 'on' : ''}`} onMouseEnter={() => setI(k)} onClick={() => go(k)}>
                {it.icon ? <it.icon size={16} className="faint" /> : <Search size={14} className="faint" />}
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="ellipsis" style={{ display: 'block' }}>{it.label}</span>
                  {it.sub && <span className="tiny faint ellipsis" style={{ display: 'block' }}>{it.sub}</span>}
                </span>
                {it.type !== 'Action' && <span className="type">{it.type}</span>}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export const SearchCtx = createContext<() => void>(() => {});

interface AddAction { label: string; run: () => void }

/**
 * En-tête de page + contenu.
 * `add` : l'unique bouton « + » de la page (une nouvelle tâche par défaut, `null` si la page a son propre ajout).
 * `toolbar` : réglages de la page (période, date…), dans l'en-tête sur ordinateur, sous l'en-tête sur mobile.
 */
export function Page({ title, sub, actions, toolbar, add, children }: {
  title: string; sub?: string; actions?: ReactNode; toolbar?: ReactNode; add?: AddAction | null; children: ReactNode;
}) {
  const mobile = useIsMobile();
  useEffect(() => { document.title = `${title} · Life OS`; }, [title]);
  return (
    <div className="content">
      <TopBar title={title} sub={sub} actions={<>{!mobile && toolbar}{actions}</>} add={add} />
      <div className="page">
        {mobile && toolbar && <div className="toolbar">{toolbar}</div>}
        {children}
      </div>
    </div>
  );
}

function TopBar({ title, sub, actions, add }: { title: string; sub?: string; actions?: ReactNode; add?: AddAction | null }) {
  const { open } = useEditors();
  const onSearch = useContext(SearchCtx);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const read = () => setStuck(window.scrollY > 12);
    read();
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, []);
  const a = add === undefined ? { label: 'Nouvelle tâche', run: () => open({ kind: 'task' }) } : add;
  return (
    <header className={`topbar ${stuck ? 'stuck' : ''}`}>
      <div className="grow">
        <h1 className="ellipsis">{title}</h1>
        {sub && <div className="sub ellipsis">{sub}</div>}
      </div>
      <div className="row actions">
        {actions}
        <button className="btn icon" onClick={onSearch} aria-label="Rechercher (Ctrl+K)" title="Rechercher (Ctrl+K)"><Search size={18} /></button>
        {a && <button className="btn primary add" onClick={a.run} aria-label={a.label} title={a.label}><Plus size={18} /><span className="label">{a.label}</span></button>}
      </div>
    </header>
  );
}
