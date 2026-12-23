import { MAP_COLS, MAP_ROWS } from './world-map';

// Globe : passage de la carte en pixels (projection Natural Earth, centrée sur 11° est) à la sphère, et retour.

const RAD = Math.PI / 180;
const CENTER = 11;
const K = MAP_COLS / (2 * Math.PI * 0.8707);
const wide = (p: number) => { const a = p * p; const b = a * a; return 0.8707 - 0.131979 * a + b * (-0.013791 + b * (0.003971 * a - 0.001529 * b)); };
const high = (p: number) => { const a = p * p; const b = a * a; return p * (1.007226 + a * (0.015085 + b * (-0.044475 + 0.028874 * a - 0.005916 * b))); };
const TOP = Math.floor(K * (high(Math.PI / 2) - high(83.7 * RAD))); // première ligne de la carte, comme dans scripts/build-world.mjs
const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

/** Position sur la carte en pixels d'un point de la Terre, en degrés. */
export function toMap(lon: number, lat: number): [number, number] {
  const p = lat * RAD;
  return [MAP_COLS / 2 + K * wrap(lon - CENTER) * RAD * wide(p), K * (high(Math.PI / 2) - high(p)) - TOP];
}
/** L'inverse : longitude et latitude d'un point de la carte. */
export function fromMap(x: number, y: number): [number, number] {
  const target = high(Math.PI / 2) - (y + TOP) / K;
  let [lo, hi] = [-Math.PI / 2, Math.PI / 2];
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (high(m) < target) lo = m; else hi = m; }
  return [wrap(CENTER + (x - MAP_COLS / 2) / (K * wide(lo)) / RAD), lo / RAD];
}

export type Vec = [number, number, number];
export const toVec = (lon: number, lat: number): Vec => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];

export interface Dots { xyz: Float32Array; code: string[] }

/** Points régulièrement espacés sur les terres, `step` degrés entre deux ; chaque pays en a au moins un. */
export function landDots(step: number, at: (x: number, y: number) => string | null, centers: Map<string, [number, number]>): Dots {
  const xyz: number[] = [];
  const code: string[] = [];
  const add = (c: string, lon: number, lat: number) => { xyz.push(...toVec(lon, lat)); code.push(c); };
  for (let lat = 90 - step / 2; lat > -60; lat -= step) {
    const n = Math.max(1, Math.round((360 / step) * Math.cos(lat * RAD)));
    for (let i = 0; i < n; i++) {
      const lon = ((i + 0.5) / n) * 360 - 180;
      const [x, y] = toMap(lon, lat);
      const c = y >= 0 && y < MAP_ROWS ? at(Math.floor(x), Math.floor(y)) : null;
      if (c) add(c, lon, lat);
    }
  }
  const seen = new Set(code);
  for (const [c, [lon, lat]] of centers) if (!seen.has(c)) add(c, lon, lat);
  return { xyz: Float32Array.from(xyz), code };
}

export interface View { lon: number; lat: number; zoom: number }

/** Rotation de la sphère : rend x (droite), y (haut), z (vers soi), pour un rayon de 1. */
export function spin(v: View): (x: number, y: number, z: number) => Vec {
  const [sl, cl, sp, cp] = [Math.sin(v.lon * RAD), Math.cos(v.lon * RAD), Math.sin(v.lat * RAD), Math.cos(v.lat * RAD)];
  return (x, y, z) => { const a = x * cl - z * sl; const b = x * sl + z * cl; return [a, y * cp - b * sp, y * sp + b * cp]; };
}
/** Point de la Terre situé sous un point du disque visible (rayon 1), ou null en dehors. */
export function pick(v: View, x: number, y: number): [number, number] | null {
  const r = x * x + y * y;
  if (r > 1) return null;
  const z = Math.sqrt(1 - r);
  const [sp, cp] = [Math.sin(v.lat * RAD), Math.cos(v.lat * RAD)];
  const [b, h] = [z * cp - y * sp, y * cp + z * sp];
  return [wrap(v.lon + Math.atan2(x, b) / RAD), Math.asin(Math.max(-1, Math.min(1, h))) / RAD];
}
/** Point de vue de départ : au milieu des pays visités, ou sur l'Europe et l'Afrique. */
export function homeView(points: [number, number][]): View {
  const sum = points.map(([a, b]) => toVec(a, b)).reduce<Vec>((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]);
  const n = Math.hypot(...sum);
  if (n < 0.2 * Math.max(1, points.length)) return { lon: 12, lat: 22, zoom: 1 };
  return { lon: Math.atan2(sum[0], sum[2]) / RAD, lat: Math.max(-35, Math.min(35, Math.asin(sum[1] / n) / RAD * 0.7)), zoom: 1 };
}
/** Écart de longitude par le chemin le plus court. */
export const turn = (from: number, to: number): number => wrap(to - from);
