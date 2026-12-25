// Aparar margens brancas. Nada é cortado do arquivo: só muda qual parte da página enche a folha.
export const FULL = { x: 0, y: 0, w: 1, h: 1 };

/** Caixa do conteúdo em fração da página; null se a página é vazia. Fundo que não é branco conta como conteúdo. */
export function contentBox(data, w, h) {
  const at = (x, y) => (y * w + x) * 4;
  const corners = [at(1, 1), at(w - 2, 1), at(1, h - 2), at(w - 2, h - 2)];
  if (corners.some((i) => Math.min(data[i], data[i + 1], data[i + 2]) < 225)) return FULL;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = at(x, y);
    if (Math.min(data[i], data[i + 1], data[i + 2]) > 218) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0 / w, y: y0 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h };
}
export function union(a, b) {
  if (!a || !b) return a || b;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
/** Uma folga em volta, para o texto não encostar na borda nem na lombada. */
export function pad(b, dx = 0.045, dy = 0.03) {
  const x = Math.max(0, b.x - dx), y = Math.max(0, b.y - dy);
  return { x, y, w: Math.min(1, b.x + b.w + dx) - x, h: Math.min(1, b.y + b.h + dy) - y };
}
