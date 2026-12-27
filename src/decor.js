import { h, icon } from './ui.js';

// Vaso de cerâmica com ramos secos. Fica no fundo da prateleira e nunca disputa com os livros.
const leaf = (x, y, r, s = 1) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 0C-3.200-4-2.800-10 0-14 2.800-10 3.200-4 0 0z" fill="var(--leaf)"/>`;
const PLANT = `<svg viewBox="0 0 84 150"><defs><linearGradient id="vaso"><stop stop-color="#2a1a0c" stop-opacity=".14"/><stop offset=".28" stop-color="#fff" stop-opacity=".26"/><stop offset=".52" stop-color="#2a1a0c" stop-opacity=".04"/><stop offset="1" stop-color="#2a1a0c" stop-opacity=".5"/></linearGradient></defs>
<g opacity=".92"><path d="M40 104C39 78 34 52 24 30M42 104C43 74 46 44 50 14M43 104C47 86 55 70 65 58" stroke="var(--leaf)" stroke-width="1.100"/>
${leaf(24, 31, -24)}${leaf(27, 39, -72, 0.9)}${leaf(30, 47, 26, 0.95)}${leaf(33, 58, -66, 0.85)}${leaf(36, 70, 30, 0.8)}${leaf(50, 15, 8)}${leaf(48.500, 25, -48, 0.95)}${leaf(48, 32, 58, 0.95)}${leaf(46, 45, -46, 0.85)}${leaf(45, 57, 52, 0.8)}${leaf(65, 58, 48, 0.9)}${leaf(59, 65, -8, 0.8)}${leaf(55, 71, 78, 0.75)}</g>
<g stroke="none"><path d="M35.500 102h13c-.2 7 .6 10 6 14.500 5 4.300 7 9 6.500 15.500-.5 8-4.500 14-8.500 18h-21c-4-4-8-10-8.500-18-.5-6.500 1.500-11.200 6.500-15.500 5.400-4.500 6.200-7.500 6-14.500z" fill="var(--clay)"/><path d="M35.500 102h13c-.2 7 .6 10 6 14.500 5 4.300 7 9 6.500 15.500-.5 8-4.500 14-8.500 18h-21c-4-4-8-10-8.500-18-.5-6.500 1.500-11.200 6.500-15.500 5.400-4.500 6.200-7.500 6-14.500z" fill="url(#vaso)"/><ellipse cx="42" cy="102" rx="6.500" ry="1.300" fill="#2a1a0c" opacity=".35"/></g></svg>`;
export function plant() {
  const el = h('span', { class: 'plant', 'aria-hidden': 'true', hidden: true });
  el.innerHTML = PLANT;
  return el;
}

/** O livro que ainda não existe: um volume translúcido de pé na tábua. Com `--done` de 0 a 1, ele se enche; com uma capa, vira um livro de verdade. */
export const phantom = () => h('span', { class: 'phantom', 'aria-hidden': 'true' }, h('span', { class: 'body' }, h('i', { class: 'back' }), h('i', { class: 'leaf' }), h('i', { class: 'edge' }), h('span', { class: 'front' }, icon('plus'))));
