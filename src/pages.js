// Texto em páginas. O livro é dividido em partes (em geral capítulos) e só a parte
// aberta fica montada, em colunas do tamanho da folha; virar é avançar uma coluna.
// As páginas do PDF correm seguidas dentro da parte, sem buracos entre elas.
import { h } from './ui.js';

const GAP = 48; // igual ao column-gap no CSS
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Pages {
  constructor({ book, article, parts, blocks, els, rangeOf, onChange }) {
    Object.assign(this, { book, article, parts, blocks, els, rangeOf, onChange });
    this.open = 0; this.screen = 0; this.screens = 1;
    this.pin = { i: 0, off: 0 }; // lugar do leitor; sobrevive a mudanças de tamanho
  }

  get first() { return this.open === 0 && this.screen === 0; }
  get last() { return this.open === this.parts.length - 1 && this.screen === this.screens - 1; }

  // Largura exata: arredondar somaria um desvio a cada tela de um capítulo longo.
  #step() { return this.parts[this.open].getBoundingClientRect().width + GAP; }

  #show(open, screen) {
    this.parts[this.open].classList.remove('open');
    this.open = open;
    const part = this.parts[open];
    part.classList.add('open');
    this.screens = Math.max(1, Math.round((part.scrollWidth + GAP) / this.#step()));
    this.screen = Math.min(screen, this.screens - 1);
    this.article.scrollLeft = this.screen * this.#step();
  }

  #locate(i, off = 0) {
    const open = this.parts.indexOf(this.els[i].closest('.part'));
    if (open !== this.open || !this.parts[open].classList.contains('open')) this.#show(open, 0);
    const range = off && this.blocks[i].kind !== 'fig' ? this.rangeOf(i, off, off + 1) : null;
    const rect = (range || this.els[i]).getClientRects()[0] || this.els[i].getBoundingClientRect();
    const left = rect.left - this.parts[open].getBoundingClientRect().left;
    return { open, screen: Math.max(0, Math.floor((left + 4) / this.#step())) };
  }

  /** Vai até um ponto do texto. */
  goTo(i, off = 0, animate = false) {
    const from = [this.open, this.screen];
    const old = animate && this.#copy();
    const to = this.#locate(i, off);
    this.#show(to.open, to.screen);
    this.pin = { i, off };
    const dir = Math.sign(this.open - from[0] || this.screen - from[1]);
    if (old && dir) this.#flip(dir, old);
    this.onChange();
  }

  /** Refaz a divisão depois de mudar letra, janela ou painel. */
  reflow() {
    this.#finish();
    const to = this.#locate(this.pin.i, this.pin.off);
    this.#show(to.open, to.screen);
    this.onChange();
  }

  turn(dir) {
    if (dir > 0 ? this.last : this.first) return;
    this.#finish();
    const old = this.#copy();
    if (dir > 0) this.screen < this.screens - 1 ? this.#show(this.open, this.screen + 1) : this.#show(this.open + 1, 0);
    else this.screen > 0 ? this.#show(this.open, this.screen - 1) : this.#show(this.open - 1, Infinity);
    this.pin = this.#top();
    this.#flip(dir, old);
    this.onChange();
  }

  #visible() {
    const box = this.article.getBoundingClientRect();
    const inside = (r) => r.left > box.left - 4 && r.left < box.right - 4;
    const out = [];
    for (const el of this.parts[this.open].querySelectorAll('[data-i]:not(.fig)')) {
      const rects = [...el.getClientRects()];
      if (rects.some(inside)) out.push({ i: +el.dataset.i, starts: inside(rects[0]) });
    }
    return out;
  }

  /** Bloco em leitura: o primeiro que começa nesta tela. */
  current() {
    const seen = this.#visible();
    return (seen.find((x) => x.starts) || seen[0])?.i ?? this.pin.i;
  }

  /** O que esta tela mostra: do primeiro caractere ao último bloco. */
  view() {
    const seen = this.#visible(), box = this.article.getBoundingClientRect();
    const from = this.#top(), to = seen.at(-1)?.i ?? from.i;
    const pieces = (section) => [...section.getClientRects()].filter((r) => r.height > 1);
    return {
      from, to,
      /** Em que pedaço de uma página do PDF a tela está. */
      piece: (section) => { const r = pieces(section); return { at: r.findIndex((x) => x.left > box.left - 4 && x.left < box.right - 4), of: r.length }; },
    };
  }

  // Primeiro caractere da tela, mesmo no meio de um parágrafo longo.
  #top() {
    const head = this.#visible()[0];
    if (!head) return this.pin;
    if (head.starts || this.blocks[head.i].kind === 'fig') return { i: head.i, off: 0 };
    const edge = this.article.getBoundingClientRect().left - 4;
    let lo = 0, hi = this.blocks[head.i].text.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const rect = this.rangeOf(head.i, mid, mid + 1)?.getBoundingClientRect();
      if (rect && rect.left >= edge) hi = mid; else lo = mid + 1;
    }
    return { i: head.i, off: lo };
  }

  /* ---------- folha animada ---------- */

  #copy() {
    if (calm.matches || !this.parts[this.open].classList.contains('open')) return null;
    const section = this.parts[this.open];
    const twin = section.cloneNode(true);
    const drawn = section.querySelectorAll('canvas');
    twin.querySelectorAll('canvas').forEach((c, k) => { if (drawn[k].width) c.getContext('2d').drawImage(drawn[k], 0, 0); });
    const shell = this.article.cloneNode(false);
    shell.append(twin);
    return { shell, left: this.article.scrollLeft };
  }

  #flip(dir, old) {
    if (!old) return;
    const face = dir > 0 ? old : this.#copy();
    const shade = h('i');
    const leaf = h('div', { class: 'leaf' }, h('div', { class: 'front' }, face.shell, shade), h('div', { class: 'back' }));
    // Ao voltar, a página antiga fica embaixo enquanto a anterior pousa sobre ela.
    const under = dir < 0 && h('div', { class: 'under' }, old.shell);
    const layer = h('div', { class: 'flip-layer', 'aria-hidden': 'true', inert: true }, under, leaf);
    this.book.append(layer);
    face.shell.scrollLeft = face.left;
    if (under) old.shell.scrollLeft = old.left;

    const pose = (deg, skew) => `perspective(2200px) rotateY(${deg}deg) skewY(${skew}deg)`;
    const frames = [{ transform: pose(0, 0) }, { transform: pose(-70, -3), offset: 0.45 }, { transform: pose(-180, 0) }];
    const timing = { duration: 700, easing: 'ease-in-out', fill: 'both', direction: dir > 0 ? 'normal' : 'reverse' };
    shade.animate([{ opacity: 0 }, { opacity: 0.45, offset: 0.5 }, { opacity: 0.45 }], timing);
    const motion = leaf.animate(frames, timing);
    this.layer = layer;
    motion.finished.then(() => { layer.remove(); if (this.layer === layer) this.layer = null; }, () => {});
  }

  // Quem vira rápido não espera a animação anterior.
  #finish() { this.layer?.remove(); this.layer = null; }
  destroy() { this.#finish(); }
}
