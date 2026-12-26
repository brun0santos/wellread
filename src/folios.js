// O número impresso em cada página. Num livro com prefácio e sumário numerados à parte, a folha 277 do PDF pode ser a página 253,
// e é 253 que a pessoa vê no papel, no índice e nas citações. Por dentro o aplicativo continua contando folhas; só o que se mostra muda.
//
// Quem decide é o que está impresso no alto ou no pé das páginas. A numeração embutida no PDF (“page labels”) nem sempre existe e às vezes
// está errada: ela vale quando nada impresso foi achado, e para as páginas de antes da primeira, como “xii”.

/** Números nas pontas das linhas do alto e do pé da página. Vêm outros junto (ano, capítulo): `measure` descarta os que não acompanham as folhas. */
export function edgeNumbers(items, [, y0, , y1]) {
  const lines = new Map(), out = new Set(), high = y1 - y0;
  for (const { str, transform } of items) {
    const at = (transform[5] - y0) / high;
    if (!str.trim() || (at > 0.13 && at < 0.87)) continue;
    const key = Math.round(transform[5] / 2);
    lines.set(key, [...(lines.get(key) || []), [transform[4], str.trim()]]);
    if (/^\d{1,4}$/.test(str.trim())) out.add(+str);
  }
  for (const line of lines.values()) {
    const text = line.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join(' ');
    for (const m of [/^\D{0,2}(\d{1,4})\b/.exec(text), /\b(\d{1,4})\D{0,2}$/.exec(text)]) if (m) out.add(+m[1]);
  }
  out.delete(0);
  return out;
}

/**
 * O número de cada folha: uma lista de textos (vazio onde não há número), ou null quando ele é igual à folha.
 * `read(folha)` devolve os números das bordas dela. Lê só uma amostra, e procura no meio os pontos em que a diferença muda,
 * o que acontece em arquivos sem as páginas em branco do original.
 */
export async function measure(total, read, labels) {
  const seen = new Map(), at = async (p) => { if (p < 1 || p > total) return new Set(); if (!seen.has(p)) seen.set(p, await read(p)); return seen.get(p); };
  /** A diferença entre folha e número perto de `p`, se pelo menos duas folhas vizinhas concordam nela. */
  const shift = async (p) => {
    const votes = new Map();
    for (const q of [p, p + 1, p - 1, p + 2]) for (const n of await at(q)) votes.set(q - n, (votes.get(q - n) || 0) + (q === p ? 1.5 : 1)); // no empate vale o que está na própria folha
    const [best] = [...votes].sort((a, b) => b[1] - a[1] || Math.abs(a[0]) - Math.abs(b[0]));
    return best?.[1] >= 2 ? best[0] : null;
  };
  const found = [];
  for (let p = 1, step = Math.max(4, Math.ceil(total / 24)); p <= total; p += step) { const d = await shift(p); if (d !== null) found.push([p, d]); }
  // O número nunca diminui de uma folha para a seguinte: a maior sequência que respeita isso é a do livro.
  const best = found.map(() => 1), from = found.map(() => -1);
  for (let i = 0; i < found.length; i++) for (let j = 0; j < i; j++) if (found[i][0] - found[i][1] > found[j][0] - found[j][1] && best[j] + (found[j][1] === found[i][1] ? 1 : 0.5) > best[i]) { best[i] = best[j] + (found[j][1] === found[i][1] ? 1 : 0.5); from[i] = j; }
  let marks = [];
  for (let i = best.indexOf(Math.max(...best)); i >= 0; i = from[i]) marks.unshift(found[i]);
  const steady = total < 12 ? marks.length > 0 : marks.length > 2 && marks.length >= found.length * 0.6;
  if (!steady) marks = [];
  const known = labels?.length === total ? labels.map((x) => (/\d|^[ivxlcdm]+$/i.test(x ?? '') ? `${x}`.slice(0, 20) : '')) : null; // “Cover” não é número
  let out;
  if (!marks.length) out = known;
  else {
    const change = async ([p, d], [q, e]) => { // as folhas entre dois pontos com diferenças distintas
      if (d === e || q - p < 2) return [[p, d]];
      for (let k = 0, mid = (p + q) >> 1; k < Math.min(6, q - p); k++) {
        const m = mid + (k % 2 ? -((k + 1) >> 1) : k >> 1);
        if (m <= p || m >= q) continue;
        const here = await at(m), is = here.has(m - d) ? d : here.has(m - e) ? e : await shift(m);
        if (is !== null && m - is > p - d && m - is < q - e) return [...await change([p, d], [m, is]), ...await change([m, is], [q, e])];
      }
      return [[p, d]];
    };
    const steps = [];
    for (let i = 0; i < marks.length; i++) steps.push(...(marks[i + 1] ? await change(marks[i], marks[i + 1]) : [marks[i]]));
    const first = steps[0][0];
    out = Array.from({ length: total }, (_, k) => {
      const p = k + 1, [, d] = steps.findLast((s) => s[0] <= p) || steps[0], n = p - d;
      if (p < first && known?.[k] && !/^\d+$/.test(known[k])) return known[k];
      return n > 0 ? `${n}` : known && !/^\d+$/.test(known[k]) ? known[k] : '';
    });
  }
  return !out || out.every((x, k) => x === `${k + 1}`) || out.every((x) => !x) ? null : out;
}

/* ---------- guardado na ficha do livro ----------
   `folios`: null quando o número é a própria folha; senão, trechos [folha, número], que valem até o trecho seguinte. Um texto vale só na folha dele. */

export function pack(list) {
  if (!list) return null;
  const out = [];
  list.forEach((x, k) => {
    const last = out.at(-1), n = /^[1-9]\d*$/.test(x) ? +x : x;
    if (last && (typeof n === 'number' ? typeof last[1] === 'number' && last[1] + k + 1 - last[0] === n : !n && last[1] === '')) return;
    out.push([k + 1, n]);
  });
  return out;
}
/** O número impresso na folha, ou '' se ela não tem. */
export function folio(d, sheet) {
  if (!d.folios) return `${sheet}`;
  const run = d.folios.findLast((r) => r[0] <= sheet);
  return !run ? '' : typeof run[1] === 'number' ? `${run[1] + sheet - run[0]}` : run[1];
}
/** Para mostrar: “253”, “xii” ou, sem número impresso, “folha 3”. */
export const shortFolio = (d, sheet) => folio(d, sheet) || `folha ${sheet}`;
export const named = (d, sheet) => (folio(d, sheet) ? `Página ${folio(d, sheet)}` : `Folha ${sheet}`);
/** No meio de uma frase: “a página 253”, “a folha 3”. */
export const inText = (d, sheet) => named(d, sheet).replace(/^./, (c) => c.toLowerCase());
/** De uma folha a outra: “páginas 10 a 20”, ou “folha 1 a página 20” quando uma delas não tem número. */
export const span = (d, a, b) => (a === b ? inText(d, a) : folio(d, a) && folio(d, b) ? `páginas ${folio(d, a)} a ${folio(d, b)}` : `${inText(d, a)} a ${inText(d, b)}`);
/** As páginas abertas lado a lado: “252–253”; só a que tem número, se a outra não tem; “folhas 2–3” se nenhuma tem. */
export function together(d, sheets) {
  const known = sheets.map((p) => folio(d, p)).filter(Boolean);
  return known.length ? known.join('–') : `${sheets.length > 1 ? 'folhas' : 'folha'} ${sheets.join('–')}`;
}
/** O maior número do livro. */
export function lastFolio(d) {
  if (!d.folios) return d.pages;
  return Math.max(0, ...d.folios.map(([at, n], k) => (typeof n === 'number' ? n + (d.folios[k + 1]?.[0] ?? d.pages + 1) - 1 - at : 0))) || d.pages;
}
/** A folha que tem o número digitado; se nenhuma tem, a seguinte mais próxima. null quando não é um número de página. */
export function sheetOf(d, typed) {
  const want = `${typed}`.trim().toLowerCase(), n = /^\d+$/.test(want) ? +want : null;
  if (!want) return null;
  if (!d.folios) return n === null ? null : Math.min(d.pages, Math.max(1, n));
  let near = null;
  for (let p = 1; p <= d.pages; p++) {
    const x = folio(d, p);
    if (x.toLowerCase() === want) return p;
    if (n !== null && near === null && /^\d+$/.test(x) && +x > n) near = p;
  }
  return n === null ? null : near ?? d.pages;
}
