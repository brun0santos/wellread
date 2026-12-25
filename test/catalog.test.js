import test from 'node:test';
import assert from 'node:assert/strict';
import { ratioOf, whenOf, stateOf, pickBooks, timeText, minutesLeft, wordsBefore, headings, outline, chapterOf, cleanAuthor, groupBooks } from '../src/catalog.js';

const jpeg = (w, h, sof = 0xc0) => {
  const be = (n) => [n >> 8, n & 255];
  const bytes = [0xff, 0xd8, 0xff, 0xe0, ...be(16), ...Array(14).fill(0), 0xff, 0xc4, ...be(4), 1, 2, 0xff, sof, ...be(17), 8, ...be(h), ...be(w), 3, ...Array(9).fill(0)];
  return `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;
};

test('a proporção da capa vem do cabeçalho do JPEG', () => {
  assert.equal(ratioOf(jpeg(420, 630)), 1.5);
  assert.equal(ratioOf(jpeg(800, 450, 0xc2)), 0.5625);
  for (const bad of ['', undefined, 'data:image/png;base64,AAAA', 'data:image/jpeg;base64,@@@', 'data:image/jpeg;base64,/9j/']) assert.equal(ratioOf(bad), 1.414);
});

test('andamento: abrir e passar da primeira página já conta como leitura', () => {
  assert.equal(stateOf({ pct: 0 }), 'Para ler');
  assert.equal(stateOf({ pct: 0, page: 1 }), 'Para ler');
  assert.equal(stateOf({ pct: 0, page: 3 }), 'Lendo');
  assert.equal(stateOf({ pct: 98, page: 90 }), 'Lendo');
  assert.equal(stateOf({ pct: 100, page: 90 }), 'Concluídos');
});

test('busca sem acento, prateleira e andamento se somam', () => {
  const docs = [
    { title: 'Física III', author: 'Sears', shelf: 'Faculdade', pct: 40, page: 9, opened: 1 },
    { title: 'Dom Casmurro', author: 'Machado de Assis', shelf: '', pct: 0, opened: 3 },
    { title: 'Física I', shelf: 'Faculdade', pct: 0, opened: 2 },
  ];
  const names = (q) => pickBooks(docs, q).map((d) => d.title);
  assert.deepEqual(names({}), ['Dom Casmurro', 'Física I', 'Física III']);
  assert.deepEqual(names({ query: 'fisica', state: 'Lendo' }), ['Física III']);
  assert.deepEqual(names({ query: 'assis machado' }), ['Dom Casmurro']);
  assert.deepEqual(names({ shelf: '' }), ['Dom Casmurro']);
  assert.deepEqual(names({ shelf: 'Faculdade', sort: 'title' }), ['Física I', 'Física III']);
});

test('datas em palavras, pela virada do dia e não por 24 horas', () => {
  const now = new Date(2026, 2, 12, 0, 30).getTime(), at = (...d) => new Date(...d).getTime();
  assert.equal(whenOf(at(2026, 2, 12, 0, 5), { now, hour: true }), 'hoje, às 00:05');
  assert.equal(whenOf(at(2026, 2, 11, 23, 50), { now }), 'ontem');
  assert.equal(whenOf(at(2026, 2, 1), { now }), '1 de março');
  assert.equal(whenOf(at(2025, 11, 24), { now }), '24 de dezembro de 2025');
  assert.equal(whenOf(0), '');
});

test('tempo restante só existe quando há texto', () => {
  assert.equal(minutesLeft(wordsBefore([]), 0), null);
  assert.equal(timeText(null), '');
  const words = wordsBefore([{ text: 'uma duas' }, { text: Array(360).fill('x').join(' ') }]);
  assert.equal(minutesLeft(words, 1), 2);
  assert.equal(timeText(2), 'Faltam uns 2 minutos de leitura');
  assert.equal(timeText(360), 'Faltam umas 6 horas de leitura');
});

test('capítulo pelo índice do PDF ou pelos títulos do texto', async () => {
  const pdf = { getOutline: async () => [{ title: 'Livro', items: [{ title: ' Um ', dest: [0] }, { title: 'Dois', dest: 'd' }] }], getDestination: async () => [{ num: 5 }], getPageIndex: async () => 9 };
  const list = await outline(pdf);
  assert.deepEqual(list, [{ title: 'Um', page: 1 }, { title: 'Dois', page: 10 }]);
  assert.equal(chapterOf(list, 9).title, 'Um');
  assert.equal(chapterOf(list, 12).title, 'Dois');
  assert.deepEqual(await outline({ getOutline: async () => null }), []);
  const blocks = [{ i: 0, kind: 'num', text: 'Capítulo 1.', page: 1 }, { i: 1, kind: 'h1', text: 'Início', page: 1 }, { i: 2, kind: 'h1', text: 'Fim', page: 4 }];
  assert.deepEqual(headings(blocks), [{ title: 'Capítulo 1: Início', page: 1, i: 0 }, { title: 'Fim', page: 4, i: 2 }]);
});

test('o nome do autor perde os sinais que sobram', () => {
  assert.equal(cleanAuthor('Chip Huyen;'), 'Chip Huyen');
  assert.equal(cleanAuthor('Ana Lima; Rui Sá ;'), 'Ana Lima, Rui Sá');
  assert.equal(cleanAuthor(undefined), '');
});

test('grupos: contínuo por padrão, sem seções vazias, e quem não tem o dado fica no fim', () => {
  const docs = [{ title: 'a', author: 'José', year: 1999, shelf: 'X', pct: 0 }, { title: 'b', pct: 40, year: 2020, shelf: 'A' }, { title: 'c', author: 'JOSE', pct: 100 }, { title: 'd', author: 'Ana', pct: 0 }];
  const names = (by, shelves) => groupBooks(docs, by, shelves).map((g) => `${g.name}:${g.books.map((d) => d.title).join('')}`);
  assert.deepEqual(names('none'), [':abcd']);
  assert.deepEqual(names('author'), ['Ana:d', 'José:ac', 'Autor não informado:b']);
  assert.deepEqual(names('year'), ['2020:b', '1999:a', 'Ano não informado:cd']);
  assert.deepEqual(names('shelf', ['X', 'Vazia', 'A']), ['X:a', 'A:b', 'Sem prateleira:cd']);
  assert.deepEqual(names('state'), ['Lendo:b', 'Para ler:ad', 'Concluídos:c']);
  assert.deepEqual(groupBooks([], 'none'), []);
});
