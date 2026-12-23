import { beforeEach, describe, expect, it } from 'vitest';
import { exportAll, importAll } from '../src/db/backup';
import { db } from '../src/db/db';
import { deleteDoc, getCovers, getDoc, getDocs, saveDoc, setCover } from '../src/db/repo';
import { faceOf, gapOf, shrink, spotOf } from '../src/lib/deck';
import { emptyDoc } from '../src/lib/docs';

describe('cartes des projets', () => {
  it('quelques cartes : une file avec un début et une fin', () => {
    expect([0, 1, 2].map((i) => gapOf(i, 0, 3))).toEqual([0, 1, 2]);
    expect(faceOf(-1.4, 3)).toBe(0);
    expect(faceOf(5, 3)).toBe(2);
  });

  it('à partir de cinq, la file tourne en boucle et une carte est invisible quand elle change de bout', () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => gapOf(i, 0, 6))).toEqual([0, 1, 2, -3, -2, -1]);
    expect(faceOf(-1, 6)).toBe(5);
    expect(faceOf(6, 6)).toBe(0);
    for (const n of [5, 6, 7, 12]) expect(spotOf(n / 2, n).opacity).toBe(0);
    expect(spotOf(0, 6)).toMatchObject({ x: 0, turn: -0, opacity: 1, dim: 0 });
  });

  it('réduit une photo sans la déformer ni l\'agrandir', () => {
    expect(shrink(4000, 3000, 1000)).toEqual([1000, 750]);
    expect(shrink(300, 200, 1000)).toEqual([300, 200]);
  });
});

describe('photos des projets', () => {
  beforeEach(async () => { await db.settings.clear(); await db.history.clear(); });

  it('sont à part du document, suivent la sauvegarde et partent avec lui', async () => {
    await saveDoc({ ...emptyDoc('a'), title: 'Projet A' });
    await saveDoc({ ...emptyDoc('b'), title: 'Projet B' });
    const before = await getDoc('a');
    await setCover('a', 'data:image/jpeg;base64,AAAA');
    expect(await getDoc('a')).toEqual(before);
    expect((await getDocs()).length).toBe(2);
    const file = await exportAll();
    await db.settings.clear();
    await importAll(JSON.parse(JSON.stringify(file)));
    expect(await getCovers()).toEqual({ a: 'data:image/jpeg;base64,AAAA' });
    await deleteDoc((await getDoc('a'))!);
    expect(await getCovers()).toEqual({});
    expect((await getDocs()).map((d) => d.id)).toEqual(['b']);
  });
});
