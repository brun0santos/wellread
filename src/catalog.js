// O que a biblioteca sabe de cada livro, sem tela: andamento, capítulo, tempo, datas e a proporção da capa.
export const STATES = ['Lendo', 'Para ler', 'Concluídos'];
export const stateOf = (d) => (d.pct >= 99 ? STATES[2] : d.pct > 0 || d.page > 1 ? STATES[0] : STATES[1]);
export const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const SORTS = {
  opened: ['Abertos por último', (a, b) => b.opened - a.opened],
  title: ['Título, de A a Z', (a, b) => collator.compare(a.title, b.title)],
  added: ['Adicionados por último', (a, b) => b.added - a.added],
  pages: ['Mais páginas', (a, b) => b.pages - a.pages],
};

/** Jeitos de separar a biblioteca. `none` é uma fila contínua. */
export const GROUPS = { none: 'Nenhum', state: 'Status de leitura', author: 'Autor', shelf: 'Prateleira', year: 'Ano de publicação' };
export const LOOSE = 'Sem prateleira';
/** Reparte livros já ordenados. `shelves`: a ordem das prateleiras da pessoa. Nunca devolve grupo vazio. */
export function groupBooks(books, by = 'none', shelves = []) {
  if (by === 'none') return books.length ? [{ name: '', books }] : [];
  const last = { author: 'Autor não informado', year: 'Ano não informado', shelf: LOOSE }[by], piles = new Map();
  for (const d of books) {
    const name = (by === 'state' ? stateOf(d) : by === 'year' ? d.year && `${d.year}` : d[by]) || last;
    const key = by === 'author' ? fold(name) : name; // “José” e “JOSE” são a mesma pessoa
    if (!piles.has(key)) piles.set(key, { name, books: [] });
    piles.get(key).books.push(d);
  }
  const place = { state: (g) => STATES.indexOf(g.name), shelf: (g) => shelves.indexOf(g.name), year: (g) => -g.name, author: () => 0 }[by];
  return [...piles.values()].sort((a, b) => (a.name === last) - (b.name === last) || place(a) - place(b) || collator.compare(a.name, b.name));
}

/** Autores separados por vírgula, sem os sinais que alguns programas deixam: “Chip Huyen;” vira “Chip Huyen”. */
export const cleanAuthor = (name) => (name || '').split(/\s*;\s*/).map((s) => s.replace(/^[\s,]+|[\s,]+$/g, '')).filter(Boolean).join(', ');

// Montar o texto de busca e comparar títulos é caro com milhares de livros: cada um é feito uma vez.
const texts = new WeakMap();
function textOf(d) {
  const key = [d.title, d.subtitle, d.author, d.publisher, d.year, d.shelf, d.fileName].map((x) => x || '').join('\n'), had = texts.get(d);
  if (had?.key === key) return had.text;
  const text = fold(key);
  texts.set(d, { key, text });
  return text;
}
const collator = new Intl.Collator('pt-BR', { numeric: true });

/** Livros que combinam com a busca, a prateleira e o andamento. Nulo quer dizer “todos”. */
export function pickBooks(docs, { query = '', shelf = null, state = null, fav = false, sort = 'opened' }) {
  const terms = fold(query.trim()).split(/\s+/).filter(Boolean);
  return docs.filter((d) => {
    if ((fav && !d.fav) || (shelf !== null && (d.shelf || '') !== shelf) || (state && stateOf(d) !== state)) return false;
    return !terms.length || terms.every((t) => textOf(d).includes(t));
  }).sort((SORTS[sort] || SORTS.opened)[1]);
}

/** Altura dividida pela largura, lida do cabeçalho do JPEG: a capa ocupa o lugar certo antes de ser desenhada. */
export function ratioOf(src) {
  const body = /^data:image\/jpe?g;base64,/.exec(src || '');
  if (!body) return 1.414;
  let bytes;
  try { bytes = atob(src.slice(body[0].length, body[0].length + 8000)); } catch { return 1.414; }
  const at = (i) => bytes.charCodeAt(i), two = (i) => at(i) * 256 + at(i + 1);
  for (let i = 2; i + 9 < bytes.length && at(i) === 0xff; i += 2 + two(i + 2)) {
    const kind = at(i + 1);
    // SOF0 a SOF15, menos os três códigos dessa faixa que são outra coisa.
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) return two(i + 7) ? Math.min(2, Math.max(0.5, two(i + 5) / two(i + 7))) : 1.414;
  }
  return 1.414;
}

/** “hoje”, “ontem”, “12 de março”. Com `hour`, junta a hora quando ela ainda ajuda. */
export function whenOf(time, { hour = false, now = Date.now() } = {}) {
  if (!time) return '';
  const day = (t) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
  const gone = day(now) - day(time), at = new Date(time);
  if (gone < 2) return `${gone < 1 ? 'hoje' : 'ontem'}${hour ? `, às ${at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}`;
  return at.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', ...(at.getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) });
}

/** Palavras acumuladas antes de cada bloco; a última posição é o total. */
export function wordsBefore(blocks) {
  const words = [0];
  for (const b of blocks) words.push(words.at(-1) + (b.text.match(/\S+/g)?.length || 0));
  return words;
}
/** Minutos que faltam, a 180 palavras por minuto. Nulo quando o PDF não tem texto. */
export const minutesLeft = (words, i) => (words.at(-1) ? Math.ceil((words.at(-1) - words[Math.min(i, words.length - 1)]) / 180) : null);
export const timeText = (left) => (left === null || left === undefined ? '' : left >= 90 ? `Faltam umas ${Math.round(left / 60)} horas de leitura` : left > 1 ? `Faltam uns ${left} minutos de leitura` : 'Falta menos de um minuto');

/** Título com o número que vem num bloco à parte: “Capítulo 3: Nome”. */
export const titleOf = (blocks, b) => (blocks[b.i - 1]?.kind === 'num' ? `${blocks[b.i - 1].text.replace(/\.$/, '')}: ${b.text}` : b.text);
/** Capítulos achados no texto, para quando o PDF não traz índice. */
export function headings(blocks) {
  for (const kind of ['h1', 'h2', 'h3']) {
    const list = blocks.filter((b) => b.kind === kind);
    if (list.length > 1) return list.map((b) => ({ title: titleOf(blocks, b), page: b.page, i: blocks[b.i - 1]?.kind === 'num' ? b.i - 1 : b.i }));
  }
  return [];
}
/** Índice do próprio PDF: [{ title, page }], ou vazio. */
export async function outline(pdf) {
  let list = await pdf.getOutline() || [];
  if (list.length === 1) list = list[0].items;
  const found = [];
  for (const { title, dest } of list) {
    const to = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
    const page = Number.isInteger(to?.[0]) ? to[0] + 1 : to?.[0] ? await pdf.getPageIndex(to[0]).then((n) => n + 1, () => 0) : 0;
    if (page && title.trim()) found.push({ title: title.trim(), page });
  }
  return found.length < 2 ? [] : found.sort((a, b) => a.page - b.page);
}
export const chapterOf = (chapters, page) => chapters.find((c) => c.page === page) || chapters.findLast((c) => c.page < page);

/* ---------- marcadores de página ---------- */

/** O id é o par livro e página: nunca há dois marcadores na mesma página. */
export const markId = (doc, page) => `fita:${doc}:${page}`;
/** `page` é a folha do PDF; `label`, o número impresso quando é outro (“xii”, “253”) ou “folha 3” quando não há. Um por página: o id diz qual. */
export const newMark = (doc, page, more = {}, now = Date.now()) => ({ id: markId(doc, page), doc, kind: 'mark', page, label: '', name: '', chapter: '', created: now, updated: now, ...more });
export const markTitle = (m) => m.name || pageText(m);
export const pageText = (m) => (/^folha /.test(m.label) ? `Folha ${m.page}` : `Página ${m.label || m.page}`);

/** Marcadores que combinam com a busca, na ordem pedida. Um número procura a página; palavras, o nome e o capítulo. */
export function pickMarks(marks, { query = '', sort = 'page' } = {}) {
  const terms = fold(query.trim()).split(/\s+/).filter(Boolean);
  return marks.filter((m) => {
    const words = fold(`pagina ${m.name} ${m.chapter}`).split(/\s+/), pages = m.label ? fold(m.label).split(' ') : [`${m.page}`];
    return terms.every((t) => (/^\d+$/.test(t) ? [...pages, ...words] : [...words, ...pages]).some((w) => (/^\d+$/.test(t) ? w.startsWith(t) : w.includes(t))));
  }).sort(sort === 'recent' ? (a, b) => (b.created || 0) - (a.created || 0) || a.page - b.page : (a, b) => a.page - b.page);
}
