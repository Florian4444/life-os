import Dexie from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';
import { saveBackupFile } from '../db/backup';
import { db } from '../db/db';
import { getPrefs } from '../lib/settings';
import { deriveKeys, newCode, readCode, type Keys } from './crypto';
import { SyncError, connect, readAll, readUrl, request, syncOnce } from './engine';
import { forget, getLink, syncDb, type Issue, type Link } from './store';

// Quand synchroniser : à l'ouverture, au retour sur l'app, après une saisie, puis chaque minute tant qu'elle est visible.

type Phase = 'idle' | 'busy' | 'offline' | 'held';
let phase: Phase = 'idle';
let skipped = 0;
const watchers = new Set<() => void>();
const setPhase = (p: Phase) => { if (p !== phase) { phase = p; watchers.forEach((w) => w()); } };
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
export const usePhase = (): Phase => useSyncExternalStore(watch, () => phase);
/** Éléments trop lourds pour être envoyés. */
export const useSkipped = (): number => useSyncExternalStore(watch, () => skipped);

const receivers = new Set<(keys: string[]) => void>();
/** Prévient quand des données reçues ont changé la base de cet appareil, y compris depuis un autre onglet. */
export const onReceived = (f: (keys: string[]) => void) => { receivers.add(f); return () => { receivers.delete(f); }; };
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('life-os-sync');
if (tabs) tabs.onmessage = (e: MessageEvent<string[]>) => receivers.forEach((f) => f(e.data));

let dirty = true; // des changements locaux restent à envoyer
let lastInput = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let due = 0;
let running: Promise<void> | null = null;
let cached: { code: string; keys: Keys } | null = null;

const keysOf = async (code: string): Promise<Keys> => {
  if (cached?.code !== code) cached = { code, keys: await deriveKeys(code) };
  return cached.keys;
};

/** Rien n'est modifié sous les doigts : on attend la fin d'une saisie ou la fermeture d'une fenêtre. */
function canApply(): boolean {
  if (document.querySelector('.overlay')) return false;
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '');
  return Date.now() - lastInput > (typing ? 20000 : 1500);
}

/** Prévoit un tour ; une demande plus tardive ne repousse pas celle déjà prévue. */
function schedule(ms: number): void {
  if (due && due <= Date.now() + ms) return;
  clearTimeout(timer);
  due = Date.now() + ms;
  timer = setTimeout(() => { due = 0; void run(); }, ms);
}

/** Un tour complet. Un seul onglet à la fois ; un second appel attend le tour en cours. */
export function run(o: { allowLoss?: boolean; now?: boolean } = {}): Promise<void> {
  running ??= (navigator.locks ? navigator.locks.request('life-os-sync', { ifAvailable: true }, async (l) => { if (l) await turn(o); else schedule(5000); }) as Promise<void> : turn(o))
    .finally(() => { running = null; });
  return running;
}

async function turn(o: { allowLoss?: boolean; now?: boolean }): Promise<void> {
  const link = await getLink();
  if (!link || link.issue === 'denied' || link.issue === 'stopped' || (link.issue === 'lost' && !o.allowLoss)) return;
  if ((await getPrefs()).demo) return;
  const { token } = await keysOf(link.code);
  const wasDirty = dirty;
  dirty = false;
  setPhase('busy');
  try {
    const r = await syncOnce({ db, sync: syncDb, keys: cached!.keys, call: (path, body) => request(link.url, path, token, body), canApply: o.now ? undefined : canApply, allowLoss: o.allowLoss, compare: wasDirty });
    if (r.touched.length) { receivers.forEach((f) => f(r.touched)); tabs?.postMessage(r.touched); }
    if (r.state === 'held') { dirty = dirty || wasDirty; setPhase('held'); schedule(4000); return; }
    if (wasDirty && r.skipped !== skipped) { skipped = r.skipped; watchers.forEach((w) => w()); }
    if (r.state === 'done') await syncDb.link.update('link', { lastAt: Date.now(), issue: null, count: 0 });
    setPhase('idle');
  } catch (e) {
    dirty = true;
    const code = e instanceof SyncError ? e.code : 'failed';
    if (code === 'offline' || code === 'space' || code === 'claimed') setPhase('offline');
    else { await syncDb.link.update('link', { issue: code }); setPhase('idle'); }
  }
}

/** À lancer une fois l'app ouverte. */
export function start(): () => void {
  const typed = () => { lastInput = Date.now(); };
  const gestures = ['input', 'keydown', 'pointerdown', 'pointerup'];
  const changed = (parts: object) => { if (Object.keys(parts).some((k) => k.startsWith(`idb://${db.name}/`))) { dirty = true; schedule(4000); } };
  const seen = () => { if (document.visibilityState === 'visible') schedule(300); else if (dirty) void run(); };
  const back = () => schedule(500);
  gestures.forEach((g) => window.addEventListener(g, typed, true));
  window.addEventListener('online', back);
  document.addEventListener('visibilitychange', seen);
  Dexie.on('storagemutated', changed);
  const id = setInterval(() => { if (document.visibilityState === 'visible') void run(); }, 60000);
  schedule(300);
  return () => {
    gestures.forEach((g) => window.removeEventListener(g, typed, true));
    window.removeEventListener('online', back);
    document.removeEventListener('visibilitychange', seen);
    Dexie.on('storagemutated').unsubscribe(changed);
    clearInterval(id);
    clearTimeout(timer);
    due = 0;
  };
}

/* ---------- Gestes de l'utilisateur ---------- */

/** Relie l'appareil, après une sauvegarde de précaution s'il contient déjà des données. */
export async function join(url: string, code: string | null): Promise<void> {
  if (running) await running;
  await connect({
    sync: syncDb, url, code: code ?? newCode(), fresh: !code,
    ready: async () => { if (code && [...(await readAll(db)).keys()].some((k) => !/^history\n|^settings\nprefs$/.test(k))) await saveBackupFile(); },
  });
  dirty = true;
  void run({ now: true });
}

/** Reprend tout ce qui se trouve en ligne, ou confirme au contraire les suppressions partout. */
export async function settleLoss(keep: boolean): Promise<void> {
  if (running) await running;
  dirty = true;
  if (keep) await syncDb.transaction('rw', [syncDb.base, syncDb.link], async () => { await syncDb.base.clear(); await syncDb.link.update('link', { since: 0, issue: null, count: 0 }); });
  while (running) await running;
  await run({ allowLoss: !keep, now: true });
}

export async function leave(eraseOnline: boolean): Promise<void> {
  if (running) await running;
  const link = await getLink();
  if (link && eraseOnline) await request(link.url, '/erase', (await keysOf(link.code)).token, {});
  await forget();
  cached = null;
  setPhase('idle');
}

/** Problèmes qui attendent une décision. */
export const ISSUES: Record<Exclude<Issue, 'failed'>, string> = {
  lost: 'Synchronisation en pause : beaucoup de données ont disparu de cet appareil',
  denied: 'Synchronisation arrêtée : le service refuse le code de cet appareil',
  stopped: 'Synchronisation arrêtée : la copie en ligne a été effacée',
};
export function useSyncAlert(): string | null {
  const issue = useLiveQuery(() => getLink(), [])?.issue;
  return issue && issue !== 'failed' ? ISSUES[issue] : null;
}

/* ---------- Lien d'un autre appareil (code QR) ---------- */

export const linkFor = (l: Pick<Link, 'url' | 'code'>): string => `${location.origin}${location.pathname}#/lier/${new URL(l.url).host}/${l.code}`;
let invite: { url: string; code: string } | null = null;
/** Lit un lien de liaison à l'ouverture, puis l'efface de la barre d'adresse. Rien n'est relié sans confirmation. */
export function readInvite(): void {
  const m = location.hash.match(/^#\/lier\/([^/]+)\/([^/]+)$/);
  if (!m) return;
  const [url, code] = [readUrl(m[1]), readCode(m[2])];
  if (url && code) invite = { url, code };
  history.replaceState(null, '', '#/settings');
}
export const getInvite = () => invite;
export const clearInvite = () => { invite = null; };
