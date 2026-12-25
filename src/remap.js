// Quando a extração melhora, os blocos mudam de número. Notas e posição de
// leitura são reencontradas pelo texto, não pelo índice.
import { Geometry } from './geometry.js';

// Todo o texto sem espaços nem hifens de quebra, com o caminho de volta.
function stream(blocks) {
  let text = '';
  const at = [], start = [];
  for (const b of blocks) {
    start.push(text.length);
    for (let k = 0; k < b.text.length; k++) if (!/[\s\u00ad]/.test(b.text[k])) { text += b.text[k]; at.push([b.i, k]); }
  }
  start.push(text.length);
  return { text, at, start };
}
const tight = (s) => s.replace(/[\s\u00ad]/g, '');

function nearest(text, needle, want) {
  let best = -1;
  for (let k = text.indexOf(needle); k >= 0; k = text.indexOf(needle, k + 1)) {
    if (best < 0 || Math.abs(k - want) < Math.abs(best - want)) best = k; else break;
  }
  return best;
}

export function remapper(before, after) {
  const a = stream(before), b = stream(after), oldGeo = new Geometry(before);
  const indexOf = (i, off) => a.start[i] + tight(before[i].text.slice(0, off)).length;
  const firstOn = new Map();
  for (const x of after) if (!firstOn.has(x.page)) firstOn.set(x.page, x.i);
  // Ponto esperado: a mesma distância do começo da página.
  const expect = (i, off) => {
    const page = oldGeo.pageOf(i, off), from = before.findIndex((x) => x.page === page);
    const to = firstOn.get(page);
    return to === undefined || from < 0 ? indexOf(i, off) : b.start[to] + indexOf(i, off) - a.start[from];
  };
  const fallback = (i, off) => {
    const page = oldGeo.pageOf(i, off);
    return after.find((x) => x.page === page && x.kind !== 'fig') || after.findLast((x) => x.page <= page && x.kind !== 'fig') || after.find((x) => x.kind !== 'fig');
  };

  return {
    /** Trecho antigo → trechos novos, um por bloco. */
    part({ b: i, s, e }) {
      const needle = tight(before[i]?.text.slice(s, e) || '');
      const k = needle ? nearest(b.text, needle, expect(i, s)) : -1;
      if (k >= 0) {
        const out = [];
        for (const [block, off] of b.at.slice(k, k + needle.length)) {
          if (after[block].kind === 'fig') continue;
          const last = out.at(-1);
          if (last?.b === block) last.e = off + 1; else out.push({ b: block, s: off, e: off + 1 });
        }
        if (out.length) return out;
      }
      // O trecho virou figura: a nota fica no parágrafo mais próximo da mesma página.
      const near = before[i] && fallback(i, s);
      return near ? [{ b: near.i, s: 0, e: near.text.length }] : [];
    },
    point(i, off = 0) {
      if (!before[i] || !after.length) return { i: 0, off: 0 };
      const from = indexOf(i, off);
      for (const size of [60, 24, 10]) {
        const needle = a.text.slice(from, from + size);
        const k = needle ? nearest(b.text, needle, expect(i, off)) : -1;
        if (k >= 0) return { i: b.at[k][0], off: after[b.at[k][0]].kind === 'fig' ? 0 : b.at[k][1] };
      }
      const page = oldGeo.pageOf(i, off);
      return { i: after.find((x) => x.page >= page)?.i ?? after.length - 1, off: 0 };
    },
  };
}
