// Génère src/lib/world-map.ts : la carte du monde en pixels, à partir des frontières Natural Earth (domaine public).
// Hors de la construction du site ; à relancer seulement pour changer la finesse ou les frontières :
//   npm i --no-save world-atlas@2 topojson-client@3 d3-geo@3 i18n-iso-countries@7
//   node scripts/build-world.mjs [colonnes]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const require = createRequire(resolve(process.cwd(), 'package.json'));
const { feature } = require('topojson-client');
const { geoNaturalEarth1, geoPath, geoCentroid, geoArea } = require('d3-geo');
const iso = require('i18n-iso-countries');
const topo = require('world-atlas/countries-10m.json');

const COLS = Number(process.argv[2] ?? 480);
const OUT = process.argv[3] ?? 'src/lib/world-map.ts';
const SUB = 5; // sous-échantillonnage : 25 points par pixel
const [NORTH, SOUTH] = [83.7, -56.2]; // l'Antarctique n'est pas dessiné

// Entités sans code ISO, rattachées à l'État auquel l'ONU les reconnaît. Le reste (récifs, bases…) est ignoré.
const BY_NAME = { Kosovo: 'XK', Somaliland: 'SO', 'N. Cyprus': 'CY', 'Cyprus U.N. Buffer Zone': 'CY', Baikonur: 'KZ', 'Siachen Glacier': 'IN' };
const SKIP = new Set(['AQ', 'IO', 'GS', 'HM', 'TF', 'UM', 'NF', 'PN']); // inhabités ou presque
// Outre-mer français à part, et Crimée rattachée à l'Ukraine : [code d'origine, code voulu, ouest, sud, est, nord].
const SPLIT = [
  ['FR', 'GF', -55, 2, -51, 6], ['FR', 'GP', -62, 15.7, -60.9, 16.6], ['FR', 'MQ', -61.3, 14.3, -60.7, 15],
  ['FR', 'RE', 55, -21.5, 56, -20.7], ['FR', 'YT', 44.9, -13.1, 45.4, -12.5], ['RU', 'UA', 32.4, 44.3, 36.7, 46.3],
];

const shapes = new Map(); // code → liste de polygones
for (const f of feature(topo, topo.objects.countries).features) {
  const base = iso.numericToAlpha2(f.id) ?? BY_NAME[f.properties.name];
  if (!base || SKIP.has(base)) continue;
  for (const poly of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) {
    // Quelques atolls sont décrits à l'envers dans la source : ils couvriraient toute la planète.
    if (geoArea({ type: 'Polygon', coordinates: poly }) > 2 * Math.PI) poly.forEach((ring) => ring.reverse());
    const xs = poly[0].map((p) => p[0]);
    const ys = poly[0].map((p) => p[1]);
    const inBox = ([from, , w, s, e, n]) => from === base && Math.min(...xs) >= w && Math.max(...xs) <= e && Math.min(...ys) >= s && Math.max(...ys) <= n;
    const code = SPLIT.find(inBox)?.[1] ?? base;
    shapes.set(code, [...(shapes.get(code) ?? []), poly]);
  }
}

// Projection centrée pour que la coupure passe dans le détroit de Béring, sans couper la Russie.
const projection = geoNaturalEarth1().rotate([-11, 0]).fitWidth(COLS, { type: 'Sphere' });
const top = Math.floor(projection([11, NORTH])[1]);
const ROWS = Math.ceil(projection([11, SOUTH])[1]) - top;

/** Nombre de points de chaque pixel situés dans le pays. */
function coverage(polys) {
  const rings = [];
  const ctx = {
    beginPath() {}, arc() {}, closePath() {},
    moveTo(x, y) { rings.push([[x, y]]); }, lineTo(x, y) { rings[rings.length - 1].push([x, y]); },
  };
  geoPath(projection, ctx)({ type: 'MultiPolygon', coordinates: polys });
  const out = new Map();
  const lines = new Map();
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const [[x1, y1], [x2, y2]] = [r[i], r[(i + 1) % r.length]];
    if (y1 === y2) continue;
    const [lo, hi] = [Math.min(y1, y2), Math.max(y1, y2)];
    for (let s = Math.ceil(lo * SUB - 0.5); (s + 0.5) / SUB < hi; s++) {
      const y = (s + 0.5) / SUB;
      if (!lines.has(s)) lines.set(s, []);
      lines.get(s).push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
    }
  }
  for (const [s, xs] of lines) {
    const row = Math.floor(s / SUB) - top;
    if (row < 0 || row >= ROWS) continue;
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let c = Math.ceil(xs[i] * SUB - 0.5); (c + 0.5) / SUB < xs[i + 1]; c++) {
      const k = row * COLS + Math.floor(c / SUB);
      out.set(k, (out.get(k) ?? 0) + 1);
    }
  }
  return out;
}

const grid = new Array(ROWS * COLS).fill(null);
const best = new Map();
const land = new Map();
for (const [code, polys] of shapes) for (const [k, n] of coverage(polys)) {
  land.set(k, (land.get(k) ?? 0) + n);
  if (n > (best.get(k)?.n ?? 0)) best.set(k, { code, n });
}
for (const [k, b] of best) if (land.get(k) >= SUB * SUB * 0.42) grid[k] = b.code;

// Sahara occidental : la source le donne en partie au Maroc ; il suit ici la frontière reconnue par l'ONU (27° 40' N).
for (let k = 0; k < grid.length; k++) {
  if (grid[k] === 'MA' && projection.invert([(k % COLS) + 0.5, Math.floor(k / COLS) + top + 0.5])[1] < 27.67) grid[k] = 'EH';
}

// Un pays trop petit pour un pixel en reçoit un quand même, au plus près de sa vraie place, en mer si possible.
const size = (c) => grid.reduce((n, g) => n + (g === c ? 1 : 0), 0);
const tiny = [...shapes.keys()].filter((c) => size(c) === 0);
const taken = new Set();
for (const code of tiny) {
  const [x, y] = projection(geoCentroid({ type: 'MultiPolygon', coordinates: shapes.get(code) }));
  let pick = null;
  for (let r = Math.floor(y) - 4; r <= y + 4; r++) for (let c = Math.floor(x) - 4; c <= x + 4; c++) {
    const k = (r - top) * COLS + c;
    if (r - top < 0 || r - top >= ROWS || taken.has(k)) continue;
    if (grid[k] && size(grid[k]) < 6) continue;
    const d = Math.hypot(c + 0.5 - x, r + 0.5 - y) + (grid[k] ? 0.6 : 0);
    if (!pick || d < pick.d) pick = { k, d };
  }
  grid[pick.k] = code;
  taken.add(pick.k);
  if (pick.d > 2) console.warn(code, 'décalé de', pick.d.toFixed(1), 'pixels');
}

const rows = [];
for (let r = 0; r < ROWS; r++) {
  let s = '';
  for (let c = 0; c < COLS;) {
    const v = grid[r * COLS + c];
    let n = 1;
    while (c + n < COLS && grid[r * COLS + c + n] === v) n++;
    if (v || c + n < COLS) s += `${v ?? '-'}${n}`;
    c += n;
  }
  rows.push(s);
}
while (!rows[0]) rows.shift();
while (!rows[rows.length - 1]) rows.pop();
writeFileSync(OUT, `// Fichier généré par scripts/build-world.mjs : ne pas modifier à la main.
// Frontières Natural Earth (domaine public). Une ligne de pixels par ligne : code du pays puis nombre de pixels, « - » pour la mer.
export const MAP_COLS = ${COLS};
export const MAP_ROWS = ${rows.length};
export const MAP: string = \`
${rows.join('\n')}
\`;
`);
console.log(COLS, 'x', ROWS, '·', shapes.size, 'entités ·', grid.filter(Boolean).length, 'pixels ·', tiny.length, 'minuscules :', tiny.join());
