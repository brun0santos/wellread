import { h, icon, fade } from './ui.js';
import { LIGHT, SCENES, REST } from './light.js';
import { INKS } from './ink.js';
import { own } from './place.js';
import { tidy, oneOf, keyOf, flag, between, string, group } from './prefs.js';

export const TINTS = { linho: 'Linho', agua: 'Água', branco: 'Branco', folha: 'Folha', pessego: 'Pêssego', lilas: 'Lilás', noite: 'Noite', contraste: 'Alto contraste' };
// Cada tema traz a cor de página que combina; depois dá para trocar só a página.
export const THEMES = { suave: ['Suave', 'linho'], claro: ['Claro', 'branco'], escuro: ['Escuro', 'noite'] };
const FONTS = {
  literata: ['Literata', 'Com serifa, como nos livros'],
  atkinson: ['Atkinson Hyperlegible', 'Letras bem diferentes entre si'],
  lexend: ['Lexend', 'Letras largas e espaçadas'],
  dyslexic: ['OpenDyslexic', 'Traço mais pesado na base'],
};
const VIEWS = { livro: 'Livro', pages: 'Texto em páginas', scroll: 'Texto corrido' };
export const LAYOUTS = { livro: ['Livro físico', 'book'], duas: ['Duas páginas', 'spread'], uma: ['Uma página', 'single'] };
// Níveis de imersão: o que fica à vista enquanto se lê.
export const LEVELS = {
  completo: ['Completo', 'Todas as ferramentas à vista.'],
  minimalista: ['Minimalista', 'Apenas páginas e navegação.'],
  imersivo: ['Imersivo', 'Apenas você e o livro.'],
};
const GUIDES = { none: 'Nenhuma', ruler: 'Régua', paragraph: 'Parágrafo' };
const RANGES = {
  size: ['Tamanho da letra', 16, 48, 2, (v) => `${v} px`],
  leading: ['Espaço entre linhas', 1.3, 2.4, 0.1, (v) => `${v.toFixed(1).replace('.', ',')}×`],
  letter: ['Espaço entre letras', 0, 0.12, 0.01, (v) => (v ? `+${Math.round(v * 100)}%` : 'Normal')],
  width: ['Largura do texto', 30, 90, 5, (v) => `${v} caracteres`],
};
// Luz: os ícones das pontas dizem para que lado fica mais fraca ou mais quente.
const LAMP = {
  light: ['Intensidade da luz', LIGHT.min, LIGHT.max, LIGHT.step, (v) => `${v}%`, ['dimmer', 'Diminuir a luz'], ['bright', 'Aumentar a luz']],
  warmth: ['Temperatura da luz', 0, 100, 5, (v) => (v ? `${v}% quente` : 'Neutra'), ['neutral', 'Luz mais neutra'], ['flame', 'Luz mais quente']],
};
// Atalhos para os mesmos ajustes; depois de aplicar, cada um continua livre.
const PRESETS = {
  classico: ['Clássico', { font: 'literata', size: 22, leading: 1.7, letter: 0, width: 60 }],
  confortavel: ['Confortável', { font: 'atkinson', size: 24, leading: 1.9, letter: 0.01, width: 55 }],
  compacto: ['Compacto', { font: 'literata', size: 18, leading: 1.5, letter: 0, width: 70 }],
  grande: ['Letra grande', { font: 'atkinson', size: 34, leading: 1.6, letter: 0.01, width: 45 }],
};

export const settings = {
  theme: 'suave', tint: 'linho', immersion: 'completo', beforeF: 'completo', edges: true, calm: 'sim', hideAfter: 3, fullMinimal: false, immersionSeen: false, layout: 'livro', fit: 'janela',
  ink: { pena: { color: 'azul', size: 1, alpha: 1 }, lapis: { color: 'grafite', size: 1, alpha: 1 }, marca: { color: 'y', size: 1, alpha: 1 } }, font: 'literata', size: 22, leading: 1.7, letter: 0, width: 60, guide: 'none', view: 'livro', textView: 'pages', light: 100, warmth: 0, scene: 'natural', lightFigures: false, markSort: 'page', restOn: false, restEvery: 20, rate: 1, voice: '',
};
const MARKERS = oneOf('y', 'g', 'p', 'b'), inkRule = (tool, color) => group(settings.ink[tool], { color, size: between(0.1, 5), alpha: between(0.05, 1) });
const RULES = {
  theme: keyOf(THEMES), tint: keyOf(TINTS), immersion: keyOf(LEVELS), beforeF: keyOf(LEVELS), edges: flag, calm: oneOf('sim', 'nao'), hideAfter: between(1, 60), fullMinimal: flag, immersionSeen: flag,
  layout: keyOf(LAYOUTS), fit: oneOf('janela', 'largura', 'altura'), font: keyOf(FONTS), guide: keyOf(GUIDES), view: keyOf(VIEWS), textView: oneOf('pages', 'scroll'),
  ...Object.fromEntries(Object.entries({ ...RANGES, ...LAMP }).map(([k, [, lo, hi]]) => [k, between(lo, hi)])),
  ink: group(settings.ink, { pena: inkRule('pena', keyOf(INKS)), lapis: inkRule('lapis', keyOf(INKS)), marca: inkRule('marca', MARKERS) }), pen: MARKERS,
  scene: keyOf(SCENES), lightFigures: flag, markSort: oneOf('page', 'recent'), restOn: flag, restEvery: oneOf(...REST), rate: between(0.5, 2), voice: string(300),
};
const TYPE = Object.fromEntries(Object.keys(RANGES).map((k) => [k, settings[k]])); // padrão dos quatro controles
const KEY = 'clareia2'; // nome antigo mantido, como em db.js; index.html lê a mesma chave
try {
  // Da versão anterior vêm só os ajustes de letra; cor e modo recomeçam.
  const { tint, view, theme, ...old } = JSON.parse(localStorage.getItem(own('clareia'))) || {};
  const saved = JSON.parse(localStorage.getItem(own(KEY))) || {};
  // A Literata é o padrão só de quem chega agora; quem já lia continua com a Atkinson.
  if ((Object.keys(old).length || Object.keys(saved).length) && !old.font && !saved.font) saved.font = 'atkinson';
  // Quem já lia na página “Noite” antes de haver temas começa no escuro.
  if (!saved.theme && saved.tint === 'noite') saved.theme = 'escuro';
  if (saved.theme === 'lampiao') saved.theme = 'suave';
  if (saved.tint === 'lampada') saved.tint = 'linho';
  // Antes a luz era um véu escuro de 0,25 a 1, sem efeito acima de 0,85.
  const veil = saved.lamp ?? old.lamp;
  if (saved.light === undefined && veil < 0.85) saved.light = Math.round((100 - ((0.85 - Math.max(0.25, veil)) / 0.6) * 80) / 5) * 5;
  delete saved.lamp; delete old.lamp;
  Object.assign(settings, tidy(settings, { ...old, ...saved }, RULES));
} catch { /* usa o padrão */ }
export const isDark = () => ['noite', 'contraste'].includes(settings.tint);

const listeners = new Set();
export const onSettings = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

// No alto contraste nenhum tema fica marcado; assim, clicar em qualquer um volta para ele.
function markTheme(el) {
  for (const input of el.querySelectorAll('input[name=themes]')) input.checked = input.value === document.documentElement.dataset.theme;
}

export function apply() {
  const root = document.documentElement;
  Object.assign(root.dataset, { theme: settings.tint === 'contraste' ? 'contraste' : settings.theme, tint: settings.tint, font: settings.font, guide: settings.guide });
  markTheme(document);
  // A moldura da janela instalada acompanha o tema.
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
  root.style.setProperty('--size', `${settings.size / 16}rem`);
  root.style.setProperty('--leading', settings.leading);
  root.style.setProperty('--letter', `${settings.letter}em`);
  root.style.setProperty('--width', `${settings.width}ch`);
}

/** Muda vários ajustes de letra de uma vez: o texto é redividido uma vez só. */
export function setType(values) {
  Object.assign(settings, values);
  localStorage.setItem(own(KEY), JSON.stringify(settings));
  apply();
  refreshControls();
  listeners.forEach((fn) => fn('type'));
}
/** Uma cena de luz, ou a volta ao padrão. */
export function setLight(values, scene, more = {}) {
  Object.assign(settings, values, more, { scene });
  localStorage.setItem(own(KEY), JSON.stringify(settings));
  refreshControls();
  listeners.forEach((fn) => fn('scene'));
}
// Controles abertos acompanham mudanças feitas em outro lugar (atalho, barra, estilo pronto).
const refreshControls = () => document.querySelectorAll('[data-live]').forEach((el) => el.sync());
export const live = (el, sync) => { el.dataset.live = ''; el.sync = () => sync(el); el.sync(); return el; };

export function set(key, value) {
  settings[key] = value;
  if (key === 'view' && value !== 'livro') settings.textView = value;
  localStorage.setItem(own(KEY), JSON.stringify(settings));
  apply();
  if (key in TYPE || key in LAMP || ['font', 'tint', 'lightFigures', 'restOn', 'restEvery', 'immersion', 'calm', 'hideAfter'].includes(key)) refreshControls();
  listeners.forEach((fn) => fn(key));
}

export const themePicker = () => {
  const el = radios('themes', 'Tema do aplicativo', 'theme', THEMES, ([name, tint], value) => [h('i', { data: { theme: value, tint } }), h('span', {}, name)],
    (value) => fade(() => {
      set('theme', value);
      set('tint', THEMES[value][1]);
      const page = document.querySelector(`.tint input[value='${CSS.escape(settings.tint)}']`);
      if (page) page.checked = true;
    }));
  markTheme(el);
  return el;
};

export function nudgeSize(step) {
  const [, min, max] = RANGES.size;
  set('size', Math.min(max, Math.max(min, settings.size + step)));
}

export function radios(name, legend, key, options, render = (label) => label, pick = (value) => set(key, value)) {
  const items = Object.entries(options).map(([value, label]) =>
    h('label', { data: { value } },
      h('input', { type: 'radio', name, value, checked: settings[key] === value, onchange: () => pick(value) }),
      render(label, value)));
  return h('fieldset', { class: `choice ${name}` }, h('legend', {}, legend), name === 'guides' ? h('div', { class: 'rail' }, items) : items);
}

/** Liga e desliga, com uma explicação curta. */
export const toggle = (label, hint, checked, change) => h('label', { class: 'switch' }, h('span', {}, h('b', {}, label), h('small', {}, hint)),
  h('input', { type: 'checkbox', role: 'switch', checked, onchange: (e) => change(e.target.checked) }));

/** Poucas opções curtas num trilho só. */
export const segments = (key, legend, options) => h('fieldset', { class: 'choice guides' }, h('legend', {}, legend), h('div', { class: 'rail' }, options.map(([value, label]) =>
  h('label', {}, h('input', { type: 'radio', name: key, checked: settings[key] === value, onchange: () => set(key, value) }), h('span', {}, label)))));

// Miniaturas da página, com as cores do tema e do papel em uso.
const lines = (x, w) => [16, 21, 26, 31, 36].map((y, k) => `<path d="M${x} ${y}h${k === 4 ? w * 0.6 : w}v1.200h-${k === 4 ? w * 0.6 : w}z" fill="var(--soft)" opacity=".6"/>`).join('');
const sheet = (x, w = 23) => `<path d="M${x} 11h${w}v33H${x}z" fill="var(--paper)"/>`;
const MINI = {
  livro: `<path d="M14.500 10.500q0-1.500 1.500-1.500h48q1.500 0 1.500 1.500v35q0 1.500-1.500 1.500H16q-1.500 0-1.500-1.500z" fill="var(--rule)"/><path d="M16 11h48v34.500H16z" fill="var(--edge-b)"/>${sheet(17)}${sheet(40)}<path d="M37 11h3v33h-3z" fill="#3a2c1a" opacity=".12"/><path d="M40 11h3v33h-3z" fill="#3a2c1a" opacity=".12"/><path d="M39.600 11h.8v34h-.8z" fill="#3a2c1a" opacity=".45"/>${lines(20, 14)}${lines(45, 14)}`,
  duas: `${sheet(16.5)}${sheet(40.5)}${lines(20.5, 15)}${lines(44.5, 15)}`,
  uma: `${sheet(28, 24)}${lines(32, 16)}`,
};
// O mesmo livro em três ambientes: com barras, só com a navegação, sozinho.
const book = (k) => `<g transform="translate(40 28) scale(${k}) translate(-40 -28)">${MINI.livro}</g>`;
Object.assign(MINI, {
  completo: `<path d="M7 3h66v6H7z" fill="var(--elevated)"/><path d="M11 5.500h8v1h-8zM34 5.500h12v1H34zM61 5.500h8v1h-8z" fill="var(--soft)"/>${book(0.72)}<rect x="22" y="43.500" width="36" height="5" rx="1.800" fill="var(--elevated)"/><path d="M25 45.500h6v1h-6zM34 45.500h13v1H34zM50 45.500h5v1h-5z" fill="var(--soft)"/><path d="M7 50.500h66v.6H7z" fill="var(--rule)"/>`,
  minimalista: `<g transform="translate(0 -2.500)">${book(0.92)}</g><rect x="32" y="45.500" width="16" height="4.600" rx="1.800" fill="var(--elevated)"/><path d="M35 47.300h1.500v1H35zM38.500 47.300h3v1h-3zM43.500 47.300H45v1h-1.500z" fill="var(--soft)"/>`,
  imersivo: book(1.08),
});
export const mini = (value) => { const el = h('i', { 'aria-hidden': 'true' }); el.innerHTML = `<svg viewBox="7 3 66 49">${MINI[value]}</svg>`; return el; };

export const tintPicker = (name = 'tint') =>
  radios(name, 'Cor da página', 'tint', TINTS, (label, value) => [h('i', { data: { tint: value } }, 'Aa'), h('span', {}, label)]);

/** Pinta o trecho já percorrido de um controle deslizante. */
export const paintRange = (input) => input.style.setProperty('--p', (input.value - input.min) / (input.max - input.min));

/** Ajuste com trilho: nome, valor com unidade, menos, trilho e mais. */
export function adjust(key) {
  const [label, min, max, step, format, low = ['minus', `Diminuir: ${label}`], high = ['plus', `Aumentar: ${label}`]] = RANGES[key] || LAMP[key];
  const out = h('output', {});
  const change = (v) => set(key, +Math.min(max, Math.max(min, v)).toFixed(2));
  const input = h('input', { type: 'range', min: `${min}`, max: `${max}`, step: `${step}`, 'aria-label': label, oninput: () => change(+input.value) });
  const less = h('button', { class: 'step', 'aria-label': low[1], onclick: () => change(settings[key] - step) }, icon(low[0]));
  const more = h('button', { class: 'step', 'aria-label': high[1], onclick: () => change(settings[key] + step) }, icon(high[0]));
  return live(h('div', { class: 'adjust' }, h('span', { 'aria-hidden': 'true' }, label), out, less, input, more), () => {
    const v = settings[key];
    input.value = v; out.textContent = format(v); input.setAttribute('aria-valuetext', format(v));
    // aria-disabled em vez de disabled: no fim do curso o botão não perde o foco.
    less.setAttribute('aria-disabled', `${v <= min}`); more.setAttribute('aria-disabled', `${v >= max}`);
    paintRange(input);
  });
}

const same = (values) => Object.entries(values).every(([k, v]) => settings[k] === v);
const presetPicker = () => h('section', { class: 'presets', 'aria-label': 'Estilos prontos' }, h('h3', {}, 'Estilos prontos'),
  h('div', {}, Object.values(PRESETS).map(([name, values]) => {
    const button = h('button', { onclick: () => setType(values) }, h('b', {}, name), h('small', {}, `${FONTS[values.font][0].split(' ')[0]}, ${values.size} px`));
    return live(button, () => button.setAttribute('aria-pressed', `${same(values)}`));
  })));
function typeControls() {
  const reset = h('button', { class: 'reset', onclick: () => { setType(TYPE); reset.closest('section').querySelector('input').focus(); } }, 'Voltar ao padrão');
  return h('section', { class: 'type', 'aria-label': 'Texto' }, h('div', { class: 'headed' }, h('h3', {}, 'Texto'), live(reset, () => { reset.hidden = same(TYPE); })), Object.keys(RANGES).map(adjust));
}
const fontPicker = () => {
  const el = radios('fonts', 'Tipo de letra', 'font', FONTS, ([name, hint], value) => [h('i', { data: { font: value }, 'aria-hidden': 'true' }, 'Aa'), h('b', {}, name), h('small', {}, hint)]);
  return live(el, () => { for (const input of el.querySelectorAll('input')) input.checked = input.value === settings.font; });
};

const HINTS = { livro: 'Páginas originais, com caneta e grifo', pages: 'Letra grande, virando a folha', scroll: 'Letra grande, rolando a tela' };

function immersionPicker() {
  const levels = radios('immersions', 'Imersão', 'immersion', LEVELS, ([name], value) => [mini(value), h('span', {}, name)]);
  return h('section', { class: 'immersion' },
    live(levels, () => { for (const input of levels.querySelectorAll('input')) input.checked = input.value === settings.immersion; }),
    live(h('p', { class: 'scene-note', role: 'status' }), (el) => { const text = LEVELS[settings.immersion][1]; if (el.textContent !== text) el.textContent = text; }),
    toggle('Revelar controles nas bordas', 'Leve o mouse ao alto ou ao pé da tela', settings.edges, (on) => set('edges', on)),
    toggle('Ocultar controles após inatividade', 'Desligado, os revelados ficam até você clicar na página', settings.calm === 'sim', (on) => set('calm', on ? 'sim' : 'nao')),
    live(segments('hideAfter', 'Tempo para ocultar', [2, 3, 5, 10].map((s) => [s, `${s} s`])), (el) => { el.hidden = settings.calm !== 'sim'; }),
    toggle('Minimalista em tela cheia', 'Entra ao ativar a tela cheia e volta ao sair', settings.fullMinimal, (on) => set('fullMinimal', on)));
}

// Só aparece o que vale para o modo escolhido.
export const settingsPanel = () => [
  themePicker(),
  radios('views', 'Modo de leitura', 'view', VIEWS, (l, v) => [h('b', {}, l), h('small', {}, HINTS[v])]),
  settings.view === 'livro' && radios('layouts', 'Apresentação da página', 'layout', LAYOUTS, ([l], v) => [mini(v), h('span', {}, l)], (v) => fade(() => set('layout', v))),
  immersionPicker(),
  tintPicker(),
  settings.view !== 'livro' && presetPicker(),
  settings.view !== 'livro' && fontPicker(),
  settings.view !== 'livro' && typeControls(),
  settings.view !== 'livro' && radios('guides', 'Guia de leitura', 'guide', GUIDES, (l) => h('span', {}, l)),
  h('details', {}, h('summary', {}, 'Atalhos do teclado'),
    h('dl', {}, [['← →', 'Vira a página'], ['T', 'Troca entre livro e texto'], ['+ −', 'Amplia ou reduz'], ['0', 'Ajusta à janela'], ['1 a 5', 'Caneta, lápis, marca-texto amarelo, rosa e borracha'], ['L', 'Liga a lente'], ['Ctrl Z', 'Desfaz'], ['Ctrl Shift Z', 'Refaz'], ['M', 'Marca a página; com duas à vista, pergunta qual'], ['/', 'Busca no texto'], ['O', 'Ouve ou pausa'], ['N', 'Anota o parágrafo (no texto)'], ['F', 'Entra ou sai do modo imersivo'], ['F11', 'Tela cheia'], ['Esc', 'Fecha, larga a caneta ou mostra os controles']]
      .map(([k, v]) => h('div', {}, h('dt', {}, k.split(' ').flatMap((x) => [x === 'a' ? 'a' : h('kbd', {}, x), ' '])), h('dd', {}, v))))),
].filter(Boolean);
