import test from 'node:test';
import assert from 'node:assert/strict';
import { newMark, markId, markTitle, pageText, pickMarks } from '../src/catalog.js';

const list = [
  newMark('livro', 24, { chapter: 'Capítulo 2: Árvores', name: 'Definição de nó' }, 300),
  newMark('livro', 3, { label: 'iii', chapter: 'Prefácio' }, 500),
  newMark('livro', 240, { chapter: 'Índice', label: '228' }, 100),
  { ...newMark('livro', 7), created: null }, // veio de uma versão antiga, sem data
];
const pages = (o) => pickMarks(list, o).map((m) => m.page);

test('um marcador por página, e o nome é opcional', () => {
  assert.equal(newMark('a', 5).id, markId('a', 5));
  assert.notEqual(markId('a', 5), markId('b', 5));
  assert.equal(markTitle(list[0]), 'Definição de nó');
  assert.equal(markTitle(list[1]), 'Página iii');
  assert.equal(pageText(list[3]), 'Página 7');
});
test('ordem do livro e mais recentes; sem data fica no fim', () => {
  assert.deepEqual(pages(), [3, 7, 24, 240]);
  assert.deepEqual(pages({ sort: 'recent' }), [3, 24, 240, 7]);
});
test('busca por nome, capítulo e número que aparece na página, sem acento', () => {
  assert.deepEqual(pages({ query: 'definicao' }), [24]);
  assert.deepEqual(pages({ query: 'ARVORES' }), [24]);
  assert.deepEqual(pages({ query: '24' }), [24]); // a folha 240 é a página 228
  assert.deepEqual(pages({ query: 'página 7' }), [7]);
  assert.deepEqual(pages({ query: '228' }), [240]);
  assert.deepEqual(pages({ query: 'iii' }), [3]);
  assert.deepEqual(pages({ query: 'nada' }), []);
});
