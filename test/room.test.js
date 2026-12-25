import test from 'node:test';
import assert from 'node:assert/strict';
import { furnish, pose, bulk, viewOf, toScreen, FEW, NOOK } from '../src/room/plan.js';
import { tidyRoom, ROOM, ROOMS, SHELVES, thingsOf } from '../src/room/rooms.js';

const shelf = (n) => Array.from({ length: n }, (_, i) => ({ id: `livro${i}`, pages: [212, 96, 48, 624, 980, 240, 310, 1500][i % 8], ratio: [1.5, 1.33, 1.41, 0.7][i % 4] }));
const width = (d, it) => (it.lay ? bulk(d).h : bulk(d).t);

for (const style of Object.keys(SHELVES)) for (const n of [1, 5, 6, 7, 8, 20, 50, 100, 500]) for (const [aspect, low, narrow] of [[2.1, 2.6, false], [0.8, 0.8, true]]) test(`${style}, ${n} livros, ${narrow ? 'tela estreita' : 'tela larga'}: todos no lugar, uma vez, sem se atravessar`, () => {
  const books = shelf(n), plan = furnish(books, { aspect, low, narrow, style, things: ['lamp', 'plant'] });
  assert.deepEqual(plan.bays.flatMap((b) => b.items.map((it) => it.i)).sort((a, b) => a - b), books.map((_, i) => i));
  assert.equal(plan.facing, n <= FEW);
  if (style === 'surface') assert.equal(plan.rows, 1);
  assert.ok(plan.text >= -plan.wide / 2 && plan.right <= plan.wide / 2, 'legenda e prateleiras cabem na tela');
  assert.ok(Math.abs(plan.text + plan.right) < 1e-9, 'o conjunto fica no meio');
  for (const bay of plan.bays) {
    assert.ok(bay.items.length);
    if (plan.facing) continue;
    for (const it of bay.items) { const w = width(books[it.i], it) / 2; assert.ok(it.x - w >= plan.left - 0.01 && it.x + w <= plan.right + 0.01, `livro ${it.i} fora da tábua`); }
    for (const e of bay.ends) assert.ok(e.x + (e.nook ? NOOK : 0) <= plan.right + 0.01, 'o objeto cabe na tábua');
    for (const r of new Set(bay.items.map((it) => it.row))) {
      const line = bay.items.filter((it) => it.row === r && !it.lay && !it.tilt).sort((a, b) => a.x - b.x);
      for (let k = 1; k < line.length; k++) assert.ok(line[k].x - line[k - 1].x >= (width(books[line[k].i], line[k]) + width(books[line[k - 1].i], line[k - 1])) / 2 - 1e-6);
    }
  }
});
test('nenhuma prateleira fica quase vazia', () => {
  for (const n of [20, 33, 50, 100, 210, 500]) for (const style of Object.keys(SHELVES)) {
    const plan = furnish(shelf(n), { aspect: 2.1, low: 2.6, style, things: ['lamp'] }), used = plan.bays.flatMap((b) => b.ends.map((e) => (e.x - e.from + (e.nook ? NOOK : 0)) / (plan.right - plan.left)));
    assert.ok(Math.min(...used) > 0.4, `${style}, ${n} livros: ${used.map((v) => v.toFixed(2))}`);
  }
});
test('a conta da câmera põe a prateleira de baixo logo acima da legenda', () => {
  const plan = furnish(shelf(3), { aspect: 2, low: 2.6, things: [] }), size = { w: 1440, h: 900, head: 120, foot: 190 }, [x, y] = toScreen(viewOf(plan, size), size, 0, { x: 0, y: 0, z: 0.55 });
  assert.equal(x, 720);
  assert.ok(y > 590 && y < 710, `${y}`);
});
test('o escolhido abre espaço na fileira dele e ninguém sai do móvel', () => {
  const books = shelf(100), plan = furnish(books, { aspect: 1.8, things: ['lamp', 'plant'] });
  for (const bay of plan.bays) for (const { i } of bay.items) {
    const { items } = pose(plan, bay, books, i), me = items.find((it) => it.i === i);
    assert.ok(me.a < 0 && !me.lay && !me.tilt);
    for (const it of items) { const old = bay.items.find((o) => o.i === it.i); if (it.row !== me.row) assert.equal(it, old); else if (it !== me) assert.ok(it.x + width(books[it.i], it) / 2 <= plan.right + 0.13 && it.x - width(books[it.i], it) / 2 >= plan.left - 0.13, `${it.i} saiu ao abrir ${i}`); }
  }
});
test('o último da fileira se apoia no vizinho, sem atravessá-lo nem pairar', () => {
  const books = shelf(100), plan = furnish(books, { aspect: 1.8, things: ['lamp', 'plant'] });
  const leaning = plan.bays.flatMap((b) => b.items.filter((it) => it.tilt).map((it) => [it, b.items[b.items.indexOf(it) - 1]]));
  assert.ok(leaning.length);
  for (const [it, by] of leaning) {
    const m = bulk(books[it.i]), n = bulk(books[by.i]), s = Math.sin(it.tilt), c = Math.cos(it.tilt), foot = it.x - (m.t / 2) * c, face = (y) => foot - (y * s) / c, touch = Math.min(n.h, m.h * c);
    assert.ok(Math.abs(it.up - (m.t / 2) * s) < 1e-9, 'a quina de baixo encosta na tábua');
    const gap = face(touch) - (by.x + n.t / 2);
    assert.ok(gap >= -1e-6 && gap < 0.03, `folga ${gap}`);
  }
});
test('preferências do ambiente: o que não se reconhece volta ao padrão', () => {
  assert.deepEqual(tidyRoom(), ROOM);
  assert.deepEqual(tidyRoom({ place: '__proto__', shelf: 'constructor', gauge: 'x', light: 'x', warmth: 9, quality: 'ultra', surface: 4, things: 'tudo' }), ROOM);
  assert.deepEqual(tidyRoom({ things: ['plant', 'dragão'] }).things, ['plant']);
  assert.deepEqual(thingsOf(tidyRoom({ place: 'minimal', things: ['lamp'] })), []);
  assert.equal(Object.keys(ROOMS).length, 5);
});
