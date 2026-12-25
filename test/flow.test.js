import test from 'node:test';
import assert from 'node:assert/strict';
import { stageOf, sizeOf, sizeAt, placeOf, glide, lane } from '../src/flow.js';

const room = { ...stageOf(1400, 480), half: 150 };

test('o centro fica de frente e os vizinhos se afastam sem voltar', () => {
  const c = placeOf(0, room);
  assert.deepEqual([c.x, c.y, Math.abs(c.z), Math.abs(c.turn)], [0, 0, 0, 0]);
  let before = c;
  for (let t = 0.02; t < 12; t += 0.02) {
    const p = placeOf(t, room), q = placeOf(-t, room);
    assert.ok(p.x > before.x && p.z <= before.z, `t=${t}`);
    assert.ok(Math.abs(p.x + q.x) < 1e-9 && Math.abs(p.turn + q.turn) < 1e-9);
    assert.ok(p.x - before.x < room.tall * 0.03, 'sem degraus');
    before = p;
  }
});

test('cada vizinho é menor que o anterior, e as bases ficam na mesma linha', () => {
  assert.deepEqual([0, 1, 2, 3].map((a) => +sizeAt(a).toFixed(3)), [1, 0.9, 0.8, 0.7]);
  for (let t = 0; t < 9; t += 0.25) {
    const p = placeOf(t, room), seen = room.deep / (room.deep - p.z), under = room.tall * 0.22;
    assert.ok(Math.abs(seen - sizeAt(t)) < 1e-9);
    assert.ok(Math.abs((under + p.y) * seen - under) < 1e-6);
  }
});

test('o palco mostra mais livros quando há largura, nunca menos de um de cada lado', () => {
  const reach = [390, 800, 1366, 1920, 3440].map((w) => stageOf(w, 480).reach);
  assert.deepEqual(reach, [...reach].sort((a, b) => a - b));
  assert.ok(reach[0] === 1 && reach.at(-1) <= 4);
});

test('a capa mantém a proporção e cabe no palco', () => {
  for (const r of [0.5, 0.5625, 1, 1.414, 2]) { const s = sizeOf({ ratio: r, pages: 100 }, 400); assert.ok(Math.abs(s.h / s.w - r) < 1e-9 && s.h <= 400 && s.w <= 321); }
});

test('a mola chega sem passar do alvo, com qualquer ritmo de quadros, e aceita mudar no meio', () => {
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
    const m = { pos: 0, speed: 0 };
    let time = 0;
    while (!glide(m, 1, dt)) { assert.ok(m.pos <= 1.0001); time += dt; assert.ok(time < 0.8); }
  }
  const m = { pos: 0, speed: 0 };
  for (let i = 0; i < 6; i++) glide(m, 3, 1 / 60);
  const { pos, speed } = m;
  glide(m, -1, 1 / 60);
  assert.ok(Math.abs(m.pos - pos) < Math.abs(speed) / 60 + 0.1, 'sem salto ao inverter');
});

test('salto longo: curto no caminho, certo no destino, e nada muda à vista', () => {
  const row = lane(1000), reach = 6;
  const seen = (pos) => Array.from({ length: 15 }, (_, k) => row.at(Math.round(pos) - 7 + k));
  let pos = 40;
  for (const i of [900, 300, 305, 0, 999, 500]) {
    const was = seen(pos), to = row.aim(i, pos, reach);
    assert.deepEqual(seen(pos), was);
    assert.ok(Math.abs(to - pos) < 24);
    assert.equal(row.at(to), i);
    for (let k = -reach; k <= reach; k++) assert.equal(row.at(to + k), i + k >= 0 && i + k < 1000 ? i + k : -1);
    const there = seen(to);
    row.rest();
    assert.deepEqual(seen(to), there);
    pos = to;
  }
});
