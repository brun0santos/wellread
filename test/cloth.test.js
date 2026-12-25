import test from 'node:test';
import assert from 'node:assert/strict';
import { dye, contrast } from '../src/cloth.js';

const paint = (...parts) => Uint8ClampedArray.from(parts.flatMap(([c, n]) => Array.from({ length: n }, () => [...c, 255]).flat()));
const hue = (s) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)); return r > g && r > b ? 'r' : g > b ? 'g' : 'b'; };

test('a cor principal é a que domina a capa', () => {
  assert.equal(hue(dye(paint([[40, 70, 150], 800], [[230, 220, 200], 200])).main), 'b');
  assert.equal(hue(dye(paint([[180, 40, 30], 700], [[20, 20, 20], 300])).main), 'r');
});
test('capa branca: faixa larga dá a cor; pouca cor vira detalhe', () => {
  assert.equal(hue(dye(paint([[255, 255, 255], 700], [[170, 30, 40], 300])).main), 'r');
  const little = dye(paint([[255, 255, 255], 950], [[170, 30, 40], 50]));
  assert.ok(contrast(little.main, '#ffffff') < 1.6); assert.equal(hue(little.second), 'r');
});
test('a letra tem contraste em qualquer capa', () => {
  for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) for (const other of [[255, 255, 255], [0, 0, 0], [200, 40, 40]]) {
    const { main, ink } = dye(paint([[r, g, b], 700], [other, 300]));
    assert.ok(contrast(main, ink) >= 4.5, `${r},${g},${b}: ${main} ${ink} ${contrast(main, ink).toFixed(2)}`);
  }
});
test('sem pixels não há cor', () => { assert.equal(dye(new Uint8ClampedArray(16)), null); });
test('o tom da capa se mantém: creme segue creme, cinza segue cinza', () => {
  for (const c of [[244, 239, 228], [150, 150, 150], [90, 110, 80], [120, 60, 70]]) {
    const { main } = dye(paint([c, 100])), got = [1, 3, 5].map((i) => parseInt(main.slice(i, i + 2), 16)), k = got[1] - c[1];
    got.forEach((v, i) => assert.ok(Math.abs(v - k - c[i]) <= 12, `${c} virou ${got}`));
  }
});
