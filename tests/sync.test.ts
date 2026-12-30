import { beforeEach, describe, expect, it } from 'vitest';
import { LifeDB } from '../src/db/db';
import type { Goal, JournalEntry, Task } from '../src/db/schema';
import type { Doc } from '../src/lib/docs';
import { DEFAULT_PREFS } from '../src/lib/settings';
import { deriveKeys, nameOf, newCode, open, readCode, seal, type Keys } from '../src/sync/crypto';
import { connect, readAll, readUrl, request, syncOnce, type Report } from '../src/sync/engine';
import { canon, merge } from '../src/sync/merge';
import { SyncDB, forget, getLink } from '../src/sync/store';
import { cloud } from './cloud-stub';

const URL_ = 'https://essai.exemple.workers.dev';
let n = 0;
let net: Awaited<ReturnType<typeof cloud>>;
let code: string;

async function device(fresh = false, withCode = code) {
  n += 1;
  const db = new LifeDB(`appareil-${n}`);
  const sync = new SyncDB(`suivi-${n}`);
  const keys: Keys = await deriveKeys(withCode);
  const link = () => connect({ sync, url: URL_, code: withCode, fresh, send: net.send });
  const go = (o: { canApply?: () => boolean; allowLoss?: boolean; compare?: boolean } = {}): Promise<Report> =>
    syncOnce({ db, sync, keys, call: (p, b) => request(URL_, p, keys.token, b, net.send), ...o });
  const all = async () => Object.fromEntries([...(await readAll(db))].sort(([a], [b]) => (a < b ? -1 : 1)));
  return { db, sync, link, go, all, keys };
}
type Dev = Awaited<ReturnType<typeof device>>;
const task = (id: string, p: Partial<Task> = {}): Task => ({ id, title: id, kind: 'task', date: '2026-12-01', start: null, duration: 30, priority: 'medium', area: 'personal', done: false, order: 0, createdAt: 1, updatedAt: 1, ...p });
const page = (content: string, updatedAt: number): JournalEntry => ({ date: '2026-12-01', content, wins: '', lessons: '', gratitude: '', tomorrow: '', updatedAt });
const doc = (d: Partial<Doc>): Doc => ({ id: 'd', title: 'Projet', blocks: [], createdAt: 1, updatedAt: 1, ...d });
const putDoc = (d: Dev, v: Doc) => d.db.settings.put({ key: 'doc:d', value: v });
const getDoc = async (d: Dev) => (await d.db.settings.get('doc:d'))!.value as Doc;
const settle = async (...d: Dev[]) => { for (let i = 0; i < 3; i++) for (const x of d) await x.go(); };

let phone: Dev;
let pc: Dev;
beforeEach(async () => {
  net = await cloud();
  code = newCode();
  phone = await device(true);
  pc = await device();
  await phone.link();
  await pc.link();
});

describe('fusion', () => {
  it('garde ce qui n\'a changé que d\'un côté', () => {
    expect(merge({ a: 1, b: 1, c: 1 }, { a: 2, b: 1, c: 1 }, { a: 1, b: 3 }, 'mine')).toEqual({ a: 2, b: 3 });
    expect(merge(undefined, { FR: 1 }, { IT: 2 }, 'mine')).toEqual({ FR: 1, IT: 2 });
  });
  it('réunit les éléments ajoutés de chaque côté, dans l\'ordre', () => {
    const l = (...ids: string[]) => ids.map((id) => ({ id }));
    expect(merge(l('a', 'b'), l('a', 'x', 'b'), l('a', 'b', 'y'), 'mine')).toEqual(l('a', 'x', 'b', 'y'));
    expect(merge(l('a', 'b', 'c'), l('a', 'c'), l('a', 'b', 'c', 'd'), 'theirs')).toEqual(l('a', 'c', 'd'));
  });
  it('ne perd pas un texte écrit des deux côtés', () => {
    expect(merge('Bonjour', 'Bonjour toi', 'Bonjour vous', 'mine')).toBe('Bonjour vous toi');
    const [a, b] = ['Une longue phrase écrite le matin sur le téléphone, avec des détails.', 'Une autre longue phrase écrite le soir sur l\'ordinateur, sans rapport.'];
    expect(merge('', a, b, 'mine')).toBe(`${b}\n\n${a}`);
    expect(merge('08:00', '07:30', '09:00', 'mine')).toBe('07:30');
    expect(merge(undefined, `data:${a}`, `data:${b}`, 'theirs')).toBe(`data:${b}`);
  });
  it('compare les contenus sans tenir compte de l\'ordre des champs', () => {
    expect(canon({ b: 1, a: [undefined, { d: 1, c: undefined }] })).toBe(canon({ a: [null, { d: 1 }], b: 1 }));
  });
});

describe('chiffrement', () => {
  it('relit un code recopié à la main', () => {
    expect(readCode(` ${code.toLowerCase().replace(/-/g, ' ')} `)).toBe(code);
    expect(readCode('OIL0-1234-1234-1234-1234-1234')).toBe('0110-1234-1234-1234-1234-1234');
    expect(readCode('ABCD')).toBeNull();
  });
  it('un contenu ne s\'ouvre ni avec un autre code, ni sous un autre nom', async () => {
    const [k, other] = [await deriveKeys(code), await deriveKeys(newCode())];
    const s = await seal(k, 'x', { a: 'é' });
    expect(await open(k, 'x', s)).toEqual({ a: 'é' });
    await expect(open(other, 'x', s)).rejects.toThrow();
    await expect(open(k, 'y', s)).rejects.toThrow();
    expect(await nameOf(k, 'journal\n2026-12-01')).not.toBe(await nameOf(other, 'journal\n2026-12-01'));
  });
  it('le service ne voit ni les textes, ni les noms, ni le code', async () => {
    await phone.db.journal.put(page('Secret du jour', 5));
    await phone.go();
    const wire = net.seen.join() + JSON.stringify(net.rows());
    for (const s of ['Secret', 'journal', '2026-12-01', code, code.replace(/-/g, '')]) expect(wire).not.toContain(s);
    expect(net.rows()).toHaveLength(1);
  });
  it('n\'accepte qu\'une adresse du service', () => {
    expect(readUrl(' https://Life-os-sync.moi.workers.dev/ ')).toBe('https://life-os-sync.moi.workers.dev');
    expect(readUrl('https://workers.dev.exemple.com')).toBeNull();
    expect(readUrl('exemple.com/a.workers.dev')).toBeNull();
  });
});

describe('deux appareils', () => {
  it('la première fois, réunit tout sans rien supprimer', async () => {
    await phone.db.tasks.bulkPut([task('tel'), task('commun', { title: 'ancien', updatedAt: 1 })]);
    await phone.db.settings.bulkPut([{ key: 'travel', value: { visited: { FR: 1, IT: 1 } } }, { key: 'prefs', value: { ...DEFAULT_PREFS, name: 'Alex', theme: 'light', onboarded: true } }]);
    await phone.db.history.add({ at: 1, entity: 'task', action: 'create', label: 'tel' });
    await pc.db.tasks.bulkPut([task('pc'), task('commun', { title: 'récent', updatedAt: 9 })]);
    await pc.db.settings.bulkPut([{ key: 'travel', value: { visited: { FR: 2, JP: 2 } } }, { key: 'prefs', value: { ...DEFAULT_PREFS, name: '', onboarded: true, lock: { enabled: true, hash: 'h', salt: 's', autoLockMin: 5 } } }]);
    await pc.db.history.add({ at: 2, entity: 'task', action: 'create', label: 'pc' });
    await settle(phone, pc);
    expect(await phone.all()).toEqual(await pc.all());
    expect((await pc.db.tasks.toArray()).map((t) => t.title).sort()).toEqual(['pc', 'récent', 'tel']);
    expect(Object.keys(((await phone.db.settings.get('travel'))!.value as { visited: object }).visited).sort()).toEqual(['FR', 'IT', 'JP']);
    expect(await phone.db.history.count()).toBe(2);
    const [a, b] = [(await phone.db.settings.get('prefs'))!.value, (await pc.db.settings.get('prefs'))!.value] as (typeof DEFAULT_PREFS)[];
    expect([a.name, b.name, a.theme, b.theme]).toEqual(['Alex', 'Alex', 'light', 'dark']);
    expect(a.lock.enabled).toBe(false);
    expect(b.lock.hash).toBe('h'); // le code de verrouillage reste sur son appareil
  });

  it('transmet ajout, modification et suppression', async () => {
    await phone.db.tasks.bulkPut([task('a'), task('b')]);
    await settle(phone, pc);
    await pc.db.tasks.update('a', { title: 'changé', updatedAt: 5 });
    await pc.db.tasks.delete('b');
    await settle(pc, phone);
    expect(await phone.db.tasks.toArray()).toEqual([task('a', { title: 'changé', updatedAt: 5 })]);
    const calls = net.seen.length;
    expect((await phone.go()).touched).toEqual([]);
    expect(net.seen.length).toBe(calls + 1); // rien à dire : une seule lecture
  });

  it('modifiés hors ligne des deux côtés : les deux modifications restent', async () => {
    await phone.db.journal.put(page('Matin', 1));
    await putDoc(phone, doc({ blocks: [{ id: 't', type: 'table', cols: ['A', 'B'], rows: [['1', '2'], ['3', '4']] }, { id: 'x', type: 'text', text: 'Début' }] }));
    await settle(phone, pc);
    await phone.db.journal.put({ ...page('Matin au parc', 10), wins: 'Sport' });
    await pc.db.journal.put({ ...page('Matin en ville', 20), lessons: 'Dormir' });
    const d = await getDoc(phone);
    await putDoc(phone, { ...d, blocks: [{ ...d.blocks[0], rows: [['UN', '2'], ['3', '4']] } as never, d.blocks[1], { id: 'p', type: 'text', text: 'Du téléphone' }], updatedAt: 10 });
    await putDoc(pc, { ...d, title: 'Projet A', blocks: [{ ...d.blocks[0], rows: [['1', '2'], ['3', 'QUATRE']] } as never, { id: 'q', type: 'text', text: 'Du PC' }, d.blocks[1]], updatedAt: 20 });
    await settle(phone, pc);
    expect(await phone.all()).toEqual(await pc.all());
    const j = (await pc.db.journal.get('2026-12-01'))!;
    expect(j.content).toContain('au parc');
    expect(j.content).toContain('en ville');
    expect([j.wins, j.lessons]).toEqual(['Sport', 'Dormir']);
    const m = await getDoc(phone);
    expect(m.title).toBe('Projet A');
    expect(m.blocks.map((b) => b.id)).toEqual(['t', 'q', 'x', 'p']);
    expect(m.blocks[0]).toMatchObject({ rows: [['UN', '2'], ['3', 'QUATRE']] });
  });

  it('supprimé d\'un côté, modifié de l\'autre : gardé', async () => {
    await phone.db.tasks.bulkPut([task('a'), task('b')]);
    await settle(phone, pc);
    await phone.db.tasks.bulkDelete(['a', 'b']);
    await pc.db.tasks.update('a', { title: 'encore utile', updatedAt: 9 });
    await settle(phone, pc);
    for (const d of [phone, pc]) expect((await d.db.tasks.toArray()).map((t) => t.title)).toEqual(['encore utile']);
  });

  it('les deux envoient au même instant : le second relit avant d\'écrire', async () => {
    const goal = { id: 'g', title: 'But', steps: [], manualProgress: 0, updatedAt: 1 } as unknown as Goal;
    await phone.db.goals.put(goal);
    await settle(phone, pc);
    await phone.db.goals.update('g', { manualProgress: 40, updatedAt: 5 });
    await pc.db.goals.update('g', { title: 'But précis', updatedAt: 6 });
    let once = true;
    net.net.before = async (p) => { if (p === '/push' && once) { once = false; await pc.go(); } };
    await phone.go();
    net.net.before = null;
    await settle(pc, phone);
    for (const d of [phone, pc]) expect(await d.db.goals.get('g')).toMatchObject({ title: 'But précis', manualProgress: 40 });
  });

  it('coupure à n\'importe quel moment : tout finit par arriver, une seule fois', async () => {
    for (let i = 0; i < 40; i++) await phone.db.tasks.put(task(`t${i}`));
    await phone.db.history.add({ at: 7, entity: 'data', action: 'import', label: 'x' });
    await pc.db.tasks.put(task('local'));
    for (const [d, stop] of [[phone, '/push'], [pc, '/push'], [pc, '/pull']] as const) {
      net.net.before = (p) => { if (p === stop) throw new TypeError('coupure'); };
      await expect(d.go()).rejects.toMatchObject({ code: 'offline' });
      net.net.before = null;
    }
    // Réponse perdue : le service a écrit, mais l'appareil ne le sait pas.
    const real = net.send;
    const keys = phone.keys;
    await expect(syncOnce({ db: phone.db, sync: phone.sync, keys, call: async (p, b) => { const r = await request(URL_, p, keys.token, b, real); if (p === '/push') throw new Error('perdu'); return r; } })).rejects.toThrow('perdu');
    await settle(phone, pc);
    expect(await phone.all()).toEqual(await pc.all());
    expect([await pc.db.tasks.count(), await pc.db.history.count()]).toEqual([41, 1]);
  });

  it('attend la fin d\'une saisie avant de modifier l\'écran', async () => {
    await phone.db.tasks.put(task('a'));
    await phone.go();
    expect((await pc.go({ canApply: () => false })).state).toBe('held');
    expect(await pc.db.tasks.count()).toBe(0);
    await pc.go({ canApply: () => true });
    expect(await pc.db.tasks.count()).toBe(1);
  });

  it('un appareil vidé par accident ne vide pas les autres', async () => {
    for (let i = 0; i < 20; i++) await phone.db.tasks.put(task(`t${i}`));
    await settle(phone, pc);
    await phone.db.tasks.clear();
    expect((await phone.go()).state).toBe('lost');
    expect(await getLink(phone.sync)).toMatchObject({ issue: 'lost', count: 20 });
    await pc.go();
    expect(await pc.db.tasks.count()).toBe(20);
    // Tout reprendre
    await phone.sync.base.clear();
    await phone.sync.link.update('link', { since: 0, issue: null });
    await phone.go();
    expect(await phone.db.tasks.count()).toBe(20);
    // Ou confirmer
    await phone.db.tasks.clear();
    await phone.go({ allowLoss: true });
    await pc.go();
    expect(await pc.db.tasks.count()).toBe(0);
  });

  it('se détacher ne supprime rien, et on peut se relier ensuite', async () => {
    await phone.db.tasks.put(task('a'));
    await settle(phone, pc);
    await forget(pc.sync);
    await pc.db.tasks.put(task('b'));
    expect((await pc.go()).state).toBe('done');
    expect(await pc.db.tasks.count()).toBe(2);
    await pc.link();
    await settle(pc, phone);
    expect(await phone.db.tasks.count()).toBe(2);
  });

  it('copie en ligne effacée puis recréée : rien n\'est supprimé ici', async () => {
    await phone.db.tasks.put(task('a'));
    await settle(phone, pc);
    await request(URL_, '/erase', phone.keys.token, {}, net.send);
    expect(net.rows()).toHaveLength(0);
    await expect(pc.go()).rejects.toMatchObject({ code: 'stopped' });
    await request(URL_, '/claim', phone.keys.token, {}, net.send);
    await settle(pc, phone);
    expect([await pc.db.tasks.count(), await phone.db.tasks.count(), net.rows().length]).toEqual([1, 1, 1]);
  });

  it('refuse un autre code, et ne se laisse pas réserver deux fois', async () => {
    const thief = await device(false, newCode());
    await expect(thief.link()).rejects.toMatchObject({ code: 'denied' });
    await expect((await device(true, newCode())).link()).rejects.toMatchObject({ code: 'claimed' });
    const r = await net.send(`${URL_}/pull`, { method: 'POST', body: '{}' });
    expect(r.status).toBe(401);
  });

  it('au hasard : trois appareils, beaucoup de changements, tous finissent identiques et rien d\'ajouté ne se perd', async () => {
    const tab = await device();
    await tab.link();
    const devs = [phone, pc, tab];
    let seed = 12345;
    const r = (k: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); };
    const added = new Set<string>();
    const dropped = new Set<string>();
    for (let i = 0; i < 160; i++) {
      const d = devs[r(3)];
      const what = r(10);
      const list = await d.db.notes.toArray();
      if (what < 4) { const id = `n${i}`; added.add(id); await d.db.notes.put({ id, kind: 'note', title: `T${i}`, body: '', tags: [], pinned: false, createdAt: i, updatedAt: i }); }
      else if (what < 7 && list.length) { const o = list[r(list.length)]; await d.db.notes.put({ ...o, body: `${o.body}<${i}>`, updatedAt: i }); }
      else if (what === 7 && list.length) { const o = list[r(list.length)]; dropped.add(o.id); await d.db.notes.delete(o.id); }
      else await d.go({ allowLoss: true });
    }
    for (let i = 0; i < 4; i++) for (const d of devs) await d.go({ allowLoss: true });
    const [a, b, c] = await Promise.all(devs.map((d) => d.all()));
    expect(a).toEqual(b);
    expect(b).toEqual(c);
    const left = new Set((await phone.db.notes.toArray()).map((x) => x.id));
    expect([...added].filter((id) => !dropped.has(id) && !left.has(id))).toEqual([]);
  });

  it('envoie aussi beaucoup de données, photos comprises', async () => {
    const photo = `data:image/jpeg;base64,${'A'.repeat(300000)}`;
    for (let i = 0; i < 12; i++) await phone.db.settings.put({ key: `cover:${i}`, value: photo + i });
    await phone.db.tasks.bulkPut(Array.from({ length: 1500 }, (_, i) => task(`t${i}`)));
    await phone.db.settings.put({ key: 'doc:enorme', value: 'é'.repeat(900_000) });
    expect((await phone.go()).skipped).toBe(1); // signalé, pas perdu
    await pc.go();
    expect([await pc.db.tasks.count(), await pc.db.settings.count()]).toEqual([1500, 12]);
  });
});
