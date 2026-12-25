// O livro como objeto: capa na proporção do PDF, lombada, e a passagem da estante para a leitura.
import { h } from './ui.js';
import * as covers from './covers.js';
import { hash, ratio } from './rows.js';
import { CLOTHS } from './cloth.js';

export { CLOTHS };
export const clothOf = (d) => CLOTHS[d.cloth ?? hash(d.id) % CLOTHS.length];

/** A capa. Enquanto carrega fica o papel; sem imagem, vira uma capa de tecido com o título. `wide`: largura na tela, em px. */
export function volume(d, wide = 200) {
  const big = wide * (devicePixelRatio || 1) > 250;
  const el = h('span', { class: 'volume', 'aria-hidden': 'true', style: `--ratio:${ratio(d).toFixed(4)}` });
  const plain = () => {
    const [, cloth, foil] = clothOf(d);
    el.classList.add('plain');
    el.style.setProperty('--cloth', cloth); el.style.setProperty('--foil', foil);
    el.replaceChildren(h('b', {}, d.title), d.author ? h('small', {}, d.author) : '');
  };
  const show = (src, known) => {
    if (!src) return plain();
    const img = h('img', { src, alt: '', decoding: known ? 'sync' : 'async', class: known ? '' : 'coming', draggable: 'false' });
    img.addEventListener('load', () => img.classList.remove('coming'), { once: true });
    img.addEventListener('error', plain, { once: true });
    el.append(img);
  };
  const now = d.cover || covers.ready(d.id, big);
  if (now) show(now, true); else covers.load(d.id, big, () => el.isConnected).then((src) => show(src, false));
  return el;
}

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** O leitor já tem a página na tela. */
export const settled = () => {
  if (document.querySelector('dialog[open], .working')) return true;
  const reader = document.querySelector('.reader');
  if (!reader) return false;
  if (reader.dataset.view !== 'livro') return true;
  const page = reader.querySelector('.face.right canvas'), sheet = reader.querySelector('.plane');
  return sheet.offsetWidth > 0 && page.width > 300;
};

/** Abre o livro, na página pedida ou onde a leitura parou: a capa cresce até o centro e se desfaz sobre a página que acabou de chegar. */
export function openBook(d, from, page) {
  const to = `#/ler/${d.id}${page ? `/p/${page}` : ''}`, r = from?.getBoundingClientRect();
  if (still.matches || !r?.height || r.bottom < 0 || r.top > innerHeight || document.querySelector('.passage')) { location.hash = to; return; }
  // Uma lombada não tem capa à mostra: ela nasce do lugar onde o livro está.
  const high = r.height, wide = high / ratio(d);
  const book = volume(d, 400), room = h('i');
  const layer = h('div', { class: 'passage', 'aria-hidden': 'true' }, room, book);
  book.querySelector('img')?.classList.remove('coming');
  Object.assign(book.style, { left: `${r.left + (r.width - wide) / 2}px`, top: `${r.top}px`, width: `${wide}px` });
  const k = Math.min((innerHeight * 0.74) / high, (innerWidth * 0.6) / wide);
  const dx = innerWidth / 2 - (r.left + r.width / 2), dy = innerHeight * 0.47 - (r.top + high / 2);
  document.body.append(layer);
  const timing = { duration: 300, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' };
  room.animate([{ opacity: 0 }, { opacity: 1 }], timing);
  const grown = book.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${k})` }], timing).finished;
  // O leitor começa a montar enquanto a capa anda; as duas coisas não se esperam.
  requestAnimationFrame(() => { location.hash = to; });
  const late = performance.now() + 1600;
  grown.catch(() => {}).then(function wait() {
    if (!settled() && performance.now() < late) return requestAnimationFrame(wait);
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease', fill: 'forwards' }).finished.catch(() => {}).then(() => layer.remove());
  });
}
