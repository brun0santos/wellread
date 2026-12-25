// A galeria, sem tela: onde cada livro fica conforme a distância do centro, e como o conjunto desliza.
// A posição é um número contínuo; livros não têm animação própria, só um lugar que depende dela.
import { ratio } from './rows.js';

const RUN = 18, FAR_RUN = 11; // rapidez da mola: um passo em ~350 ms; distâncias longas, mais calmas
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const HORIZON = 0.22; // altura dos olhos acima da mesa, em alturas de livro

/** Tamanho aparente a `a` posições do centro: 1, 0,9, 0,8, 0,7 e daí em diante cada vez menos diferença. */
export const sizeAt = (a) => (a < 1 ? 1 - 0.1 * (2 * a * a - a ** 3) : a < 3 ? 1 - 0.1 * a : 0.55 + 0.15 * Math.exp((3 - a) / 1.5));
/** Soma dos tamanhos de 1 até `a`: o espaço entre livros diminui junto com eles. */
const run = (a) => { const k = Math.min(a, 3), far = Math.max(0, a - 3); return k - 1 - 0.05 * (k * k - 1) + 0.55 * far + 0.225 * (1 - Math.exp(-far / 1.5)); };

/** Medidas do palco, em px. A altura do palco vem do CSS, em fração da janela; `tall` é a do maior livro.
    `reach`: quantos livros cabem inteiros de cada lado; os outros já saíram de cena. */
export function stageOf(width, height, rem = 16) {
  const base = Math.min(1.75 * rem, height * 0.09), tall = clamp(Math.min(height - base - 0.75 * rem, width * 0.95), 60, 1200);
  const room = { tall, base, deep: tall * 3, eye: height - base - tall * HORIZON };
  let reach = 1;
  const most = width > tall * 4.8 ? 4 : 3; // três de cada lado bastam; só uma janela muito larga pede mais
  while (reach < most && shownAt(reach + 1, tall * 0.35, tall) + tall * 0.3 * sizeAt(reach + 1) < width / 2 - rem) reach++;
  return { ...room, reach };
}
/** Distância do centro na tela, em px, para `a` ≥ 1. */
const shownAt = (a, half, tall) => half + tall * (0.28 + 0.38 * run(a));

/** Tamanho do livro na proporção da capa. Páginas deitadas, como as de slides, ocupam a largura. */
export function sizeOf(d, tall) {
  const h = Math.min(tall, tall * 0.8 * ratio(d));
  return { h, w: h / ratio(d), thick: tall * (0.026 + Math.min(1, (d.pages || 0) / 900) * 0.045) };
}

/** Lugar de um livro a `t` posições do centro. `half`: metade da largura do livro central.
    O tamanho vem só da profundidade; `x` e `y` descontam a perspectiva, para as bases ficarem numa linha só. */
export function placeOf(t, { tall, deep, half }) {
  const a = Math.abs(t), side = Math.sign(t), n = Math.min(a, 1), size = sizeAt(a), turned = n * n * (3 - 2 * n);
  const first = shownAt(1, half, tall), slope = first * 1.35, step = tall * 0.38 * 0.9;
  // Curva de Hermite: sai do centro depressa e chega ao lado já na velocidade dos demais, sem tranco.
  const x = a < 1 ? (n ** 3 - 2 * n * n + n) * slope + (3 * n * n - 2 * n ** 3) * first + (n ** 3 - n * n) * step : shownAt(a, half, tall);
  return { x: side * x / size, y: tall * HORIZON * (1 / size - 1), z: deep * (1 - 1 / size), turn: -side * (47 * turned + 11 * (1 - Math.exp(-Math.max(0, a - 1) / 2))), far: Math.min(0.3, 0.08 * turned + 0.06 * Math.max(0, a - 1)) };
}

/** Mola sem oscilação, resolvida de forma exata: não importa o tempo entre quadros, e mudar o alvo no meio não quebra o movimento. */
export function glide(m, target, dt) {
  const away = m.pos - target, run = Math.abs(away) > 5 ? FAR_RUN : (m.run ?? RUN), c = m.speed + run * away, e = Math.exp(-run * dt);
  m.run = Math.abs(away) > 5 ? FAR_RUN : Math.min(RUN, run + dt * 30);
  m.pos = target + (away + c * dt) * e;
  m.speed = (m.speed - run * c * dt) * e;
  return Math.abs(m.pos - target) < 0.002 && Math.abs(m.speed) < 0.02;
}

/**
 * A fila de lugares. Normalmente o lugar `s` guarda o livro `s + shift`. Num salto longo, os livros à vista ficam onde estão
 * e a vizinhança do destino é encostada logo depois: a passagem é curta e contínua, sem atravessar centenas de livros.
 */
export function lane(total) {
  let shift = 0, near = null, edge = 0, dir = 1;
  const joined = (slot) => !near || (slot - edge) * dir > 0;
  const at = (slot) => {
    const i = joined(slot) ? slot + shift : near.get(slot) ?? -1;
    return i >= 0 && i < total ? i : -1;
  };
  return {
    at, joined,
    get shift() { return shift; },
    slotOf: (i) => i - shift,
    get first() { return -shift; },
    get last() { return total - 1 - shift; },
    /** Lugar para onde ir até o livro `i`, partindo de `pos`. */
    aim(i, pos, reach) {
      const slot = i - shift, room = reach + 2;
      if (joined(slot) && Math.abs(slot - pos) <= room * 2) return slot;
      const seen = new Map();
      for (let s = Math.floor(pos) - room; s <= Math.ceil(pos) + room; s++) seen.set(s, at(s));
      const here = [0, 1, -1, 2, -2].map((k) => at(Math.round(pos) + k)).find((x) => x >= 0) ?? 0;
      dir = i >= here ? 1 : -1;
      edge = dir > 0 ? Math.ceil(pos) + room : Math.floor(pos) - room;
      near = seen;
      const to = edge + dir * (room + 1);
      shift = i - to;
      return to;
    },
    /** Parado: tudo à vista já é a vizinhança do destino. */
    rest() { near = null; },
    /** A mão segurou a fila no meio de um salto: ela passa a ser contínua a partir dali. */
    hold(slot) { const i = at(slot); if (near && i >= 0) shift = i - slot; near = null; },
  };
}
