// Lombadas: o livro de lado na prateleira e o gesto de puxá-lo para ver a capa. As contas estão em rows.js; a cor, em cloth.js.
// Na prateleira cada livro é só a face da lombada. O livro inteiro, com capa e folhas, existe apenas enquanto está puxado.
import { h } from './ui.js';
import * as covers from './covers.js';
import { dye } from './cloth.js';
import { volume, clothOf } from './volume.js';
import { hash, letter, ratio, RACK } from './rows.js';

const DYE = 3; // sobe quando a escolha das cores melhora
const clothed = (d) => { const [, main, ink] = clothOf(d); return { main, second: ink, ink }; };
/** Cores já conhecidas: as escolhidas pela pessoa, as tiradas da capa, ou null enquanto a capa não chegou. */
export const coloursOf = (d) => (d.cloth != null ? clothed(d) : d.dye?.v === DYE ? d.dye : null);
const wear = (el, c) => { for (const [k, v] of [['--cloth', c.main], ['--second', c.second], ['--foil', c.ink]]) el.style.setProperty(k, v); el.classList.remove('undyed'); };

const pad = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
Object.assign(pad.canvas, { width: 32, height: 44 });
/** A miniatura decodificada, ou null quando o livro não tem capa. */
async function coverOf(d, alive) {
  const src = d.cover || covers.ready(d.id, false) || await covers.load(d.id, false, alive);
  if (!src) return null;
  const img = h('img', { src });
  await img.decode();
  return img;
}
function soak(img) {
  pad.clearRect(0, 0, 32, 44);
  pad.drawImage(img, 0, 0, 32, 44);
  // As capas aparecem impressas em papel creme (.volume img): a lombada parte do mesmo tom.
  pad.globalCompositeOperation = 'multiply'; pad.fillStyle = '#f6efe1'; pad.fillRect(0, 0, 32, 44); pad.globalCompositeOperation = 'source-over';
  return dye(pad.getImageData(0, 0, 32, 44).data);
}
/** Cores de uma capa que acabou de ser feita, para entrarem na ficha já na importação. Sem capa, nada. */
export async function dyeOf(blob) {
  try { const img = await createImageBitmap(blob), c = soak(img); img.close(); return c ? { dye: { v: DYE, ...c } } : {}; } catch { return {}; }
}
// Ler cores custa um pouco: cada quadro cuida só do que cabe em poucos milésimos, a começar pelo que acabou de chegar à tela.
const queue = [];
let working = 0;
function work() {
  working = 0;
  const until = performance.now() + 4;
  while (queue.length && performance.now() < until) {
    const { img, el, ok } = queue.pop();
    if (!el.isConnected) continue; // já saiu da tela: fica para quando voltar
    ok(soak(img));
  }
  if (queue.length) working = requestAnimationFrame(work);
}
const read = (img, el) => new Promise((ok) => { queue.push({ img, el, ok }); working ||= requestAnimationFrame(work); });

/** Veste o livro. Sem cor conhecida, espera a capa; `found(d)` avisa que há cores novas a guardar. Sem capa, vale o tecido da capa de pano. */
export function dress(el, d, found) {
  const known = coloursOf(d);
  if (known) return wear(el, known);
  el.classList.add('undyed');
  coverOf(d, () => el.isConnected).then((img) => img && read(img, el)).catch(() => null).then((c) => {
    if (c) { d.dye = { v: DYE, ...c }; found(d); }
    wear(el, coloursOf(d) || clothed(d));
  });
}

/** As cores do livro, sem elemento na tela: conhecidas, tiradas da capa agora ou, sem capa, as do tecido. */
export async function dyed(d, alive, found) {
  if (!coloursOf(d)) {
    const img = await coverOf(d, alive).catch(() => null), c = img && await read(img, { get isConnected() { return alive(); } });
    if (c) { d.dye = { v: DYE, ...c }; found(d); }
  }
  return coloursOf(d) || clothed(d);
}

const pen = document.createElement('canvas').getContext('2d'), widths = new Map();
/** A letra das lombadas chegou: o que foi medido antes, com a de reserva, não vale mais. */
export const inked = Promise.all(['500 16px', 'italic 400 14px'].map((f) => document.fonts.load(`${f} "Literata Variable"`))).catch(() => {}).then(() => widths.clear());
/** Largura real do texto, em rem, na letra em que ele será escrito. */
function sizeOf(text, small) {
  const key = small ? `/${text}` : text;
  if (!widths.has(key)) {
    if (widths.size > 6000) widths.clear();
    pen.font = `${small ? 'italic 400 28px' : '500 32px'} "Literata Variable", Georgia, serif`;
    widths.set(key, pen.measureText(text).width / 32);
  }
  return widths.get(key);
}

/** A face da lombada: título, autor e acabamento. O mesmo desenho serve ao livro guardado e ao puxado. */
export function skin(d, size, { authors }) {
  const { lines, by, beside } = letter(d, size, authors, sizeOf), author = by && h('span', { class: 'by' }, by);
  return h('span', { class: `skin trim${hash(d.id) % 4}${beside ? ' beside' : ''}`, 'aria-hidden': 'true' },
    h('span', { class: 'lettering' }, !beside && author, h('span', { class: 'heading' }, lines.map((l) => h('span', {}, l))), beside && author));
}

const ANGLE = 27, COS = Math.cos(ANGLE * Math.PI / 180), SIN = Math.sin(ANGLE * Math.PI / 180);
const CARD = 19, GAP = 1.75;

/**
 * Tira o livro da fileira e o gira até a capa. `b`: lugar dele na linha; `width`: largura da linha, em rem; `above`: quanto há de conteúdo acima da linha.
 * Os vizinhos não se mexem: a vaga continua aberta. Devolve { el, cover, back(done) }.
 */
export function lift({ d, b, width, above, rem, options, card, calm }) {
  const wide = b.h / ratio(d), whole = wide * COS + b.w * SIN, slim = width < 14 + GAP + CARD && width > 19;
  // Na tela estreita, livro e bilhete encolhem para continuar lado a lado; só sem saída o bilhete desce.
  const CARD_W = slim ? 13 : CARD, gap = slim ? 0.75 : GAP, s = Math.min(1.2, (slim ? Math.min(14, width - CARD_W - gap) : 14) / whole), seen = whole * s;
  const stacked = width < seen + gap + CARD_W - 0.01;
  let left = Math.min(width - seen, Math.max(0, b.x + b.w / 2 - seen / 2)), side = 'right';
  if (!stacked && left + seen + gap + CARD_W > width) { if (left - gap - CARD_W >= 0) side = 'left'; else left = Math.max(0, width - seen - gap - CARD_W); }
  const face = skin(d, b, options), cover = volume(d, wide * s * rem), colours = coloursOf(d) || clothed(d);
  face.classList.add('edge-spine');
  const book = h('span', { class: 'tome', 'aria-hidden': 'true', style: `width:${wide}rem;height:${b.h}rem;top:${RACK - b.h}rem;--thick:${b.w}rem` }, face, h('i', { class: 'edge leaves' }), h('i', { class: 'edge-top' }), cover);
  wear(book, colours);
  const cast = h('i', { class: 'cast', style: `left:${left - 0.5}rem;width:${seen + 1.5}rem;top:${RACK - 0.35}rem` });
  const notes = h('div', { class: `slip${slim ? ' slim-slip' : ''}`, role: 'group', 'aria-label': d.title, style: stacked ? `left:0;width:min(100%,22rem);top:${RACK + 1.75}rem` : `left:${side === 'right' ? left + seen + gap : left - gap - CARD_W}rem;width:${CARD_W}rem;bottom:0` }, card);
  const el = h('div', { class: 'pulled', style: `height:${RACK}rem` }, h('div', { class: 'air', style: `perspective-origin:${left + seen / 2}rem ${RACK - b.h * 1.35}rem` }, cast, book), notes);
  const turn = (x, y, k, a) => `translate3d(${x}rem, ${y}rem, 0) scale3d(${k}, ${k}, ${k}) rotateY(${a}deg)`;
  const home = turn(b.x + b.w, 0, 1, 90), out = turn(left + b.w * SIN * s, 0.5, s, ANGLE);
  book.style.transform = out;
  if (!calm) {
    // Primeiro o livro sai um pouco da fileira; só então gira.
    book.animate([{ transform: home, easing: 'cubic-bezier(.3, 0, .5, 1)' }, { transform: turn(b.x + b.w + 0.1, -0.45, 1.05, 88), offset: 0.26, easing: 'cubic-bezier(.3, 0, .1, 1)' }, { transform: out }], { duration: 620 });
    cast.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: 620 });
    notes.animate([{ opacity: 0, translate: `${side === 'right' ? -0.5 : 0.5}rem 0` }, { opacity: 1, translate: '0 0' }], { duration: 260, delay: 300, easing: 'ease-out', fill: 'backwards' });
  }
  // Durante um clique duplo, o segundo clique ainda deve cair no livro da fileira, e não no que acabou de aparecer.
  el.inert = !calm;
  if (!calm) setTimeout(() => { el.inert = false; }, 450);
  return {
    el, cover,
    /** Depois de estar na tela: um bilhete alto não pode passar do começo da página. */
    settle() { if (!stacked) { const over = notes.offsetHeight / rem - RACK - above; if (over > 0) notes.style.bottom = `${-over}rem`; } },
    back(done) {
      const end = () => { el.remove(); done(); };
      if (calm || !el.isConnected) return end();
      const from = getComputedStyle(book).transform;
      el.inert = true; el.classList.add('leaving');
      for (const a of book.getAnimations()) a.cancel();
      notes.remove(); cast.remove();
      // De uma matriz qualquer até a vaga, o ângulo se perde: parte-se da pose final quando o livro já estava parado.
      const start = getComputedStyle(book).transform === from ? out : from;
      book.animate([{ transform: start }, { transform: home }], { duration: 340, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' }).finished.then(end, end);
    },
  };
}
