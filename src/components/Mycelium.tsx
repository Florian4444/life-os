import { myceliumSteps } from '../lib/mycelium';

// Réseau souterrain du thème Sapin : un tronc, huit branches. Il s'illumine du bas vers le haut,
// nœud puis lien, à mesure que les tâches et les habitudes du jour sont terminées.

/** x, y et nœud parent. */
const NODES: [number, number, number][] = [
  [291, 306, -1], [239, 248, 0], [332, 240, 0], [192, 196, 1], [277, 178, 1], [385, 188, 2], [221, 112, 3], [327, 100, 4], [415, 96, 5],
];

const link = ([ax, ay]: number[], [bx, by]: number[]) => `M${ax} ${ay}C${ax} ${(ay + by) / 2} ${bx} ${(ay + by) / 2} ${bx} ${by}`;

// Filaments : tirage fixe, le dessin est le même à chaque affichage.
const { hairs, tips } = (() => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let d = '';
  const ends: [number, number][] = [];
  for (const [x, y] of NODES) {
    for (let k = 0; k < 7; k++) {
      const a = k * 0.9 + rnd();
      const l = 34 + rnd() * 52;
      const [ex, ey] = [Math.round(x + l * Math.cos(a)), Math.round(y + l * Math.sin(a))];
      if (ex < 172) continue; // le texte de la carte reste dégagé
      d += `M${x} ${y}Q${Math.round(x + l * 0.5 * Math.cos(a + 0.5))} ${Math.round(y + l * 0.5 * Math.sin(a + 0.5))} ${ex} ${ey}`;
      ends.push([ex, ey]);
    }
  }
  return { hairs: d, tips: ends };
})();

export function Mycelium({ done, total }: { done: number; total: number }) {
  // Étape 0 : premier nœud ; puis, pour chaque nœud suivant, son lien (impair) et lui-même (pair).
  const lit = myceliumSteps(done, total, NODES.length * 2 - 1);
  const on = (step: number) => (step < lit ? 'glow on' : 'glow');
  return (
    <svg className="mycelium" viewBox="160 0 280 340" preserveAspectRatio="xMaxYMax meet" aria-hidden>
      <path className="hairs" d={hairs} />
      {tips.map(([x, y], i) => <circle key={i} className="tip" cx={x} cy={y} r="2.5" />)}
      {NODES.slice(1).map((n, i) => (
        <g key={i}>
          <path className="vein" d={link(NODES[n[2]], n)} />
          <path className={`vein ${on(2 * i + 1)}`} d={link(NODES[n[2]], n)} />
        </g>
      ))}
      {NODES.map(([x, y], i) => (
        <g key={i}>
          <circle className="knot" cx={x} cy={y} r="12" />
          <g className={on(2 * i)}>
            <circle className="halo" cx={x} cy={y} r="26" />
            <circle className="core" cx={x} cy={y} r="13" />
            <circle className="eye" cx={x} cy={y} r="4.5" />
          </g>
        </g>
      ))}
    </svg>
  );
}
