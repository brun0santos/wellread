// A biblioteca de demonstração. Os PDFs ficam em public/demo, são do próprio aplicativo e só são baixados aqui: ver docs/architecture.md.
// Cada um entra pelo mesmo caminho de um livro da pessoa; depois ganha ficha, andamento e algumas anotações.
import * as db from './db.js';
import { own } from './place.js';
import { newMark } from './catalog.js';

const HOUR = 36e5;
// Os primeiros já montam uma estante; o maior vem por último, com a biblioteca na tela.
export const BOOKS = [
  { file: 'o-alienista', title: 'O Alienista', author: 'Machado de Assis', year: 1882, shelf: 'Contos e novelas', ago: 1,
    at: 'A loucura, objecto dos meus estudos', name: 'A Casa Verde',
    notes: [{ quote: 'A loucura, objecto dos meus estudos, era até agora uma ilha perdida no oceano da razão; começo a suspeitar que é um continente.', color: 'y', note: 'A frase que vira o conto do avesso.' },
      { quote: 'A sciencia, disse elle a Sua Magestade, é o meu emprego unico; Itaguahy é o meu universo.', color: 'g', note: '' }] },
  { file: 'livro-de-magoas', title: 'Livro de Mágoas', author: 'Florbela Espanca', year: 1919, shelf: 'Poesia', ago: 30, done: true, fav: true },
  { file: 'clepsidra', title: 'Clepsidra', author: 'Camilo Pessanha', year: 1920, shelf: 'Poesia' },
  { file: 'cinco-minutos', title: 'Cinco Minutos', author: 'José de Alencar', year: 1856, shelf: 'Romances' },
  { file: 'o-mandarim', title: 'O Mandarim', author: 'Eça de Queirós', year: 1880, shelf: 'Contos e novelas', ago: 5, page: 14 },
  { file: 'dom-casmurro', title: 'Dom Casmurro', author: 'Machado de Assis', year: 1899, shelf: 'Romances', fav: true },
];

const KEY = 'pronta';
const list = () => { try { return JSON.parse(localStorage.getItem(own(KEY))) || []; } catch { return []; } };
/** Livros que ainda não entraram. Um que a pessoa removeu não volta sozinho. */
export const waiting = () => BOOKS.filter((b) => !list().includes(b.file));
export const restock = () => localStorage.removeItem(own(KEY));

/** Baixa um livro, guarda-o com `keep(file, status)` e arruma a ficha dele. */
export async function bring(b, keep, status) {
  status(`Buscando “${b.title}”`, 0);
  const r = await fetch(`${import.meta.env.BASE_URL}demo/${b.file}.pdf`);
  if (!r.ok) throw new Error(`demonstração: ${r.status}`);
  const id = await keep(new File([await r.blob()], `${b.title}.pdf`, { type: 'application/pdf' }), status);
  const { blocks } = await db.get('texts', id), now = Date.now();
  const find = (quote) => { const k = blocks.findIndex((x) => x.text.includes(quote)); return k < 0 ? null : { b: k, s: blocks[k].text.indexOf(quote), page: blocks[k].page }; };
  const here = b.at ? find(b.at)?.b : b.page ? blocks.findIndex((x) => x.page >= b.page && x.text.length > 80) : b.done ? blocks.length - 1 : undefined;
  for (const [k, { quote, color, note }] of (b.notes || []).entries()) {
    const at = find(quote);
    if (at) await db.put('notes', { id: `demo-${b.file}-${k}`, doc: id, color, alpha: 0.5, note, text: quote, page: at.page, parts: [{ b: at.b, s: at.s, e: at.s + quote.length }], created: now - HOUR });
  }
  if (b.name && here >= 0) await db.put('notes', newMark(id, blocks[here].page, { name: b.name }));
  await db.change('docs', id, (d) => {
    Object.assign(d, { title: b.title, subtitle: '', author: b.author, year: b.year, shelf: b.shelf, fav: !!b.fav, edited: ['title', 'author', 'year'] });
    if (here >= 0) Object.assign(d, { pos: here, off: 0, page: blocks[here].page, pct: b.done ? 100 : Math.max(1, Math.round((blocks[here].page / d.pages) * 100)), opened: now - b.ago * HOUR });
  });
  localStorage.setItem(own(KEY), JSON.stringify([...list(), b.file]));
  return id;
}
