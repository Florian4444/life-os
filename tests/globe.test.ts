import { describe, expect, it } from 'vitest';
import { COUNTRIES } from '../src/lib/countries';
import { fromMap, homeView, landDots, pick, spin, toMap, toVec, turn } from '../src/lib/globe';
import { SHAPES, at, center } from '../src/components/WorldMap';

const where = (lon: number, lat: number) => { const [x, y] = toMap(lon, lat); return at(Math.floor(x), Math.floor(y)); };

describe('globe', () => {
  it('retrouve le bon pays à partir de ses coordonnées', () => {
    for (const [code, lon, lat] of [['FR', 2.35, 47], ['BR', -52, -10], ['AU', 134, -25], ['JP', 138.5, 36.2], ['CA', -105, 58], ['ZA', 24, -30], ['RU', 100, 62], ['EG', 30, 26], ['NZ', 170.5, -44], ['IS', -18.5, 65]] as const) expect(where(lon, lat)).toBe(code);
    expect(where(-30, 30)).toBeNull();
  });

  it('passe de la carte à la sphère et revient au même point', () => {
    for (const [x, y] of [[240, 100], [60, 60], [420, 190], [255, 12]]) { const [a, b] = toMap(...fromMap(x, y)); expect(a).toBeCloseTo(x, 3); expect(b).toBeCloseTo(y, 3); }
  });

  it('le pays sous le pointeur est celui qui est dessiné à cet endroit', () => {
    const v = { lon: 40, lat: 25, zoom: 1 };
    for (const [lon, lat] of [[2, 47], [78, 22], [30, -20]]) {
      const [x, y, z] = spin(v)(...toVec(lon, lat));
      expect(z).toBeGreaterThan(0);
      const [a, b] = pick(v, x, y)!;
      expect(a).toBeCloseTo(lon, 5);
      expect(b).toBeCloseTo(lat, 5);
    }
    expect(pick(v, 0.9, 0.9)).toBeNull();
    expect(turn(170, -170)).toBe(20);
  });

  it('chaque pays a au moins un point, même au plus grossier', () => {
    const centers = new Map([...SHAPES.keys()].map((c) => [c, fromMap(...center(c))]));
    const seen = new Set(landDots(1.7, at, centers).code);
    expect(COUNTRIES.filter((c) => !seen.has(c.code)).map((c) => c.code)).toEqual([]);
  });

  it('s\'ouvre face aux pays visités', () => {
    expect(homeView([])).toEqual({ lon: 12, lat: 22, zoom: 1 });
    expect(homeView([[138, 36], [127, 37]]).lon).toBeCloseTo(132.5, 0);
  });
});
