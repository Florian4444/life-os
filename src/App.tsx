import { Compass, FlaskConical } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { loadDemo } from './db/demo';
import { CommandPalette, EditorProvider, MobileNav, SearchCtx, Sidebar, useEditors } from './components/layout';
import { ToastProvider } from './components/ui';
import { Onboarding, LockScreen } from './components/gate';
import { checkReminders } from './lib/notifications';
import { requestPersistence } from './lib/security';
import { THEMES, setPrefs, usePrefs } from './lib/settings';
import { onReceived, start } from './sync/manager';
import Dashboard from './pages/Dashboard';
import Checkin from './pages/Checkin';

// Pages secondaires chargées à la demande : démarrage plus rapide.
const CalendarPage = lazy(() => import('./pages/Calendar'));
const Birthdays = lazy(() => import('./pages/Birthdays'));
const Goals = lazy(() => import('./pages/Goals'));
const Habits = lazy(() => import('./pages/Habits'));
const Health = lazy(() => import('./pages/Health'));
const Growth = lazy(() => import('./pages/Growth'));
const Journal = lazy(() => import('./pages/Journal'));
const Projects = lazy(() => import('./pages/Projects'));
const Documents = lazy(() => import('./pages/Documents'));
const Travel = lazy(() => import('./pages/Travel'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Coach = lazy(() => import('./pages/Coach'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const HistoryPage = lazy(() => import('./pages/History'));

export default function App() {
  return (
    <HashRouter>
      <ToastProvider>
        <EditorProvider>
          <Shell />
        </EditorProvider>
      </ToastProvider>
    </HashRouter>
  );
}

/** « Aujourd'hui » a rejoint le Point du jour : les anciens liens et favoris y mènent, date comprise. */
function FromToday() {
  return <Navigate replace to={{ pathname: '/checkin', search: useLocation().search }} />;
}

function Shell() {
  const prefs = usePrefs();
  const { open } = useEditors();
  const [palette, setPalette] = useState(false);
  const [locked, setLocked] = useState(true);
  const lastActivity = useRef(Date.now());

  // Thème appliqué à la racine (le sombre est la valeur par défaut avant lecture des préférences).
  useEffect(() => {
    const t = THEMES.find((x) => x.id === prefs?.theme) ?? THEMES[0];
    document.documentElement.dataset.theme = t.id;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bar);
  }, [prefs?.theme]);

  // Raccourcis clavier globaux.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); }
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) || (e.target as HTMLElement).isContentEditable;
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === 'n' && !document.querySelector('.overlay')) { e.preventDefault(); open({ kind: 'task' }); }
      if (!typing && e.key === '/' && !document.querySelector('.overlay')) { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Rappels : vérification régulière tant que l'application est ouverte.
  useEffect(() => {
    checkReminders();
    const id = setInterval(checkReminders, 30000);
    return () => clearInterval(id);
  }, []);

  // Synchronisation, si elle est activée. Une page de saisie garde son texte en mémoire :
  // elle est rouverte quand la donnée qu'elle affiche vient d'un autre appareil.
  const { pathname } = useLocation();
  const path = useRef(pathname);
  path.current = pathname;
  const [fresh, setFresh] = useState(0);
  useEffect(() => start(), []);
  useEffect(() => onReceived((keys) => {
    const doc = path.current.match(/^\/documents\/(.+)/)?.[1];
    const shown = doc ? keys.includes(`settings\ndoc:${doc}`) : /^\/(journal|checkin|health)?$/.test(path.current) && keys.some((k) => /^(journal|health)\n/.test(k));
    if (shown) setFresh((n) => n + 1);
  }), []);

  // Verrouillage automatique après inactivité.
  const lockOn = !!prefs?.lock.enabled && !!prefs.lock.hash;
  useEffect(() => {
    if (!lockOn) return;
    const bump = () => { lastActivity.current = Date.now(); };
    const evts = ['pointerdown', 'keydown', 'scroll'];
    evts.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const id = setInterval(() => {
      if (Date.now() - lastActivity.current > (prefs!.lock.autoLockMin || 10) * 60000) setLocked(true);
    }, 15000);
    return () => { evts.forEach((e) => window.removeEventListener(e, bump)); clearInterval(id); };
  }, [lockOn, prefs]);

  const openSearch = useCallback(() => setPalette(true), []);

  if (!prefs) return null;
  if (!prefs.onboarded) {
    return (
      <Onboarding onDone={async (name, demo) => {
        if (demo) await loadDemo();
        await setPrefs({ name, onboarded: true, demo });
        requestPersistence();
      }} />
    );
  }
  if (lockOn && locked) return <LockScreen salt={prefs.lock.salt!} hash={prefs.lock.hash!} onUnlock={() => { lastActivity.current = Date.now(); setLocked(false); }} />;

  return (
    <SearchCtx.Provider value={openSearch}>
      <div className="app">
        <Sidebar onSearch={openSearch} onLock={() => setLocked(true)} canLock={lockOn} />
        <main className="main">
          {prefs.demo && (
            <div className="content">
              <div className="strip demo" role="note">
                <FlaskConical size={15} className="faint" aria-hidden />
                <span className="grow">Données d'exemple<span className="long"> : elles n'ont rien à voir avec vous et s'effacent en un clic</span></span>
                <Link className="link" to="/settings#data">Commencer pour de vrai</Link>
              </div>
            </div>
          )}
          <Suspense fallback={null}>
          <Routes key={fresh}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/checkin" element={<Checkin />} />
            <Route path="/today" element={<FromToday />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/birthdays" element={<Birthdays />} />
            <Route path="/goals" element={<Goals />} />
            <Route path="/habits" element={<Habits />} />
            <Route path="/health" element={<Health />} />
            <Route path="/growth" element={<Growth />} />
            <Route path="/journal" element={<Journal />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/documents/:id?" element={<Documents />} />
            <Route path="/travel" element={<Travel />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/coach" element={<Coach />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="*" element={<div className="content empty mt-24"><Compass /><strong>Page introuvable</strong><Link className="btn" to="/">Retour au tableau de bord</Link></div>} />
          </Routes>
          </Suspense>
        </main>
        <MobileNav />
        {palette && <CommandPalette onClose={() => setPalette(false)} />}
      </div>
    </SearchCtx.Provider>
  );
}
