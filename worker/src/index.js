// Life OS · service de synchronisation (Cloudflare Workers, offre gratuite).
// Il range des lignes chiffrées et les redonne aux appareils qui connaissent le code. Il ne peut rien lire :
// le code de liaison ne lui est jamais envoyé, seulement un jeton qui en dérive.
import { DurableObject } from 'cloudflare:workers';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400', 'cache-control': 'no-store' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

const MAX_BODY = 8_000_000;
const MAX_VALUE = 1_900_000; // une ligne ne peut pas dépasser 2 Mo
const PAGE_BYTES = 2_000_000;

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return reply({ error: 'too-big' }, 413);
    return env.STORE.get(env.STORE.idFromName('life-os')).fetch(request);
  },
};

const digest = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Un seul espace par service : le premier appareil le réserve, les autres doivent présenter le même jeton. */
export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS items (k TEXT PRIMARY KEY, v TEXT NOT NULL, seq INTEGER NOT NULL)');
    this.sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS items_seq ON items (seq)');
  }

  meta(key) { return this.sql.exec('SELECT value FROM meta WHERE key = ?', key).toArray()[0]?.value ?? null; }
  setMeta(key, value) { this.sql.exec('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, String(value)); }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method === 'GET' && path === '/') return reply({ service: 'life-os-sync', version: 1, claimed: !!this.meta('owner') });
    if (request.method !== 'POST') return reply({ error: 'not-found' }, 404);
    const token = request.headers.get('authorization')?.match(/^Bearer ([\w-]{40,100})$/)?.[1];
    if (!token) return reply({ error: 'denied' }, 401);
    const who = await digest(token);
    let body;
    try { body = await request.json(); } catch { return reply({ error: 'bad-request' }, 400); }

    // À partir d'ici, plus aucune attente : deux appareils ne peuvent pas se mélanger.
    const owner = this.meta('owner');
    if (path === '/claim') {
      if (owner && owner !== who) return reply({ error: 'claimed' }, 409);
      if (!owner) { this.setMeta('owner', who); this.setMeta('space', crypto.randomUUID()); this.setMeta('n', 0); }
      return reply({ space: this.meta('space') });
    }
    if (!owner) return reply({ error: 'stopped' }, 410);
    if (owner !== who) return reply({ error: 'denied' }, 401);
    if (path === '/pull') return reply(this.pull(body));
    if (path === '/push') return this.push(body);
    if (path === '/erase') {
      this.ctx.storage.transactionSync(() => { this.sql.exec('DELETE FROM items'); this.sql.exec('DELETE FROM meta'); });
      return reply({ ok: true });
    }
    return reply({ error: 'not-found' }, 404);
  }

  /** Tout ce qui a changé depuis le repère donné, par pages. */
  pull({ since }) {
    const rows = [];
    let next = Number.isSafeInteger(since) && since > 0 ? since : 0;
    let size = 0;
    let more = false;
    for (const r of this.sql.exec('SELECT k, v, seq FROM items WHERE seq > ? ORDER BY seq LIMIT 1001', next)) {
      if (rows.length && (rows.length === 1000 || size + r.v.length > PAGE_BYTES)) { more = true; break; }
      rows.push(r);
      size += r.v.length;
      next = r.seq;
    }
    return { space: this.meta('space'), n: Number(this.meta('n')), rows, next, more };
  }

  /** N'écrit une ligne que si l'appareil en connaissait la dernière version ; sinon il doit d'abord relire. */
  push({ space, items }) {
    if (space !== this.meta('space')) return reply({ error: 'space' }, 409);
    if (!Array.isArray(items) || items.length > 1000 || items.some((i) => typeof i?.k !== 'string' || !/^[\w-]{20,60}$/.test(i.k) || typeof i.v !== 'string' || i.v.length > MAX_VALUE || !Number.isSafeInteger(i.b))) return reply({ error: 'bad-request' }, 400);
    const from = Number(this.meta('n'));
    const ok = [];
    const no = [];
    let n = from;
    this.ctx.storage.transactionSync(() => {
      for (const { k, v, b } of items) {
        const cur = this.sql.exec('SELECT seq FROM items WHERE k = ?', k).toArray()[0]?.seq ?? 0;
        if (cur > b) { no.push(k); continue; }
        n += 1;
        this.sql.exec('INSERT INTO items (k, v, seq) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v, seq = excluded.seq', k, v, n);
        ok.push([k, n]);
      }
      this.setMeta('n', n);
    });
    return reply({ ok, no, from, n });
  }
}
