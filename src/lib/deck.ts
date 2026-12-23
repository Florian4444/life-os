// Cartes en éventail (Projets IA) : place de chaque carte selon son écart à la carte de face.

const LOOP_FROM = 5; // en dessous, une carte ferait le tour sous les yeux
export const loops = (n: number): boolean => n >= LOOP_FROM;

/** Écart entre une carte et celle de face ; avec assez de cartes, la file se referme en boucle. */
export function gapOf(i: number, pos: number, n: number): number {
  const d = i - pos;
  return loops(n) ? ((((d + n / 2) % n) + n) % n) - n / 2 : d;
}

/** Carte de face pour une position quelconque. */
export const faceOf = (pos: number, n: number): number => (loops(n) ? ((Math.round(pos) % n) + n) % n : Math.max(0, Math.min(n - 1, Math.round(pos))));

export interface Spot { x: number; z: number; turn: number; dim: number; opacity: number }

/** Décalage (en largeurs de carte), recul, rotation et voile. L'opacité tombe à zéro là où une carte passe d'un bout à l'autre. */
export function spotOf(gap: number, n: number): Spot {
  const a = Math.abs(gap);
  const s = Math.sign(gap);
  const edge = loops(n) ? Math.min(n / 2, 3.4) : 3.4;
  return {
    x: s * (Math.min(a, 1) * 0.74 + Math.max(0, a - 1) * 0.4),
    z: -Math.min(a, 4) * 0.42,
    turn: -Math.max(-1, Math.min(1, gap)) * 34,
    dim: Math.min(0.62, a * 0.34),
    opacity: Math.max(0, Math.min(1, (edge - a) / 0.6)),
  };
}

/** Dimensions réduites d'une photo : le plus grand côté ne dépasse pas `max`. */
export function shrink(w: number, h: number, max: number): [number, number] {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/** Photo choisie sur l'appareil, réduite puis rendue sous forme de texte enregistrable. */
export async function readPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const [w, h] = shrink(img.width, img.height, 1000);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.fillStyle = '#12172a'; // image à fond transparent
  x.fillRect(0, 0, w, h);
  x.drawImage(img, 0, 0, w, h);
  img.close();
  return c.toDataURL('image/jpeg', 0.82);
}
