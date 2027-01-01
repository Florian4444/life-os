/**
 * Nombre d'étapes allumées (nœuds et liens) pour une journée donnée. Une première action allume toujours quelque chose,
 * et le réseau n'est entièrement allumé que lorsque tout est fait.
 */
export function myceliumSteps(done: number, total: number, steps: number): number {
  if (total <= 0 || done <= 0) return 0;
  if (done >= total) return steps;
  return Math.min(steps - 1, Math.max(1, Math.floor((steps * done) / total)));
}
