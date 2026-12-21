import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import { exportAll, importAll, validateBackup, wipeAll } from '../src/db/backup';
import { loadDemo } from '../src/db/demo';
import { getVisited, setVisited } from '../src/db/repo';
import { COUNTRIES, COUNTRY, TOTAL, searchCountries, travelStats } from '../src/lib/countries';
import { MAP, MAP_COLS, MAP_ROWS } from '../src/lib/world-map';

const FR = { code: 'FR', name: 'France' };

describe('liste des pays', () => {
  it('compte 197 pays, sans doublon', () => {
    expect(TOTAL).toBe(197);
    expect(COUNTRY.size).toBe(COUNTRIES.length);
    const per = Object.values(travelStats(new Set()).byContinent).map((c) => c.total);
    expect(per).toEqual([46, 54, 48, 23, 12, 14]);
  });
  it('correspond exactement à la carte : chaque pays a au moins un pixel, et chaque pixel un pays', () => {
    const lines = MAP.trim().split('\n');
    expect(lines).toHaveLength(MAP_ROWS);
    const seen = new Set<string>();
    for (const l of lines) {
      let w = 0;
      for (const [, code, n] of l.matchAll(/([A-Z]{2}|-)(\d+)/g)) { w += +n; if (code !== '-') seen.add(code); }
      expect(w).toBeLessThanOrEqual(MAP_COLS);
    }
    expect([...seen].sort()).toEqual([...COUNTRY.keys()].sort());
  });
  it('se cherche sans accents ni tirets', () => {
    expect(searchCountries('cote d ivoire').map((c) => c.code)).toEqual(['CI']);
    expect(searchCountries('états unis').map((c) => c.code)).toEqual(['US']);
    expect(searchCountries('  ')).toHaveLength(COUNTRIES.length);
  });
});

describe('décompte', () => {
  it('compte les territoires à part, mais retient leur continent', () => {
    const s = travelStats(new Set(['FR', 'JP', 'GP', 'inconnu']));
    expect(s).toMatchObject({ countries: 2, territories: 1, continents: 3 });
    expect(s.byContinent.north.done).toBe(0);
  });
});

describe('pays visités en base', () => {
  beforeEach(async () => { await db.open(); await wipeAll(); });
  it('se cochent et se retirent sans toucher aux autres réglages', async () => {
    await db.settings.put({ key: 'prefs', value: { name: 'Test' } });
    await Promise.all([setVisited(FR, true), setVisited({ code: 'JP', name: 'Japon' }, true), setVisited(FR, true)]);
    expect(Object.keys(await getVisited()).sort()).toEqual(['FR', 'JP']);
    await setVisited(FR, false);
    expect(Object.keys(await getVisited())).toEqual(['JP']);
    expect((await db.settings.get('prefs'))?.value).toEqual({ name: 'Test' });
    expect((await db.history.toArray()).map((h) => `${h.label} ${h.action}`).sort()).toEqual(['France create', 'France delete', 'Japon create']);
  });
  it('suivent la sauvegarde et la restauration', async () => {
    await setVisited(FR, true);
    const before = await getVisited();
    const file = validateBackup(JSON.parse(JSON.stringify(await exportAll())));
    await wipeAll();
    expect(await getVisited()).toEqual({});
    await importAll(file);
    expect(await getVisited()).toEqual(before);
  });
  it('ne sont jamais remplacés par les données d\'exemple', async () => {
    await setVisited(FR, true);
    await loadDemo();
    expect(Object.keys(await getVisited())).toEqual(['FR']);
  });
});
