// Sobre o projeto: a marca, a versão e o convite para participar. Os textos em inglês são os oficiais do projeto.
import { h, icon, brand } from './ui.js';
import { NAME, SLOGAN, DESCRIPTION, projectLinks } from './brand.js';
import { version } from '../package.json';

const links = projectLinks(import.meta.env.VITE_REPOSITORY || undefined);
/** O código está publicado e tem endereço: só então dá para dizer que é aberto. */
export const openSource = !!links;
const out = (href, props, ...content) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', ...props }, ...content);

/** Acesso discreto ao repositório, no cabeçalho. Sem endereço configurado, não existe. */
export const githubButton = () => links && out(links.home, { class: 'octo', 'aria-label': 'View on GitHub', data: { tip: 'View on GitHub' } }, icon('github'));

export function about(back) {
  const doors = links && [['home', 'View on GitHub', 'github'], ['contribute', 'Contribute', 'pen'], ['issue', 'Report an issue', 'flag'], ['feature', 'Request a feature', 'plus'], ['star', 'Star on GitHub', 'star'], ['license', 'License', 'page']].filter(([k]) => links[k]);
  const box = h('dialog', { class: 'about', 'aria-label': `Sobre o ${NAME}` },
    h('button', { class: 'shut', 'aria-label': 'Fechar', onclick: () => box.close() }, icon('close')),
    h('header', {}, h('h2', {}, brand()), h('p', { class: 'slogan', lang: 'en' }, SLOGAN), h('p', { class: 'version' }, `Versão ${version}`)),
    h('div', { lang: 'en' },
      h('p', {}, DESCRIPTION),
      h('h3', {}, 'Built for readers. Open to everyone.'),
      h('p', {}, `${NAME} is an open-source project designed to make digital reading more personal, immersive, and enjoyable. Everyone is welcome to contribute, share ideas, report issues, and help shape its future.`),
      doors && h('nav', { 'aria-label': 'GitHub' }, doors.map(([k, label, ic]) => out(links[k], {}, icon(ic), label)))));
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => { box.remove(); back?.focus({ preventScroll: true }); });
  document.body.append(box);
  box.showModal();
}
