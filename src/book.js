// O livro aberto sobre a mesa: páginas reais do PDF em 3D, folha que se curva
// e pode ser puxada com o mouse, zoom, lente e tinta.
import { h } from './ui.js';
import { draw } from './pdf.js';
import { homography } from './geometry.js';
import { drawStroke, nightMark, MARKS } from './ink.js';
import { nightPage } from './night.js';
import { FULL, contentBox, union, pad } from './trim.js';

const STRIPS = 14;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** A fita de uma página, no canto de cima de fora. Fica por cima da folha: o PDF nunca muda.
    Com o mouse ou o dedo, quem decide é o gesto na página (reader.js), para puxar a folha pelo canto continuar valendo. */
export function ribbon(side, toggle) {
  const el = h('button', { class: `ribbon ${side}`, hidden: true, 'aria-pressed': 'false', onclick: (e) => { if (!e.detail) toggle(+el.dataset.page); }, onmousedown: (e) => e.preventDefault(), onpointerleave: () => el.classList.remove('spent') }, h('i'));
  return el;
}
export function tag(el, no, on, name = `página ${no}`) {
  el.hidden = !no;
  if (!no) return;
  if (+el.dataset.page !== no) el.classList.remove('spent');
  el.dataset.page = no;
  el.setAttribute('aria-pressed', `${!!on}`);
  el.setAttribute('aria-label', `Marcador da ${name}`);
}
export function pull(el, on) {
  // Depois de tirar, a fita translúcida espera o mouse sair: senão pareceria que nada mudou.
  el.classList.toggle('spent', !on);
  if (calm.matches) return;
  const tape = el.firstChild, up = { transform: 'translateY(-104%)', opacity: 1 }, down = { transform: 'none', opacity: 1 };
  tape.getAnimations().forEach((a) => { if (!(a instanceof CSSTransition)) a.cancel(); });
  tape.animate(on ? [up, { transform: 'translateY(4%)', opacity: 1, offset: 0.7 }, down] : [down, up], { duration: on ? 380 : 220, easing: on ? 'cubic-bezier(.22, 1, .36, 1)' : 'cubic-bezier(.5, 0, .9, .5)' });
}

export class Book {
  constructor({ source, total, hooks, fit = 'janela', trim = null }) {
    Object.assign(this, { source, total, hooks, fit, trim });
    this.areas = new Map(); // parte visível de cada página, com as margens aparadas
    this.page = 1; this.zoom = 1; this.pan = [0, 0]; this.ratio = this.sheet = 1.414;
    this.bases = new Map(); this.sizes = new Map(); this.flip = null; this.lens = false; this.dead = false;

    const face = (side) => {
      const canvas = h('canvas', { role: 'img' });
      const el = h('div', { class: `face ${side}` }, canvas, h('i', { class: 'gutter' }));
      return { el, canvas, ribbon: ribbon(side, (no) => this.hooks.mark(no)) };
    };
    this.left = face('left'); this.right = face('right');
    this.corners = ['0 0', '100% 0', '100% 100%', '0 100%'].map((p) => { const [l, t] = p.split(' '); return h('u', { style: `left:${l};top:${t}` }); });
    this.stackL = h('div', { class: 'stack l' }); this.stackR = h('div', { class: 'stack r' });
    this.plane = h('div', { class: 'plane' }, h('div', { class: 'cover' }), this.stackL, this.stackR,
      this.left.el, this.right.el, h('div', { class: 'crease' }), this.left.ribbon, this.right.ribbon, ...this.corners);
    this.glass = h('div', { class: 'glass', hidden: true, 'aria-hidden': 'true' }, h('canvas'));
    this.el = h('div', { class: 'stage' }, this.plane, this.glass);
    this.watch = new ResizeObserver(() => { if (!this.moving) this.layout(); });
    this.watch.observe(this.el);
  }

  /* ---------- medidas ---------- */

  get two() { return this.columns === 2; }
  pair(page = this.page) {
    if (!this.two) return [null, page];
    const l = page - (page % 2);
    return [l >= 1 ? l : null, l + 1 <= this.total ? l + 1 : null];
  }
  get label() { const p = this.pair().filter(Boolean); return this.hooks.label(p); }

  async start(page) {
    const { pdf } = await this.source;
    this.pdf = pdf;
    const first = await pdf.getPage(Math.min(2, this.total));
    const v = first.getViewport({ scale: 1 });
    this.sheet = v.height / v.width;
    this.page = page;
    this.layout();
  }

  layout(quiet = false) {
    if (!this.pdf || !this.el.clientWidth) return;
    const W = this.el.clientWidth, H = this.el.clientHeight;
    const small = W < 700, area = this.trim || FULL;
    this.ratio = clamp((this.sheet * area.h) / area.w, 0.5, 1.9);
    // Livro físico, duas páginas planas ou uma só: muda a moldura, nunca as medidas da página.
    const kind = this.hooks.layout();
    this.flat = kind !== 'livro';
    const roomW = W - (small ? 40 : 80), roomH = H - 24;
    // Duas páginas só quando cabem sem encolher demais.
    this.columns = kind !== 'uma' && !small && W > H * 0.95 && this.total > 1 ? 2 : 1;
    this.pw = Math.floor(Math.min(roomW / this.columns, roomH / this.ratio));
    this.ph = Math.floor(this.pw * this.ratio);
    Object.assign(this.plane.style, { width: `${this.pw * this.columns}px`, height: `${this.ph}px` });
    this.plane.style.setProperty('--pw', `${this.pw}px`);
    this.el.classList.toggle('single', !this.two);
    this.el.classList.toggle('flat', this.flat);
    if (this.flip) this.#endFlip();
    this.fits = { janela: 1, largura: (W - (small ? 16 : 40)) / (this.pw * this.columns), altura: roomH / this.ph };
    for (const k in this.fits) this.fits[k] = this.fits[k] < 1.03 ? 1 : clamp(this.fits[k], 1, 4);
    if (this.fit && this.zoom !== this.fits[this.fit]) { this.zoom = this.fits[this.fit]; this.hooks.onZoom?.(this.zoom); }
    this.place();
    if (!quiet) this.refresh();
  }

  /** O espaço à volta mudou (`change`): o livro desliza até o novo lugar e tamanho. As páginas já
      desenhadas são esticadas durante o caminho; o PDF só é redesenhado, nítido, na chegada. */
  settle(change, ms = 360) {
    const drawn = this.pdf && this.pw && this.el.clientWidth;
    const from = drawn && this.plane.getBoundingClientRect(), was = { pw: this.pw, two: this.two };
    this.motion?.cancel();
    this.moving = true;
    this.plane.classList.add('still');
    change();
    if (!drawn) { this.moving = false; this.plane.classList.remove('still'); return; }
    if (this.flip) this.#endFlip();
    this.layout(true);
    // Quem estava ampliado continua olhando para o mesmo ponto.
    if (this.zoom > 1) { this.pan = this.pan.map((v) => (v * this.pw) / was.pw); this.place(); }
    if (was.two !== this.two) this.paint();
    const to = this.plane.getBoundingClientRect(), box = this.el.getBoundingClientRect(), k = from.width / to.width;
    const shift = (a, b, c) => a - (c + k * (b - c));
    const [dx, dy] = [shift(from.x + from.width / 2, to.x + to.width / 2, box.x + box.width / 2), shift(from.y + from.height / 2, to.y + to.height / 2, box.y + box.height / 2)];
    const end = this.plane.style.transform;
    const arrive = () => {
      if (this.motion !== motion || this.dead) return;
      this.moving = false; this.motion = null;
      this.plane.classList.remove('still');
      this.layout();
    };
    const motion = this.motion = this.plane.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k}) ${end}` }, { transform: end }], { duration: calm.matches || was.two !== this.two ? 0 : ms, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    motion.finished.then(arrive, () => {});
  }
  /** Ajuste à janela, à largura ou à altura; continua valendo quando a janela muda. */
  setFit(fit) { this.pan = [0, 1e5]; this.setZoom(this.fits[fit], fit); }

  place() {
    const max = [Math.max(0, (this.plane.offsetWidth * this.zoom - this.el.clientWidth) / 2 + 24), Math.max(0, (this.ph * this.zoom - this.el.clientHeight) / 2 + 24)];
    this.pan = this.pan.map((v, i) => (this.zoom > 1 ? clamp(v, -max[i], max[i]) : 0));
    const tilt = this.zoom > 1 || !this.two || this.flat ? 0 : 3;
    this.plane.style.transform = `translate(${this.pan[0]}px, ${this.pan[1]}px) scale(${this.zoom}) rotateX(${tilt}deg)`;
    this.el.classList.toggle('zoomed', this.zoom > 1);
  }
  setZoom(z, fit = null) {
    this.fit = fit;
    this.zoom = fit ? z : clamp(Math.round(z * 100) / 100, 1, 4);
    this.place();
    clearTimeout(this.sharpen);
    this.sharpen = setTimeout(() => !this.dead && this.refresh(), 250);
    this.hooks.onZoom?.(this.zoom);
  }

  #map() { return homography(this.corners.map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top]; })); }
  /** Ponto da tela → { page, x, y } com x e y em fração da página impressa. */
  locate(cx, cy, page) {
    const [u, v] = this.#map().toPlane(cx, cy);
    const col = u * this.columns;
    const pair = this.pair();
    const side = page ? (pair[0] === page ? 0 : 1) : this.two && col < 1 ? 0 : 1;
    const no = page || pair[side];
    const fit = this.#fit(no);
    const px = (this.two ? col - side : col) * this.pw, py = v * this.ph;
    return { page: no, u: col, x: (px - fit.x) / fit.w, y: (py - fit.y) / fit.h, on: u >= 0 && u <= 1 && v >= 0 && v <= 1 };
  }
  /** Retângulo (em pontos do PDF) → posição na tela. */
  screenRect([page, x0, y0, x1, y1]) {
    const side = this.pair().indexOf(page), s = this.size(page), fit = this.#fit(page);
    if (side < 0) return null;
    const at = (x, y) => this.#map().toScreen(((this.two ? side : 0) * this.pw + fit.x + (x / s.w) * fit.w) / (this.pw * this.columns), (fit.y + (y / s.h) * fit.h) / this.ph);
    const [a, b] = [at(x0, y0), at(x1, y1)];
    return new DOMRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  }
  size(no) { return this.sizes.get(no) || { w: 595, h: 595 * this.sheet }; }
  // Onde a página inteira cai em relação à folha. Tudo (papel, traços, grifos, cliques) passa por aqui,
  // então aparar margens muda o enquadramento sem mexer em nenhuma coordenada.
  #fit(no, W = this.pw, H = this.ph) {
    const s = this.size(no), a = this.trim ? this.areas.get(no) || this.trim : FULL;
    const k = Math.min(W / (s.w * a.w), H / (s.h * a.h));
    return { x: (W - s.w * a.w * k) / 2 - a.x * s.w * k, y: (H - s.h * a.h * k) / 2 - a.y * s.h * k, w: s.w * k, h: s.h * k };
  }

  /** Mede as margens numa amostra de páginas. Devolve a caixa comum, ou null se há pouco a ganhar. */
  async measure() {
    const n = Math.min(32, this.total), list = new Set(this.pair().filter(Boolean));
    for (let i = 0; i < n; i++) list.add(1 + Math.round((i * (this.total - 1)) / Math.max(1, n - 1)));
    let box = null;
    for (const no of list) {
      const c = h('canvas');
      await draw(this.pdf, no, c, 200 / (devicePixelRatio || 1));
      if (this.dead) return null;
      box = union(box, this.#content(c));
    }
    box = box && pad(box);
    return box && box.w * box.h < 0.94 ? box : null;
  }
  #content(canvas) {
    const w = 200, ht = Math.max(4, Math.round((w * canvas.height) / canvas.width));
    const ctx = h('canvas', { width: w, height: ht }).getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, w, ht);
    return contentBox(ctx.getImageData(0, 0, w, ht).data, w, ht);
  }
  setTrim(box) {
    this.trim = box;
    this.areas.clear(); this.bases.clear();
    this.left.no = this.right.no = null;
    this.layout();
  }

  /* ---------- desenho das páginas ---------- */

  #quality() { return Math.min(3.2, (this.flat || !this.two ? 1.2 : Math.max(1.2, 1.9 / (devicePixelRatio || 1))) * this.zoom * (this.lens ? 1.7 : 1)); }

  #base(no) {
    const quality = this.#quality(), key = `${no}@${Math.round(this.pw * quality)}`;
    const hit = this.bases.get(key);
    if (hit) { this.bases.delete(key); this.bases.set(key, hit); return hit; }
    const entry = { no, canvas: null };
    entry.ready = (async () => {
      const page = await this.pdf.getPage(no);
      const v = page.getViewport({ scale: 1 });
      this.sizes.set(no, { w: v.width, h: v.height });
      const canvas = h('canvas'), colors = this.hooks.colors();
      await draw(this.pdf, no, canvas, Math.min(4000, this.#fit(no).w * quality));
      if (this.trim) {
        // Se esta página passa da caixa comum (figura larga, traço na margem), ela mostra o que tem.
        const pts = this.hooks.inks(no).flatMap((k) => k.points), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const drawn = pts.length ? { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } : null;
        const own = union(this.#content(canvas), drawn);
        this.areas.set(no, own ? union(this.trim, pad(own, 0.015, 0.01)) : this.trim);
      }
      // A página guardada é sem luz; a luz entra na composição, para o controle responder na hora.
      entry.figures = this.hooks.figures(no, v.width, v.height);
      if (colors.dark) entry.figures = await nightPage(canvas, colors.base, entry.figures);
      else {
        const ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = colors.base.paper;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = 'source-over';
      }
      entry.canvas = canvas;
    })().catch((e) => { this.bases.delete(key); if (!this.dead) console.error(e); });
    this.bases.set(key, entry);
    // Guarda poucas páginas: cada uma ocupa vários megabytes.
    const keep = this.zoom > 1 || this.lens ? 5 : 10;
    for (const k of [...this.bases.keys()].slice(0, -keep)) this.bases.delete(k);
    return entry;
  }

  // Enquanto a versão nítida não chega, vale a que já existe.
  #entry(no) { const e = this.#base(no); return e.canvas ? e : [...this.bases.values()].findLast((x) => x.no === no && x.canvas); }
  #ready(no) { return this.#entry(no)?.canvas; }

  /** Página pronta: papel, grifos e traços, em um canvas só. */
  #compose(no, extra) {
    const colors = this.hooks.colors(), night = colors.dark && colors;
    const out = h('canvas');
    const ready = no && this.#ready(no);
    const scale = ready ? ready.width / this.#fit(no).w : 1;
    out.width = Math.round(this.pw * scale); out.height = Math.round(this.ph * scale);
    const ctx = out.getContext('2d');
    ctx.fillStyle = colors.paper;
    ctx.fillRect(0, 0, out.width, out.height);
    if (!no) return out;
    const fit = this.#fit(no, out.width, out.height), s = this.size(no);
    if (ready) ctx.drawImage(ready, fit.x, fit.y, fit.w, fit.h);
    // Luz sobre papel e letra. As figuras que o PDF deixa separar ficam de fora; numa página
    // digitalizada tudo é uma imagem só, e a luz pega a página inteira.
    if (ready && colors.glow) {
      ctx.save();
      const skip = colors.figures ? [] : this.#entry(no).figures;
      if (skip.length) {
        ctx.beginPath(); ctx.rect(0, 0, out.width, out.height);
        for (const [x, y, w, ht] of skip) ctx.rect(fit.x + x * fit.w, fit.y + y * fit.h, w * fit.w, ht * fit.h);
        ctx.clip('evenodd');
      }
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = colors.glow;
      ctx.fillRect(fit.x, fit.y, fit.w, fit.h);
      ctx.restore();
    }
    for (const { color, rects, alpha = 1 } of this.hooks.marks(no)) {
      const tone = MARKS[color] || color;
      ctx.globalCompositeOperation = night ? 'lighten' : 'multiply';
      ctx.globalAlpha = night ? 1 : 0.9 * alpha;
      ctx.fillStyle = night ? nightMark(tone, night, alpha) : tone;
      for (const [, x0, y0, x1, y1] of rects) {
        ctx.fillRect(fit.x + (x0 / s.w) * fit.w, fit.y + (y0 / s.h) * fit.h, ((x1 - x0) / s.w) * fit.w, ((y1 - y0) / s.h) * fit.h);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    for (const st of this.hooks.inks(no)) drawStroke(ctx, st, fit, night);
    if (extra) drawStroke(ctx, extra, fit, night);
    return out;
  }

  #put(face, no) {
    // Trocar a cor do papel não pisca: a página antiga fica até a nova estar pronta.
    if (no && face.no === no && !this.#ready(no)) return;
    const c = this.#compose(no);
    face.canvas.width = c.width; face.canvas.height = c.height;
    face.canvas.getContext('2d').drawImage(c, 0, 0);
    face.canvas.setAttribute('aria-label', no ? `${this.hooks.named(no)} do livro` : 'Folha em branco');
    face.no = no;
    tag(face.ribbon, no, this.hooks.bookmarked(no), no ? this.hooks.inText(no) : '');
    face.el.classList.toggle('blank', !no);
  }

  /** Redesenha o que está à vista, sem renderizar o PDF de novo. */
  paint() {
    if (!this.pdf || !this.pw || this.flip) return;
    const [l, r] = this.pair();
    if (this.two) this.#put(this.left, l);
    this.#put(this.right, r);
    if (this.lens && this.lastPointer) this.#lookAt(...this.lastPointer);
  }

  /** A fita entra ou sai na página `no`, como quem a puxa pela borda de cima. */
  tie(no) {
    const face = [this.left, this.right][this.two ? this.pair().indexOf(no) : 1];
    if (!face || this.flip) return;
    const on = this.hooks.bookmarked(no);
    tag(face.ribbon, no, on);
    pull(face.ribbon, on);
  }
  /** Um leve puxão, para o olho achar a fita ao chegar numa página marcada. */
  nod(no) {
    const face = this.flip ? null : [this.left, this.right][this.two ? this.pair().indexOf(no) : 1];
    if (face && !calm.matches) face.ribbon.firstChild.animate([{ transform: 'none' }, { transform: 'translateY(.3rem)', offset: 0.35 }, { transform: 'none' }], { duration: 420, easing: 'ease-in-out' });
  }

  async refresh() {
    if (!this.pdf || !this.pw) return;
    const mine = (this.pass = (this.pass || 0) + 1);
    this.paint();
    const done = (this.page - 1) / Math.max(1, this.total - 1);
    const thick = Math.min(7, 1.5 + this.total / 40);
    this.plane.style.setProperty('--tl', `${this.two ? 1.5 + thick * done : 0}px`);
    this.plane.style.setProperty('--tr', `${1.5 + thick * (1 - done)}px`);
    for (const no of this.pair().filter(Boolean)) {
      const e = this.#base(no);
      if (e.canvas) continue;
      await e.ready;
      if (mine !== this.pass || this.dead) return;
      this.paint();
    }
    // Deixa as vizinhas prontas para a folha já virar desenhada.
    if (this.zoom === 1) for (const d of [1, -1]) for (const no of this.#next(d)?.pages || []) {
      await this.#base(no).ready;
      if (mine !== this.pass || this.dead) return;
    }
  }
  repaintColors() { this.bases.clear(); this.refresh(); }

  /** Desenho ao vivo enquanto a caneta está na página. */
  sketch(no, stroke) {
    const face = this.pair()[0] === no && this.two ? this.left : this.right;
    const c = (this.live ??= this.#compose(no));
    const ctx = face.canvas.getContext('2d'), colors = this.hooks.colors();
    ctx.drawImage(c, 0, 0);
    drawStroke(ctx, stroke, this.#fit(no, c.width, c.height), colors.dark && colors);
  }
  endSketch() { this.live = null; this.paint(); }

  /* ---------- virar a folha ---------- */

  #next(dir) {
    const to = this.two ? this.page - (this.page % 2) + dir * 2 : this.page + dir;
    if (to > this.total || (this.two ? to < 0 : to < 1)) return null;
    const page = Math.max(1, to);
    return { page, pages: this.pair(page).filter(Boolean) };
  }
  can(dir) { return !!this.#next(dir); }

  #slices(front, back, tied) {
    const w = this.pw / STRIPS;
    let inner = null;
    const strips = [];
    for (let k = STRIPS - 1; k >= 0; k--) {
      const side = (src, flipped) => {
        const c = h('canvas');
        const sw = src.width / STRIPS;
        c.width = Math.ceil(sw) + 1; c.height = src.height;
        c.getContext('2d').drawImage(src, (flipped ? STRIPS - 1 - k : k) * sw - (flipped ? 1 : 0), 0, sw + 1, src.height, 0, 0, c.width, c.height);
        const shade = h('i');
        // A fita viaja com a folha: fica na tira de fora, por cima do desenho da página.
        const tape = k === STRIPS - 1 && tied[flipped ? 1 : 0] && h('span', { class: `ribbon ${flipped ? 'left' : 'right'}`, 'aria-pressed': 'true' }, h('i'));
        return { el: h('div', { class: flipped ? 'under' : 'over' }, c, tape, shade), shade };
      };
      const f = side(front, false), b = side(back, true);
      const strip = h('div', { class: 'strip', style: `width:${w}px;left:${k ? w : 0}px` }, f.el, b.el, inner);
      strips.unshift({ el: strip, f: f.shade, b: b.shade });
      inner = strip;
    }
    return { leaf: h('div', { class: 'leaf' }, inner), strips };
  }

  // t = 0: folha à direita; t = 1: folha à esquerda.
  #pose(t) {
    const f = this.flip;
    f.t = t;
    // Na ida a ponta se adianta e a folha enrola; na volta ela cai atrasada.
    const curl = -Math.sin(2 * Math.PI * t) * 52 - Math.sin(Math.PI * t) * 14;
    let angle = -180 * t - curl * 0.5;
    if (t <= 0 || t >= 1) angle = -180 * t;
    let total = angle;
    f.strips.forEach((s, k) => {
      const turn = k ? curl / (STRIPS - 1) : angle;
      if (k) total += turn;
      s.el.style.transform = `rotateY(${turn}deg)`;
      const lit = Math.abs(Math.sin((total * Math.PI) / 180));
      s.f.style.opacity = 0.26 * lit; s.b.style.opacity = 0.32 * lit;
    });
    f.shadow.style.opacity = Math.sin(Math.PI * t) * 0.32;
  }

  #beginFlip(dir) {
    const next = this.#next(dir);
    if (!next) return false;
    const from = this.pair(), to = this.pair(next.page);
    // A folha tem na frente a página da direita e no verso a da esquerda seguinte.
    const sides = [dir > 0 ? from[1] : to[1], this.two ? (dir > 0 ? to[0] : from[0]) : null];
    const [front, back] = sides.map((no) => this.#compose(no));
    const { leaf, strips } = this.#slices(front, back, sides.map((no) => no && this.hooks.bookmarked(no)));
    const shadow = h('div', { class: 'cast' });
    this.flip = { dir, next, strips, leaf, shadow };
    if (dir > 0) this.#put(this.right, to[1]);
    else if (this.two) this.#put(this.left, to[0]);
    this.#pose(dir > 0 ? 0 : 1);
    this.plane.append(shadow, leaf);
    return true;
  }
  #endFlip(done = true) {
    const f = this.flip;
    if (!f) return;
    cancelAnimationFrame(f.frame);
    f.leaf.remove(); f.shadow.remove();
    this.flip = null;
    if (done) { this.page = f.next.page; this.hooks.onPage(this.page); }
    this.refresh();
  }
  #run(target, ms) {
    const f = this.flip, start = f.t, t0 = performance.now();
    const step = (now) => {
      if (this.flip !== f) return;
      const k = clamp((now - t0) / ms, 0, 1);
      this.#pose(start + (target - start) * ease(k));
      if (k < 1) f.frame = requestAnimationFrame(step);
      else this.#endFlip(target === (f.dir > 0 ? 1 : 0));
    };
    f.frame = requestAnimationFrame(step);
  }

  turn(dir) {
    if (this.flip) this.#endFlip();
    const next = this.#next(dir);
    if (!next || !this.pdf) return;
    if (calm.matches || this.flat || this.zoom > 1) { this.page = next.page; this.pan = [0, this.zoom > 1 ? 1e5 : 0]; this.place(); this.hooks.onPage(this.page); this.refresh(); return; }
    if (this.#beginFlip(dir)) this.#run(dir > 0 ? 1 : 0, 680);
  }

  goTo(page) {
    page = clamp(page, 1, this.total);
    if (this.flip) this.#endFlip();
    const now = this.pair(), to = this.pair(page);
    if (now[0] === to[0] && now[1] === to[1]) return;
    const dir = page > this.page ? 1 : -1;
    const near = this.#next(dir);
    if (near && this.pair(near.page).join() === to.join()) return this.turn(dir);
    this.page = page;
    this.hooks.onPage(page);
    this.refresh();
  }

  /** Abre numa página sem animar. */
  jump(page) { this.page = clamp(page, 1, this.total); if (this.flip) this.#endFlip(false); this.refresh(); }

  /** Puxar a folha com o ponteiro. */
  drag(startX, startY) {
    const u0 = this.locate(startX, startY).u;
    let last = [startX, performance.now()], speed = 0, active = false;
    return {
      move: (x, y) => {
        const now = performance.now();
        speed = (x - last[0]) / Math.max(1, now - last[1]); last = [x, now];
        if (!active) {
          if (Math.abs(x - startX) < 8 || calm.matches || this.flat) return active;
          if (this.flip) this.#endFlip();
          active = this.#beginFlip(x < startX ? 1 : -1);
        }
        if (active && this.flip) {
          const u = this.locate(x, y).u, span = this.two ? 2 : 1.2;
          const t = this.flip.dir > 0 ? (u0 - u) / Math.max(0.6, this.two ? u0 : span) : 1 - (u - u0) / Math.max(0.6, span - u0);
          this.#pose(clamp(t, 0.001, 0.999));
        }
        return active;
      },
      end: () => {
        const dx = last[0] - startX;
        if (this.flat && Math.abs(dx) > 8) { if (Math.abs(dx) > 50) this.turn(dx < 0 ? 1 : -1); return true; }
        if (!active || !this.flip) return false;
        const { dir, t } = this.flip;
        const go = Math.abs(speed) > 0.35 ? Math.sign(-speed) === dir : dir > 0 ? t > 0.4 : t < 0.6;
        const target = go === dir > 0 ? 1 : 0;
        this.#run(target, 160 + 520 * Math.abs(target - t));
        return true;
      },
    };
  }

  /* ---------- lente ---------- */

  setLens(on) {
    this.lens = on;
    this.glass.hidden = !on;
    if (on) {
      const r = this.el.getBoundingClientRect();
      this.lastPointer ||= [r.left + r.width / 2, r.top + r.height * 0.4];
      this.#lookAt(...this.lastPointer);
    }
    this.refresh();
  }
  look(x, y) { this.lastPointer = [x, y]; if (this.lens && !this.flip) this.#lookAt(x, y); }
  #lookAt(x, y) {
    const box = this.el.getBoundingClientRect();
    this.glass.style.transform = `translate(${x - box.left}px, ${y - box.top}px) translate(-50%, -50%)`;
    const canvas = this.glass.firstChild, size = this.glass.clientWidth, dpr = devicePixelRatio || 1;
    if (canvas.width !== Math.round(size * dpr)) canvas.width = canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d'), colors = this.hooks.colors(), zoom = 2.2 * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = colors.paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const [u, v] = this.#map().toPlane(x, y);
    const cx = u * this.pw * this.columns, cy = v * this.ph;
    ctx.setTransform(zoom, 0, 0, zoom, canvas.width / 2 - cx * zoom, canvas.height / 2 - cy * zoom);
    ctx.imageSmoothingQuality = 'high';
    const faces = this.two ? [this.left, this.right] : [this.right];
    faces.forEach((f, i) => { ctx.fillStyle = colors.paper; ctx.drawImage(f.canvas, i * this.pw, 0, this.pw, this.ph); });
  }

  /** Tinge a capa dura com o matiz da capa do PDF, sempre em tom de tecido. Capa sem cor clara: fica o neutro. */
  async dress(src) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const ctx = h('canvas', { width: 24, height: 32 }).getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 24, 32);
    const { data } = ctx.getImageData(0, 0, 24, 32);
    const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    let a = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, u] = [lin(data[i]), lin(data[i + 1]), lin(data[i + 2])];
      const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0815 * u), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * u), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * u);
      const x = 1.978 * l - 2.4286 * m + 0.4506 * s, y = 0.0259 * l + 0.7828 * m - 0.8087 * s;
      if (Math.hypot(x, y) > 0.045) { a += x; b += y; n++; }
    }
    const chroma = n ? Math.hypot(a, b) / n : 0;
    if (n < 24 * 32 * 0.08 || chroma < 0.03 || this.dead) return;
    let hue = Math.round((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    if (hue > 250 && hue < 295) hue = 250; // azul vivo, quando clareia, vira lilás
    this.el.style.setProperty('--cloth-h', `${hue}`);
    this.el.style.setProperty('--cloth-c', `${Math.min(0.036, chroma * 0.4).toFixed(3)}`);
  }

  destroy() {
    this.dead = true;
    this.motion?.cancel();
    this.watch.disconnect();
    clearTimeout(this.sharpen);
    if (this.flip) cancelAnimationFrame(this.flip.frame);
    this.bases.clear();
  }
}
