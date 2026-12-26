import { test } from 'node:test';
import assert from 'node:assert/strict';
import { edgeNumbers, measure, pack, folio, shortFolio, named, span, together, lastFolio, sheetOf } from '../src/folios.js';

const roman = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
const book = async (total, printed, labels) => ({ pages: total, folios: pack(await measure(total, async (p) => new Set([printed(p)].flat().filter(Boolean)), labels)) });

test('prefácio numerado à parte: a folha 277 é a página 253', async () => {
  const d = await book(535, (p) => (p > 24 ? [p - 24, 2025] : []));
  assert.equal(folio(d, 277), '253');
  assert.equal(named(d, 277), 'Página 253');
  assert.equal(shortFolio(d, 3), 'folha 3');
  assert.equal(span(d, 277, 280), 'páginas 253 a 256');
  assert.equal(span(d, 3, 30), 'folha 3 a página 6');
  assert.deepEqual([[276, 277], [24, 25], [2, 3], [1]].map((x) => together(d, x)), ['252–253', '1', 'folhas 2–3', 'folha 1']);
  assert.equal(lastFolio(d), 511);
  assert.equal(sheetOf(d, '253'), 277);
  assert.equal(sheetOf(d, '9999'), 535);
  assert.equal(sheetOf(d, 'abc'), null);
});
test('os romanos vêm da numeração embutida; o que está impresso corrige o resto', async () => {
  const labels = Array.from({ length: 200 }, (_, k) => roman[k] || `${k - 9}`);
  const d = await book(200, (p) => (p > 10 ? p - 10 + (p > 100 ? 2 : 0) : 0), labels); // faltam duas folhas no arquivo
  assert.equal(folio(d, 3), 'iii');
  assert.equal(sheetOf(d, 'III'), 3);
  assert.equal(folio(d, 100), '90');
  assert.equal(folio(d, 101), '93');
  assert.equal(folio(d, 200), '192');
  assert.equal(sheetOf(d, '91'), 101); // a página 91 não está no arquivo: vai para a seguinte
});
test('sem número impresso, ou igual à folha, nada muda', async () => {
  for (const printed of [() => 0, (p) => p, (p) => (p % 7 ? 0 : (p * 37) % 90)]) {
    const d = await book(120, printed);
    assert.equal(d.folios, null);
    assert.equal(named(d, 50), 'Página 50');
    assert.equal(lastFolio(d), 120);
    assert.equal(sheetOf(d, '50'), 50);
  }
  assert.equal(named({ pages: 9 }, 4), 'Página 4'); // livro guardado antes desta versão
});
test('só as bordas da página contam', () => {
  const at = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });
  assert.deepEqual([...edgeNumbers([at('252', 50, 43), at('|', 70, 43), at('Chapter 5: Prompt', 80, 43), at('1984', 50, 400)], [0, 0, 500, 660])], [252]);
});
