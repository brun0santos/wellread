// Ponte entre o texto (bloco, letra) e o papel (página, x, y em pontos).
const weight = (c) => (/[iljtf.,;:'|!()\[\]]/.test(c) ? 0.55 : /[mwMW—]/.test(c) ? 1.5 : /\p{Lu}/u.test(c) ? 1.25 : c === ' ' ? 0.55 : 1);

export class Geometry {
  constructor(blocks) {
    this.blocks = blocks;
    this.pages = new Map();
    this.firstOn = new Map();
    for (const b of blocks) {
      if (!this.firstOn.has(b.page)) this.firstOn.set(b.page, b.i);
      (b.lines || []).forEach(([s, page, x0, x1, top, bottom], k) => {
        const line = { b: b.i, s, e: b.lines[k + 1]?.[0] ?? b.text.length, page, x0, x1, top, bottom };
        if (!this.pages.has(page)) this.pages.set(page, []);
        this.pages.get(page).push(line);
      });
    }
  }
  #cuts(l) {
    if (!l.cuts) {
      l.cuts = [0];
      for (const c of this.blocks[l.b].text.slice(l.s, l.e).trimEnd()) l.cuts.push(l.cuts.at(-1) + weight(c) * c.length);
    }
    return l.cuts;
  }
  #x(l, off) {
    const c = this.#cuts(l);
    return l.x0 + ((l.x1 - l.x0) * c[Math.min(off - l.s, c.length - 1)]) / (c.at(-1) || 1);
  }
  linesOf(i) { return (this.blocks[i].lines || []).flatMap((l) => this.pages.get(l[1]).filter((x) => x.b === i && x.s === l[0])); }

  /** Retângulos [página, x0, topo, x1, base] cobertos por um trecho. */
  rects(i, s, e) {
    return this.linesOf(i).filter((l) => l.e > s && l.s < e)
      .map((l) => [l.page, this.#x(l, Math.max(s, l.s)) - 1, l.top - 1, this.#x(l, Math.min(e, l.e)) + 1, l.bottom + 1]);
  }
  pageOf(i, off = 0) {
    const lines = this.linesOf(i);
    return (lines.findLast((l) => l.s <= off) || lines[0])?.page ?? this.blocks[i].page;
  }
  /** Letra sob o ponto da página, ou null fora do texto. */
  at(page, x, y, slack = 3) {
    let best = null, near = Infinity;
    for (const l of this.pages.get(page) || []) {
      if (x < l.x0 - 12 || x > l.x1 + 12) continue;
      const d = y < l.top ? l.top - y : y > l.bottom ? y - l.bottom : 0;
      if (d <= slack && d < near) { near = d; best = l; }
    }
    if (!best) return null;
    const c = this.#cuts(best), want = ((x - best.x0) / (best.x1 - best.x0)) * c.at(-1);
    let k = 0;
    while (k < c.length - 1 && c[k + 1] < want) k++;
    return { b: best.b, off: Math.min(best.e, best.s + k), line: best };
  }
  /** Primeiro bloco que aparece na página (ou na próxima com texto). */
  first(page) {
    const lines = this.pages.get(page);
    const starts = this.firstOn.get(page);
    if (starts !== undefined) return { i: starts, off: 0 };
    if (lines) return { i: lines[0].b, off: lines[0].s };
    const after = [...this.firstOn.keys()].filter((p) => p > page).sort((a, b) => a - b)[0];
    return { i: this.firstOn.get(after) ?? Math.max(0, this.blocks.length - 1), off: 0 };
  }
}

const letter = /[\p{L}\p{N}]/u;
/** Estica o trecho até completar as palavras das pontas. */
export function wholeWords(text, s, e) {
  while (s < e && text[s] === ' ') s++;
  while (e > s && text[e - 1] === ' ') e--;
  if (e <= s) return null;
  while (s > 0 && letter.test(text[s]) && letter.test(text[s - 1])) s--;
  while (e < text.length && letter.test(text[e]) && letter.test(text[e - 1])) e++;
  return [s, e];
}

/** Matriz que leva o quadrado unitário aos quatro cantos vistos na tela. */
export function homography([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  const m = [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
  const [a, b, c, d, e, f, p, q, r] = m;
  const inv = [e * r - f * q, c * q - b * r, b * f - c * e, f * p - d * r, a * r - c * p, c * d - a * f, d * q - e * p, b * p - a * q, a * e - b * d];
  const use = (k) => (x, y) => { const w = k[6] * x + k[7] * y + k[8]; return [(k[0] * x + k[1] * y + k[2]) / w, (k[3] * x + k[4] * y + k[5]) / w]; };
  return { toScreen: use(m), toPlane: use(inv) };
}
