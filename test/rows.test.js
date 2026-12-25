import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, between, neighbour, spineSize, facingSize, BOOKS, BOUND, boundSize, signature, letter } from '../src/rows.js';

const books = (n) => Array.from({ length: n }, (_, k) => ({ id: `livro${k * 7919}`, title: k % 3 ? `Livro ${k}` : `Introdução à programação, volume ${k}`, pages: 40 + (k * 37) % 900, ratio: [1.3, 1.414, 1.6, 0.5625][k % 4] }));
const views = [['spines'], ['covers', 'compacto'], ['covers', 'padrao'], ['covers', 'grande'], ['list']];

test('todo livro tem um lugar, sem sobrepor nem passar da largura', () => {
  for (const [view, size] of views) for (const n of [1, 5, 20, 100, 1000]) for (const width of [22, 60, 90, 160, 215]) {
    const { rows, index, height } = arrange([{ name: 'A', books: books(n), head: true }], { view, size, width });
    assert.equal(index.size, n);
    let y = 0;
    for (const row of rows) {
      assert.ok(row.y >= y - 1e-9 && row.books.length + (row.kind === 'head') > 0, 'linhas em ordem e nenhuma vazia');
      y = row.y + row.h;
      let end = 0;
      for (const b of row.books) {
        assert.ok(b.x >= end - 1e-9 && b.x + b.w <= width + 1e-6, `${view} ${n} ${width}: ${b.x} + ${b.w}`);
        if (view === 'spines') assert.ok(b.h <= BOOKS);
        end = b.x + b.w;
      }
    }
    assert.ok(Math.abs(y - height) < 1e-9);
  }
});

test('grupos pequenos dividem a linha, na ordem, e nenhum livro some', () => {
  const list = books(60), groups = list.slice(0, 20).map((d, k) => ({ name: `G${k}`, books: [d], head: true })).concat({ name: 'Grande', books: list.slice(20), head: true });
  for (const view of ['spines', 'covers', 'list']) for (const width of [22, 60, 90, 160]) {
    const { rows, index } = arrange(groups, { view, width });
    assert.equal(index.size, 60);
    assert.deepEqual(rows.filter((r) => r.kind === 'head').flatMap((r) => r.parts.map((p) => p.group)), groups.map((g) => g.name));
    for (const r of rows) { let end = 0; for (const b of r.books) { assert.ok(b.x >= end - 1e-9 && b.x + b.w <= width + 1e-6); end = b.x + b.w; } for (const p of r.parts) assert.ok(p.x + p.w <= width + 1e-6); }
    if (view !== 'list' && width >= 60) assert.ok(rows.filter((r) => r.kind === 'head').length < 12, 'várias por linha');
  }
});

test('a grade usa a largura sem esticar as capas', () => {
  for (const width of [60, 75, 90, 115, 160]) {
    const { books: row } = arrange([{ name: '', books: books(80) }], { view: 'covers', width }).rows[0], last = row.at(-1);
    assert.ok(width - last.x - last.w < 0.5 && last.w <= 11.21, `${width}: sobra ${width - last.x - last.w}`);
  }
});

test('poucas capas ficam à esquerda, com o mesmo passo de uma linha cheia', () => {
  const step = (n) => { const [row] = arrange([{ name: 'A', books: books(n) }], { view: 'covers', width: 90 }).rows; return row.books[1].x; };
  assert.equal(step(2), step(50));
});

test('a proporção da capa é a do livro', () => {
  for (const d of books(8)) { const { w, h } = facingSize(d); assert.ok(Math.abs(h / w - d.ratio) < 1e-9); }
  assert.ok(books(200).every((d) => spineSize(d).h >= 9.6));
});

test('as linhas à vista são achadas sem percorrer todas', () => {
  const { rows } = arrange([{ name: 'A', books: books(1000), head: true }], { view: 'covers', width: 90 });
  const [a, b] = between(rows, 200, 260);
  assert.ok(rows[a].y + rows[a].h >= 200 && rows[a - 1].y + rows[a - 1].h < 200);
  assert.ok(rows[b - 1].y <= 260 && rows[b].y > 260);
});

test('setas passam de linha e param nas pontas', () => {
  const list = books(30), plan = arrange([{ name: 'A', books: list, head: true }], { view: 'covers', width: 60 }), cols = plan.rows[1].books.length;
  assert.equal(neighbour(plan, list[cols - 1].id, 1), list[cols]);
  assert.equal(neighbour(plan, list[1].id, 2), list[1 + cols]);
  assert.equal(neighbour(plan, list[0].id, -1), null);
  assert.equal(neighbour(plan, list[0].id, -2), null);
});

test('lombadas: nada transborda nem some, em qualquer largura, densidade e quantidade', () => {
  for (const n of [1, 10, 50, 100, 600]) for (const width of [20, 40, 80, 150]) for (const gap of ['compact', 'comfort', 'airy']) for (const thick of ['pages', 'even']) {
    const { rows, index } = arrange([{ name: '', books: books(n) }], { view: 'bound', width, bound: { ...BOUND, gap, thick } });
    assert.equal(index.size, n);
    for (const r of rows) { let end = 0; for (const b of r.books) { assert.ok(b.x >= end - 1e-9 && b.x + b.w <= width + 1e-6); end = b.x + b.w; } }
  }
});
test('lombadas: a espessura cresce com as páginas, com limites', () => {
  const w = (pages) => boundSize({ id: 'a', pages, ratio: 1.4 }).w;
  assert.ok(w(100) < w(300) && w(300) < w(800)); assert.equal(w(1), w(40)); assert.equal(w(3000), w(9000));
  assert.ok(boundSize({ pages: 9, ratio: 0.6 }).h < boundSize({ pages: 9, ratio: 1.6 }).h);
});
test('lombadas: o autor encurta ou sai antes de o título ser cortado', () => {
  assert.equal(signature('Machado de Assis', 8), 'Machado de Assis'); assert.equal(signature('Machado de Assis', 4.5), 'M. de Assis'); assert.equal(signature('Machado de Assis', 2.4), 'Assis');
  assert.equal(signature('Ana Lima, João Reis', 8), 'Ana Lima');
  const thin = { w: 2.2, h: 11.5 };
  assert.deepEqual(letter({ title: 'Ética', author: 'Spinoza' }, thin), { lines: ['Ética'], by: 'Spinoza', beside: false });
  assert.deepEqual(letter({ title: 'Redes neurais hoje', author: 'Machado de Assis' }, thin), { lines: ['Redes neurais hoje'], by: '', beside: false });
  assert.equal(letter({ title: 'Redes neurais hoje', author: 'Machado de Assis' }, { w: 3.2, h: 11.5 }).by !== '', true);
  assert.match(letter({ title: 'Introdução à programação com exemplos práticos em Python', author: '' }, thin).lines[0], /…$/);
});
