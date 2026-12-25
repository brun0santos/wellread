import { h } from './ui.js';

// Instrumentos desenhados em SVG; ficam em pé na bandeja e sobem quando escolhidos.
// Todos têm a mesma largura, a mesma virola de latão e a luz vindo da esquerda.
// --nib é a cor carregada; --case-* (tokens.css) é o corpo, ajustado a cada tema.
const light = '<path d="M14.200 31h2.200v41h-2.200z" fill="#fff" opacity=".24"/><path d="M24.800 29H28v43h-3.200z" fill="#000" opacity=".15"/>';
const body = (name) => `<path d="M12 31q0-2 2-2h12q2 0 2 2v41H12z" fill="var(--case-${name})"/>${light}`;
const ring = '<path d="M13.500 26h13v4h-13z" fill="#b89d6c"/><path d="M13.500 26h3.500v4h-3.500z" fill="#fff" opacity=".28"/><path d="M23.500 26h3v4h-3z" fill="#000" opacity=".18"/>';
const band = '<path d="M12 34.500h16v3.500H12z" fill="var(--nib)"/>';
const ART = {
  pena: `${body('pena')}${band}<path d="M20 3c1.200 5.200 5.800 9.600 5.800 15.800 0 2.800-1.300 4.800-2.100 7.200h-7.400c-.8-2.400-2.100-4.400-2.100-7.200C14.200 12.600 18.800 8.200 20 3z" fill="#cdb585"/><path d="M20 3c1.200 5.200 5.800 9.600 5.800 15.800 0 2.800-1.300 4.800-2.100 7.200H20z" fill="#a98f60"/><path d="M20 6v10.500" stroke="#5c4b30" stroke-width=".9"/><circle cx="20" cy="17.500" r="1.300" fill="#5c4b30"/>${ring}`,
  lapis: `<path d="M20 3l8 27H12z" fill="#e3cfab"/><path d="M20 3l8 27h-4.500z" fill="#000" opacity=".1"/><path d="M20 3l2.600 8.800q-2.600 1.300-5.200 0z" fill="var(--nib)"/><path d="M12 72V28.500q2.700 3.500 5.300 0 2.700 3.500 5.400 0 2.600 3.500 5.300 0V72z" fill="var(--case-lapis)"/><path d="M12 72V28.500q2.700 3.500 5.300 0V72z" fill="#fff" opacity=".2"/><path d="M22.700 72V28.500q2.600 3.500 5.300 0V72z" fill="#000" opacity=".15"/>`,
  marca: `${body('marca')}${band}<path d="M15.500 11.500l9-6V18h-9z" fill="var(--nib)"/><path d="M22 7.200l2.500-1.700V18H22z" fill="#000" opacity=".1"/><path d="M14.500 17h11l1.200 9.500H13.300z" fill="#d8cdb9"/><path d="M23 17h2.500l1.200 9.500H23z" fill="#000" opacity=".12"/>${ring}`,
  borracha: `${body('borracha')}<path d="M13.500 11q0-4 4-4h5q4 0 4 4v15.500h-13z" fill="#ecdfca"/><path d="M23.500 7.200q3 .6 3 3.800v15.500h-3z" fill="#000" opacity=".1"/><path d="M15.300 11q0-2 1.700-2.200v17h-1.700z" fill="#fff" opacity=".5"/>${ring}`,
};
export function toolArt(name) {
  const span = h('span', { class: 'art', 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 40 72">${ART[name]}</svg>`;
  return span;
}
