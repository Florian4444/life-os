import { BACKUP_TABLES, type BackupTable, type LifeDB } from '../db/db';
import type { HistoryEvent } from '../db/schema';
import { deriveKeys, nameOf, open, seal, type Keys } from './crypto';
import { canon, merge } from './merge';
import { getLink, type Base, type Issue, type Link, type SyncDB } from './store';

// Un tour de synchronisation : lire ce qui a changé en ligne, fusionner ici, puis envoyer ce qui a changé ici.
// Les changements locaux se trouvent en comparant la base à la dernière version commune : aucune écriture de l'app n'est modifiée.

type Row = Record<string, unknown>;
interface Sealed { key: string; row: Row | null; at: number }
export type Call = (path: string, body: unknown) => Promise<unknown>;
export class SyncError extends Error { constructor(public code: 'offline' | Issue | 'claimed' | 'space') { super(code); } }

const SEP = '\n';
const PREFS = `settings${SEP}prefs`;
/** Réglages communs ; le thème, les rappels, le code de verrouillage et la date de sauvegarde restent propres à chaque appareil. */
const SHARED = ['name', 'dayStart', 'dayEnd', 'goals', 'widgets'] as const;
const MAX_VALUE = 1_900_000; // au-delà, une ligne chiffrée ne tiendrait pas dans le service
const CHUNK = 1_500_000;

const eventId = (e: HistoryEvent) => canon([e.at, e.entity, e.entityId ?? null, e.action, e.label]);
const sharedPrefs = (value: Row): Row => ({ key: 'prefs', value: Object.fromEntries(SHARED.filter((k) => value[k] !== undefined).map((k) => [k, value[k]])) });
const pk = (db: LifeDB, t: string) => db.table(t).schema.primKey.keyPath as string;
const stamp = (r: Row | null | undefined): number | null => {
  const v = r?.updatedAt ?? (r?.value as Row | undefined)?.updatedAt;
  return typeof v === 'number' ? v : null;
};

/** Toutes les données locales, sous la forme échangée. */
export async function readAll(db: LifeDB): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  await db.transaction('r', BACKUP_TABLES.map((t) => db.table(t)), async () => {
    for (const t of BACKUP_TABLES) {
      for (const r of (await db.table(t).toArray()) as Row[]) {
        if (t === 'history') { const { id: _id, ...e } = r as unknown as HistoryEvent; out.set(`${t}${SEP}${eventId(e as HistoryEvent)}`, e as unknown as Row); }
        else if (t === 'settings' && r.key === 'prefs') out.set(PREFS, sharedPrefs(r.value as Row));
        else out.set(`${t}${SEP}${r[pk(db, t)]}`, r);
      }
    }
  });
  return out;
}

/** Fusionne les nouveautés reçues dans la base locale, en une fois. Renvoie les clés réellement modifiées ici. */
async function applyAll(db: LifeDB, sync: SyncDB, list: Sealed[]): Promise<string[]> {
  const bases = new Map((await sync.base.bulkGet(list.map((r) => r.key))).flatMap((b) => (b ? [[b.key, b] as const] : [])));
  const touched: string[] = [];
  await db.transaction('rw', BACKUP_TABLES.map((t) => db.table(t)), async () => {
    const events = new Map<string, number>();
    if (list.some((r) => r.key.startsWith('history'))) await db.history.each((e) => { events.set(eventId(e), e.id!); });
    for (const r of list) {
      const cut = r.key.indexOf(SEP);
      const [t, id] = [r.key.slice(0, cut) as BackupTable, r.key.slice(cut + 1)];
      if (t === 'history') {
        const cur = events.get(id);
        if (r.row && cur === undefined) await db.history.add(r.row as unknown as HistoryEvent);
        if (!r.row && cur !== undefined) await db.history.delete(cur);
        continue;
      }
      const table = db.table(t);
      const saved = (await table.get(id)) as Row | undefined;
      const mine = saved && r.key === PREFS ? sharedPrefs(saved.value as Row) : saved;
      const text = bases.get(r.key)?.row;
      const base = text ? (JSON.parse(text) as Row) : undefined;
      // Première rencontre sans date : la version déjà partagée passe devant.
      const newer = (stamp(mine) ?? (base ? Date.now() : 0)) > r.at ? 'mine' : 'theirs';
      const next = merge(base, mine, r.row ?? undefined, newer) as Row | undefined;
      if (canon(next ?? null) === canon(mine ?? null)) continue;
      touched.push(r.key);
      if (r.key === PREFS) { if (next) await table.put({ key: 'prefs', value: { ...((saved?.value as Row) ?? {}), ...(next.value as Row) } }); }
      else if (next) await table.put(next);
      else await table.delete(id);
    }
  });
  return touched;
}

/** Une base vidée par accident ne doit pas vider les autres appareils. */
function tooManyLost(gone: string[], known: number): boolean {
  const main = (k: string) => !/^(history|habitLogs|timeLogs)\n/.test(k);
  const n = gone.filter(main).length;
  return n >= 10 && n >= known * 0.4;
}

export interface Report { state: 'done' | 'held' | 'lost'; touched: string[]; skipped: number }

export async function syncOnce(o: { db: LifeDB; sync: SyncDB; call: Call; keys: Keys; canApply?: () => boolean; allowLoss?: boolean; compare?: boolean }): Promise<Report> {
  const { db, sync, call, keys } = o;
  const touched: string[] = [];
  let skipped = 0;
  for (let round = 0; round < 12; round++) {
    const link = await getLink(sync);
    if (!link) return { state: 'done', touched, skipped };

    // 1. Recevoir
    let since = link.since;
    const inbox = new Map<string, Sealed & { seq: number }>();
    for (;;) {
      const p = (await call('/pull', { since })) as { space: string; rows: { k: string; v: string; seq: number }[]; next: number; more: boolean };
      if (p.space !== link.space) {
        // La copie en ligne est repartie de zéro : on repart aussi d'une page blanche, sans rien supprimer ici.
        await sync.transaction('rw', [sync.base, sync.link], async () => { await sync.base.clear(); await sync.link.update('link', { space: p.space, since: 0 }); });
        link.space = p.space;
        since = 0;
        inbox.clear();
        continue;
      }
      const rows = await Promise.all(p.rows.map(async (r) => ({ ...(await open<Sealed>(keys, r.k, r.v)), seq: r.seq })));
      for (const r of rows) inbox.set(r.key, r);
      since = p.next;
      if (!p.more) break;
    }
    // Table inconnue : écrite par une version plus récente de l'app, laissée de côté.
    const list = [...inbox.values()].filter((r) => (BACKUP_TABLES as readonly string[]).includes(r.key.slice(0, r.key.indexOf(SEP))));
    if (list.length) {
      if (o.canApply && !o.canApply()) return { state: 'held', touched, skipped };
      touched.push(...(await applyAll(db, sync, list)));
    }
    await sync.transaction('rw', [sync.base, sync.link], async () => {
      await sync.base.bulkPut(list.map((r) => ({ key: r.key, row: r.row ? canon(r.row) : null, seq: r.seq })));
      await sync.link.update('link', { since });
    });

    // 2. Comparer (inutile si rien n'a bougé, ni ici ni en ligne)
    if (o.compare === false && !list.length) return { state: 'done', touched, skipped };
    const local = await readAll(db);
    const bases = new Map((await sync.base.toArray()).map((b) => [b.key, b]));
    const out: { key: string; row: Row | null; text: string | null; seq: number }[] = [];
    skipped = 0;
    for (const [key, row] of local) {
      const text = canon(row);
      const b = bases.get(key);
      if (b?.row === text) continue;
      out.push({ key, row, text, seq: b?.seq ?? 0 });
    }
    const alive = [...bases.values()].filter((b) => b.row !== null);
    const gone = alive.filter((b) => !local.has(b.key) && b.key !== PREFS);
    if (!o.allowLoss && tooManyLost(gone.map((b) => b.key), alive.filter((b) => !/^(history|habitLogs|timeLogs)\n/.test(b.key)).length)) {
      await sync.link.update('link', { issue: 'lost', count: gone.length });
      return { state: 'lost', touched, skipped };
    }
    for (const b of gone) out.push({ key: b.key, row: null, text: null, seq: b.seq });
    if (!out.length) return { state: 'done', touched, skipped };

    // 3. Envoyer, par paquets
    let refused = false;
    for (let i = 0; i < out.length;) {
      const pack: { name: string; item: (typeof out)[number]; v: string }[] = [];
      for (let size = 0; i < out.length && pack.length < 500 && (!pack.length || size < CHUNK); i++) {
        const item = out[i];
        const name = await nameOf(keys, item.key);
        const v = await seal(keys, name, { key: item.key, row: item.row, at: stamp(item.row) ?? Date.now() } satisfies Sealed);
        if (v.length > MAX_VALUE) { skipped++; continue; }
        pack.push({ name, item, v });
        size += v.length;
      }
      if (!pack.length) continue;
      const r = (await call('/push', { space: link.space, items: pack.map((p) => ({ k: p.name, v: p.v, b: p.item.seq })) })) as { ok: [string, number][]; no: string[]; from: number; n: number };
      const seqs = new Map(r.ok);
      refused ||= r.no.length > 0;
      await sync.transaction('rw', [sync.base, sync.link], async () => {
        await sync.base.bulkPut(pack.flatMap((p): Base[] => (seqs.has(p.name) ? [{ key: p.item.key, row: p.item.text, seq: seqs.get(p.name)! }] : [])));
        // Personne n'a écrit entre-temps : inutile de relire ses propres envois.
        if (r.from === since) { since = r.n; await sync.link.update('link', { since }); }
      });
    }
    if (!refused) return { state: 'done', touched, skipped };
  }
  return { state: 'done', touched, skipped };
}

/* ---------- Réseau ---------- */

/** Adresse du service, telle qu'elle est copiée depuis Cloudflare. Null si elle n'en est pas une. */
export function readUrl(text: string): string | null {
  const host = text.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.workers\.dev$/.test(host) ? `https://${host}` : null;
}

export async function request(url: string, path: string, token: string | null, body?: unknown, send: typeof fetch = fetch): Promise<unknown> {
  let r: Response;
  try {
    r = await send(url + path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  } catch { throw new SyncError('offline'); }
  if (r.ok) { try { return await r.json(); } catch { throw new SyncError('failed'); } }
  const code = ((await r.json().catch(() => null)) as { error?: string } | null)?.error;
  throw new SyncError(code === 'denied' || code === 'stopped' || code === 'claimed' || code === 'space' ? code : r.status >= 500 || r.status === 429 ? 'offline' : 'failed');
}

/** Relie cet appareil. `fresh` : premier appareil, l'espace est réservé ; sinon le code doit déjà être connu du service. */
export async function connect(o: { sync: SyncDB; url: string; code: string; fresh: boolean; send?: typeof fetch; ready?: () => Promise<void> }): Promise<Link> {
  const hello = (await request(o.url, '/', null, undefined, o.send)) as { service?: string };
  if (hello?.service !== 'life-os-sync') throw new SyncError('failed');
  const { token } = await deriveKeys(o.code);
  const r = (await request(o.url, o.fresh ? '/claim' : '/pull', token, o.fresh ? {} : { since: Number.MAX_SAFE_INTEGER }, o.send)) as { space: string };
  const link: Link = { id: 'link', url: o.url, code: o.code, space: r.space, since: 0, lastAt: null, issue: null, count: 0 };
  await o.ready?.();
  await o.sync.transaction('rw', [o.sync.base, o.sync.link], async () => { await o.sync.base.clear(); await o.sync.link.put(link); });
  return link;
}
