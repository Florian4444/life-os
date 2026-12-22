let ctx: CanvasRenderingContext2D | null | undefined;

/** Largeur d'un texte dans la police de l'app, en pixels. */
export function measure(text: string, size: number, weight = size === 13 ? 550 : 500): number {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * size * 0.6;
  ctx.font = `${weight} ${size}px 'Inter Variable', system-ui, sans-serif`;
  return ctx.measureText(text).width;
}
