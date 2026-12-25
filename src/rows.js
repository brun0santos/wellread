// Onde cada livro fica, sem tela: transforma grupos de livros em linhas de altura conhecida.
// Com as alturas em mãos, a biblioteca desenha só as linhas à vista. Todas as medidas são em rem.
import { ratioOf } from './catalog.js';

export const SIZES = { compacto: ['Pequeno', 7.5], padrao: ['Médio', 10], grande: ['Grande', 13.5] };
const LABEL = { compacto: 5.6, padrao: 6.1, grande: 6.1 }; // título em duas linhas, autor e andamento
export const STAND = 1.45; // altura do lugar de uma capa em relação à largura
export const BOOKS = 12.5; // do alto da fileira até a madeira
const TALL = 12, BROAD = 10; // maior altura e maior largura de um livro de frente
const PAD = 1.25, GAP = 1.5, TIGHT = 0.125;
const FACING = 6, FACING_WIDE = 14; // até aqui, todos de frente; no segundo caso, se couberem numa fileira só
const LIST = { row: 4.25, two: 126, gap: 4 };
export const listCols = (width) => (width >= LIST.two ? 2 : 1); // só uma janela muito larga ganha duas; esticar a linha afasta o título do andamento
const HEAD = 3, BETWEEN = 3; // altura do título de um grupo; espaço entre grupos que dividem a mesma linha

export const hash = (s) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
export const ratio = (d) => d.ratio || (d.cover ? (d.ratio = ratioOf(d.cover)) : 1.414);

/** Alturas um pouco diferentes, como numa estante de verdade; a proporção da capa nunca muda. */
export function facingSize(d) {
  const h = Math.min(TALL - (hash(d.id) >>> 4) % 5 * 0.4, BROAD * ratio(d));
  return { h, w: h / ratio(d) };
}
/** Lombada e o jeito de o título caber nela: uma linha, duas, ou três em letra menor. */
export function spineSize(d) {
  const seed = hash(d.id), h = 9.6 + (seed >>> 4) % 7 * 0.4;
  const lines = (chars) => { // quantas linhas o título ocupa com tantas letras em cada uma
    let n = 1, at = 0;
    for (const word of d.title.split(/\s+/)) { if (at && at + 1 + word.length > chars) { n++; at = word.length; } else at += (at ? 1 : 0) + word.length; if (word.length > chars) return 9; }
    return n;
  };
  const chars = (h - 2) / 0.56, plain = lines(chars), fit = plain === 1 ? 1 : plain === 2 ? 2 : 3;
  return { h, fit, w: Math.max([0, 0, 3.5, 3.9][fit], 2.6 + Math.min(2.6, Math.log2(1 + d.pages / 24) * 0.58)) };
}

/* ---------- lombadas: todos os livros de lado, na mesma tábua ---------- */

/** Escolhas da pessoa para esta forma. */
export const BOUND = { authors: true, thick: 'pages', tall: 'cover', gap: 'comfort', marks: true, motion: true, wood: true };
const GAPS = { compact: 0, comfort: 0.1875, airy: 0.875 };
export const RACK = 14; // do alto da fileira à base dos livros: o mais alto, e a folga para ele subir
/** A espessura segue as páginas e a altura segue o formato da capa, dentro de limites que deixam ler e arrumar. */
export function boundSize(d, { thick, tall } = BOUND) {
  return {
    w: thick === 'even' ? 3 : Math.min(5.25, Math.max(2.125, 1.9 + (d.pages || 0) * 0.0035)),
    h: tall === 'even' ? 11.75 : Math.min(12.75, Math.max(9.25, 11.25 + (ratio(d) - 1.414) * 4.5)),
  };
}
const FOOT = 2.5, APART = 0.875; // margens das pontas, fora dos filetes; vão entre autor e título
/** Largura de um texto, em rem: título em 1rem, autor em itálico menor. Na tela, quem mede é a própria fonte. */
const guess = (text, small) => text.length * (small ? 0.4 : 0.5);
function wrap(text, room, most, sizeOf) {
  const lines = [''], words = text.split(/\s+/);
  for (let k = 0; k < words.length; k++) {
    const now = lines.at(-1), next = now ? `${now} ${words[k]}` : words[k];
    if (sizeOf(next) <= room) { lines[lines.length - 1] = next; continue; }
    if (now && lines.length < most) { lines.push(''); k--; continue; }
    // Não cabe: a última linha vai até onde der, com reticências.
    let rest = [now, ...words.slice(k)].filter(Boolean).join(' ').slice(0, 80);
    while (rest && sizeOf(`${rest}…`) > room) rest = rest.slice(0, -1);
    lines[lines.length - 1] = `${rest.replace(/[\s,;:.–—-]+$/, '')}…`;
    return { lines, cut: true };
  }
  // Linhas de tamanho parecido: “Cálculo, / volume 1”, e não um “1” sozinho.
  const longest = Math.max(...lines.map((l) => sizeOf(l)));
  if (lines.length > 1) for (let k = 0.5; k < 1; k += 0.1) { const tight = wrap(text, longest * k, lines.length, sizeOf); if (!tight.cut) return tight; }
  return { lines, cut: false };
}
/** “Machado de Assis”, “M. de Assis” ou “Assis”: o mais completo que couber. Vários autores: o primeiro. */
export function signature(author, room, sizeOf = guess) {
  const [first] = (author || '').split(/\s*[,;]\s*|\s+(?:e|and|&)\s+/), words = first.split(/\s+/).filter(Boolean);
  const link = (w) => /^(d[aeo]s?|del?|di|v[ao]n|der|la|le)$/i.test(w);
  const short = words.map((w, k) => (k === words.length - 1 || link(w) ? w : `${w[0]}.`)).join(' ');
  return [words.join(' '), short, words.at(-1) || ''].find((s) => s && sizeOf(s, true) <= room) || '';
}
/** Como título e autor cabem na lombada: autor na ponta, autor ao lado do título, ou só o título. O título nunca encolhe pelo autor. */
export function letter(d, { w, h }, authors = true, sizeOf = guess) {
  const room = h - FOOT, most = w < 2.9 ? 1 : w < 4.1 ? 2 : 3;
  if (authors && d.author) {
    const by = signature(d.author, room * 0.44, sizeOf), end = by && wrap(d.title, room - sizeOf(by, true) - APART, most, sizeOf);
    const next = signature(d.author, room, sizeOf), over = next && most > 1 && wrap(d.title, room, most - 1, sizeOf);
    if (over && !over.cut && (!end || end.cut || over.lines.length < end.lines.length)) return { lines: over.lines, by: next, beside: true };
    if (end && !end.cut) return { lines: end.lines, by, beside: false };
  }
  return { lines: wrap(d.title, room, most, sizeOf).lines, by: '', beside: false };
}
function rack(books, width, bound) {
  const room = Math.max(6, width - 2 * PAD), gap = GAPS[bound.gap] ?? GAPS.comfort, rows = [];
  let row = null, end = 0;
  for (const d of books) {
    const size = boundSize(d, bound);
    if (!row || end + gap + size.w > room) { rows.push(row = rackRow([])); end = -gap; }
    row.books.push({ d, x: PAD + end + gap, ...size });
    end += gap + size.w;
  }
  return rows;
}
const rackRow = (books) => ({ kind: 'rack', h: RACK + 2.5, books });

/** Uma fileira por vez: cabe o que couber, e o resto desce para a próxima madeira. */
function shelve(books, width, titles) {
  const room = Math.max(8, width - 2 * PAD), faces = books.map(facingSize), open = facesOut(books, room);
  const rows = [];
  let row = null;
  books.forEach((d, k) => {
    // Na estante cheia, cada fileira começa com uma capa de frente e segue com lombadas.
    let facing = open || !row, size = facing ? faces[k] : spineSize(d);
    let x = row ? row.end + (facing || row.books.length === 1 && !open ? GAP : TIGHT) : 0;
    if (row && x + size.w > room) { row = null; facing = true; size = faces[k]; x = 0; }
    if (!row) rows.push(row = { books: [], end: 0 });
    row.books.push({ d, facing, x: x + PAD, ...size });
    row.end = x + size.w;
  });
  // O último livro se apoia no vizinho quando há espaço de sobra.
  const last = row?.books.at(-1), before = row?.books.at(-2);
  if (last && !last.facing && before && !before.facing && room - row.end > 5) { last.lean = true; last.x += 0.9; row.end += 2; }
  return rows.map((r) => ({ kind: 'shelf', books: r.books, free: room - r.end, h: shelfHeight(titles) }));
}
const shelfHeight = (titles) => BOOKS + (titles ? 4.6 : 2.1);
const spread = (faces, gap = GAP) => faces.reduce((s, f) => s + f.w, 0) + gap * (faces.length - 1);
const facesOut = (books, room) => books.length <= FACING || (books.length <= FACING_WIDE && spread(books.map(facingSize)) <= room);

/** Colunas da grade. As capas crescem um pouco para usar a largura toda, mas nunca se esticam para preencher um vazio. */
function columns(width, size) {
  const base = Math.min(SIZES[size][1], (width - 1.25) / 2), least = size === 'compacto' ? 1.25 : 1.75;
  const cols = Math.max(1, Math.floor((width + least) / (base + least))), w = Math.min(base * 1.12, (width - (cols - 1) * least) / cols);
  return { cols, w, gap: cols > 1 ? Math.min(least * 1.7, (width - cols * w) / (cols - 1)) : least, h: w * STAND + LABEL[size] + (size === 'compacto' ? 1.1 : 1.4) };
}
const cells = (books, { w, gap }, from = 0) => books.map((d, k) => ({ d, facing: true, x: (from + k) * (w + gap), w, h: w * STAND }));
function grid(books, sheet) {
  const rows = [];
  for (let i = 0; i < books.length; i += sheet.cols) rows.push({ kind: 'grid', h: sheet.h, books: cells(books.slice(i, i + sheet.cols), sheet) });
  return rows;
}

function list(books, width) {
  const cols = listCols(width), w = (width - LIST.gap * (cols - 1)) / cols, rows = [];
  for (let i = 0; i < books.length; i += cols) rows.push({ kind: 'list', h: LIST.row, books: books.slice(i, i + cols).map((d, k) => ({ d, facing: true, x: k * (w + LIST.gap), w, h: LIST.row })) });
  return rows;
}

/** Grupos seguidos que cabem numa linha só dividem a mesma linha: dez autores de um livro não viram dez prateleiras. */
function share(groups, from, { view, width, sheet, titles, bound }) {
  const sizeOf = view === 'bound' ? (d) => boundSize(d, bound) : facingSize, gap = view === 'bound' ? GAPS[bound.gap] ?? GAPS.comfort : GAP;
  if (view === 'list' || !groups[from].head) return null;
  const parts = [], books = [];
  let x = 0;
  for (let n = from; n < groups.length; n++) {
    const g = groups[n];
    if (view === 'covers') {
      if (x + g.books.length > sheet.cols) break;
      books.push(...cells(g.books, sheet, x));
      parts.push({ group: g.name, total: g.books.length, x: x * (sheet.w + sheet.gap), w: g.books.length * (sheet.w + sheet.gap) - sheet.gap });
      x += g.books.length;
    } else {
      const faces = g.books.length <= FACING_WIDE ? g.books.map(sizeOf) : null, w = faces && Math.max(spread(faces, gap), view === 'bound' ? Math.min(20, 5.5 + g.name.length * 0.6) : 9);
      if (!w || x + w > width - 2 * PAD) break;
      let at = x + PAD;
      g.books.forEach((d, k) => { books.push({ d, facing: true, x: at, ...faces[k] }); at += faces[k].w + gap; });
      parts.push({ group: g.name, total: g.books.length, x: x + (parts.length ? PAD : 0), w: w + (parts.length ? 0 : PAD) });
      x += w + BETWEEN;
    }
  }
  if (parts.length < 2) return null;
  return { parts, row: view === 'covers' ? { kind: 'grid', h: sheet.h, books } : view === 'bound' ? rackRow(books) : { kind: 'shelf', h: shelfHeight(titles), books, free: width - 2 * PAD - x } };
}

/** `groups`: [{ name, books, head }], nenhum vazio. Devolve as linhas com posição, a altura total e onde está cada livro. */
export function arrange(groups, { view, size = 'padrao', width, decor = false, titles = true, bound = BOUND }) {
  const rows = [], index = new Map(), sheet = view === 'covers' && columns(width, SIZES[size] ? size : 'padrao');
  let y = 0, vase = view === 'spines' && decor;
  const add = (row, parts) => { Object.assign(row, { y, parts }); rows.push(row); y += row.h; };
  for (let n = 0; n < groups.length;) {
    const g = groups[n], shared = share(groups, n, { view, width, sheet, titles, bound });
    if (n && view === 'list') y += 0.75;
    const parts = shared?.parts || [{ group: g.name, total: g.books.length, x: 0, w: width }];
    if (g.head) add({ kind: 'head', books: [], h: HEAD }, parts);
    const lines = shared ? [shared.row] : view === 'spines' ? shelve(g.books, width, titles) : view === 'covers' ? grid(g.books, sheet) : view === 'bound' ? rack(g.books, width, bound) : list(g.books, width);
    for (const row of lines) {
      if (vase && row.free >= 14) { row.vase = true; vase = false; }
      row.books.forEach((b, k) => index.set(b.d.id, { row: rows.length, k }));
      add(row, parts);
    }
    n += parts.length;
  }
  return { rows, index, height: y };
}

/** Primeira e última linha entre duas alturas. */
export function between(rows, from, to) {
  let lo = 0, hi = rows.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid].y + rows[mid].h < from) lo = mid + 1; else hi = mid; }
  let end = lo;
  while (end < rows.length && rows[end].y <= to) end++;
  return [lo, end];
}

/** Livro mais próximo na linha de cima ou de baixo, seguindo a mesma vertical. */
export function neighbour({ rows, index }, id, step) {
  const at = index.get(id);
  if (!at) return null;
  if (Math.abs(step) === 1) {
    const k = at.k + step, here = rows[at.row].books;
    if (here[k]) return here[k].d;
    for (let r = at.row + step; rows[r]; r += step) if (rows[r].books.length) return rows[r].books.at(step > 0 ? 0 : -1).d;
    return null;
  }
  const from = rows[at.row].books[at.k], mid = from.x + from.w / 2, dir = Math.sign(step);
  for (let r = at.row + dir; rows[r]; r += dir) {
    if (rows[r].books.length) return rows[r].books.reduce((a, b) => (Math.abs(b.x + b.w / 2 - mid) < Math.abs(a.x + a.w / 2 - mid) ? b : a)).d;
  }
  return null;
}
