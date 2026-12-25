import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nightPixels, isLineArt } from '../src/night.js';
import { contentBox, union, pad, FULL } from '../src/trim.js';

const paper = [38, 37, 33], ink = [235, 228, 214];
const night = (...rgb) => { const d = new Uint8ClampedArray([...rgb, 255]); nightPixels(d, paper, ink); return [...d]; };
const lum = ([r, g, b]) => [r, g, b].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('papel escuro: branco vira papel, preto vira tinta', () => {
  assert.deepEqual(night(255, 255, 255), [...paper, 255]);
  assert.deepEqual(night(0, 0, 0), [...ink, 255]);
});

test('papel escuro: texto colorido e cinza continua legível e com cor', () => {
  for (const c of [[0, 0, 255], [160, 20, 20], [0, 110, 40], [130, 0, 130], [90, 90, 90], [110, 110, 110]]) {
    assert.ok(contrast(night(...c), paper) >= 4.5, `${c} → ${night(...c)}`);
  }
  const blue = night(0, 0, 255), red = night(160, 20, 20);
  assert.ok(blue[2] - blue[0] > 40 && red[0] - red[2] > 40);
});

test('papel escuro: a ordem de claridade nunca se mistura', () => {
  let last = Infinity;
  for (let v = 0; v < 256; v++) { const l = lum(night(v, v, v)); assert.ok(l <= last); last = l; }
  // Letra preta sobre amarelo vivo e sobre azul-claro.
  assert.ok(contrast(night(0, 0, 0), night(255, 255, 0)) > 4.5);
  assert.ok(contrast(night(0, 0, 0), night(190, 215, 255)) > 4.5);
});

test('desenho em fundo branco é diferente de foto', () => {
  const fill = (f) => new Uint8ClampedArray(4 * 100).map((_, i) => (i % 4 === 3 ? 255 : f(i >> 2)));
  assert.equal(isLineArt(fill((i) => (i % 5 ? 255 : 30))), true);
  assert.equal(isLineArt(fill((i) => 40 + i)), false);
});

test('margens: acha o conteúdo, ignora página vazia e não corta fundo colorido', () => {
  const page = (paint, base = 255) => { const d = new Uint8ClampedArray(4 * 100 * 100).fill(base); paint?.(d); return d; };
  const box = contentBox(page((d) => { for (let y = 20; y < 80; y++) for (let x = 30; x < 70; x++) d[(y * 100 + x) * 4] = 0; }), 100, 100);
  assert.deepEqual(box, { x: 0.3, y: 0.2, w: 0.4, h: 0.6 });
  assert.equal(contentBox(page(), 100, 100), null);
  assert.equal(contentBox(page(null, 120), 100, 100), FULL);
  const all = pad(union(box, { x: 0.1, y: 0.5, w: 0.1, h: 0.1 }), 0.5, 0);
  assert.equal(all.x, 0); assert.ok(all.x + all.w <= 1 && Math.abs(all.h - 0.6) < 1e-9);
});
