// @ts-expect-error : code du service, en JavaScript sans types
import * as code from '../worker/src/index.js';

// Le vrai code du service, avec la base SQLite de Node à la place de celle de Cloudflare.
type Sql = { exec: (q: string, ...p: unknown[]) => Iterable<unknown> & { toArray: () => unknown[] } };

export async function cloud() {
  const { DatabaseSync } = (globalThis as unknown as { process: { getBuiltinModule: (n: string) => unknown } }).process.getBuiltinModule('node:sqlite') as { DatabaseSync: new (f: string) => { exec: (q: string) => void; prepare: (q: string) => { all: (...p: unknown[]) => unknown[] } } };
  const mem = new DatabaseSync(':memory:');
  const sql: Sql = { exec: (q, ...p) => { const rows = mem.prepare(q).all(...p); return Object.assign(rows, { toArray: () => rows }) as never; } };
  const storage = { sql, transactionSync: (f: () => void) => { mem.exec('BEGIN'); try { f(); mem.exec('COMMIT'); } catch (e) { mem.exec('ROLLBACK'); throw e; } } };
  const worker = code as unknown as { default: { fetch: (r: Request, env: unknown) => Promise<Response> }; Store: new (ctx: unknown, env: unknown) => { fetch: (r: Request) => Promise<Response> } };
  const store = new worker.Store({ storage }, {});
  const env = { STORE: { idFromName: (n: string) => n, get: () => store } };
  const seen: string[] = [];
  const net = { up: true, before: null as null | ((path: string) => Promise<void> | void) };
  const send = (async (url: string, init?: RequestInit) => {
    if (!net.up) throw new TypeError('coupure');
    await net.before?.(new URL(url).pathname);
    if (init?.body) seen.push(String(init.body));
    return worker.default.fetch(new Request(url, init), env);
  }) as unknown as typeof fetch;
  return { send, net, seen, rows: () => mem.prepare('SELECT k, v, seq FROM items').all() as { k: string; v: string; seq: number }[] };
}
