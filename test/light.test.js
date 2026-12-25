import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nightMark, MARKS } from '../src/ink.js';
import { SCENES, TEXT, toneOf, illuminate, contrast, shade, ReadingClock } from '../src/light.js';

const PAPERS = {
  linho: ['#f6efe1', '#2f2a23', '#655b4c'], linhoTexto: ['#f6f0e4', '#38332b', '#655b4c'], branco: ['#fdfcf8', '#2b2925', '#625d54'], agua: ['#dfeaee', '#1f3039', '#465a64'],
  folha: ['#e2eadb', '#263026', '#4d5a4b'], pessego: ['#f6e3d6', '#38291f', '#69554a'], lilas: ['#e9e4f0', '#2c2738', '#575066'], noite: ['#262521', '#ebe4d6', '#bab4a8'], noiteTexto: ['#242320', '#dcd8ce', '#bab4a8'],
};
const lum = (c) => contrast(c, '#000000');

test('nenhuma combinação de luz deixa o texto difícil de ler', () => {
  for (const [name, [paper, ink, soft]] of Object.entries(PAPERS)) {
    for (let light = 20; light <= 100; light += 5) for (let warmth = 0; warmth <= 100; warmth += 5) {
      const out = illuminate({ paper, ink, soft }, toneOf({ light, warmth }, paper, ink)), where = `${name} ${light}% ${warmth}%`;
      assert.ok(contrast(out.ink, out.paper) >= TEXT - 0.15, `${where}: texto ${contrast(out.ink, out.paper).toFixed(2)}`);
      assert.ok(contrast(out.soft, out.paper) >= 4.4, `${where}: apoio`);
      // No livro a letra é a impressa: preto quase puro, sem correção possível.
      if (ink < paper) assert.ok(contrast(shade('#231f20', toneOf({ light, warmth }, paper, ink)), out.paper) >= 5.5, `${where}: impresso`);
    }
  }
});

test('cada passo da intensidade muda o papel; 100% neutra não muda nada', () => {
  for (const [paper, ink] of Object.values(PAPERS)) {
    assert.equal(shade(paper, toneOf({ light: 100, warmth: 0 }, paper, ink)), paper);
    let last = 0;
    for (let light = 20; light <= 100; light += 5) {
      const tone = toneOf({ light, warmth: 0 }, paper, ink), now = lum(shade(paper < ink ? ink : paper, tone));
      assert.ok(now > last); last = now;
    }
  }
});

test('a luz quente fica no creme, sem laranja', () => {
  const [r, g, b] = toneOf({ light: 100, warmth: 100 }, '#ffffff', '#000000');
  assert.ok(r > g && g > b && (r - b) / r <= 0.21);
  for (const [, { light, warmth }] of Object.values(SCENES)) assert.ok(light >= 20 && warmth <= 100);
});

test('o relógio conta só leitura, adia, e zera depois de uma ausência longa', () => {
  const clock = new ReadingClock(20);
  let now = 0;
  const run = (seconds, active) => { let rang = 0; for (let k = 0; k < seconds; k++) rang += clock.tick(now += 1000, active); return rang; };
  assert.equal(run(19 * 60 + 1, true), 0);
  assert.equal(run(4 * 60, false), 0);
  assert.equal(clock.left, 1, 'parado não conta');
  assert.equal(run(62, true), 1, 'avisa uma vez só');
  assert.equal(run(600, true), 0);
  clock.snooze();
  assert.equal(run(4 * 60, true), 0); assert.equal(run(61, true), 1);
  clock.reset(); run(10 * 60, true); run(5 * 60 + 1, false);
  assert.equal(clock.left, 20, 'cinco minutos longe já foram uma pausa');
  run(60, true); now += 3600e3; clock.tick(now, true);
  assert.equal(clock.left, 20, 'computador suspenso não é leitura');
});

test('no papel escuro o grifo aparece e a letra sobre ele continua legível', () => {
  const [paper, ink] = PAPERS.noite;
  for (const light of [20, 50, 100]) for (const color of Object.values(MARKS)) {
    const out = illuminate({ paper, ink }, toneOf({ light, warmth: 50 }, paper, ink)), mark = nightMark(color, out);
    assert.ok(contrast(mark, out.ink) >= 4.4, `${light}% ${color}: letra ${contrast(mark, out.ink).toFixed(2)}`);
    assert.ok(contrast(mark, out.paper) >= 1.3, `${light}% ${color}: grifo ${contrast(mark, out.paper).toFixed(2)}`);
  }
});
