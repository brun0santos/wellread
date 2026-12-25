import { MARK, WORDMARK } from './brand.js';
/** Cria elementos sem innerHTML: texto vindo do PDF nunca vira HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  list: 'M4 6h16M4 12h11M4 18h14',
  search: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L21 21',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8 5v14M16 5v14',
  prev: 'M18 6l-8 6 8 6zM6 6v12',
  next: 'M6 6l8 6-8 6zM18 6v12',
  pen: 'M4 20l1-5L16 4l4 4L9 19zM13 7l4 4',
  page: 'M6 3h8l4 4v14H6zM14 3v4h4',
  type: 'M3 19L9 5l6 14M5 14.5h8M16 19l3-7 3 7M17 17h4',
  close: 'M6 6l12 12M18 6L6 18',
  mark: 'M7 3.5h10v17l-5-4.2-5 4.2z',
  lamp: 'M8 3.5h8l3 9H5zM12 12.5v7.5M8 20.5h8M16.5 12.5v3',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8a2.2 2.2 0 100 4.4 2.2 2.2 0 000-4.4zM9 14.8a2.2 2.2 0 100 4.4 2.2 2.2 0 000-4.4z',
  dimmer: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 5.500v.01M12 18.500v.01M5.500 12h.01M18.500 12h.01M7.400 7.400h.01M16.600 16.600h.01M16.600 7.400h.01M7.400 16.600h.01',
  bright: 'M12 7.500a4.500 4.500 0 100 9 4.500 4.500 0 000-9zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400',
  neutral: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 4v16',
  flame: 'M12 3c.5 3.500 5.500 5.500 5.500 10.500a5.500 5.500 0 01-11 0c0-2.300 1.200-3.700 2.300-5 .5 1.500 1.200 2.200 2 2.500C10.500 8.500 10.500 5.500 12 3z',
  undo: 'M8 5L4 9l4 4M4 9h9.5a5.5 5.5 0 010 11H9',
  lens: 'M10 3.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM14.8 14.8L21 21M10 7v6M7 10h6',
  sound: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4.2 4.2 0 010 6M18 6.5a8 8 0 010 11',
  book: 'M12 6.5C10 5 7 4.5 3.5 4.7v13.6C7 18.100 10 18.600 12 20M12 6.500C14 5 17 4.500 20.500 4.700v13.600C17 18.100 14 18.600 12 20M12 6.500V20',
  trash: 'M4 6.500h16M9.500 6.500V4h5v2.500M6 6.500l1 14h10l1-14M10 10.500v6M14 10.500v6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  check: 'M4.5 6.500h5v5h-5zM4.500 15h5v5h-5zM13 9h7M13 17.500h7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  down: 'M7 10l5 5 5-5',
  sort: 'M8 5v14M4.500 15.500L8 19l3.500-3.500M14 7h6M14 12h4.500M14 17h3',
  tick: 'M5 12.5l4.500 4.500L19 7.500',
  folder: 'M3.500 6.500h6l2 2.500h9v10h-17z',
  redo: 'M16 5l4 4-4 4M20 9h-9.500a5.500 5.500 0 000 11H15',
  spines: 'M4 4.500h4.500v15H4zM8.500 7h3.500v12.500H8.500zM12 5.500h5v14h-5zM17 8h3v11.500h-3zM5.500 8h1.500M13.500 9h2',
  shelf: 'M5 5v12M9 5v12M13 5v12M16 5.500l3.500 11.300M3 20h18',
  covers: 'M4 4.500h6.500v8H4zM13.500 4.500H20v8h-6.500zM4 16h6.500M13.500 16H20M4 19.500h4M13.500 19.500h4',
  room: 'M3 19.500h18M6 19.500v-9h3v9M9 8h3v11.500M14.500 19.500L13 11l3-.6 1.500 9.100M16 3.500h5l-1.200 3h-2.600z',
  lamp: 'M8.500 3.500h7l2.500 7H6zM12 10.500v9M8 20h8',
  flow: 'M8.500 5h7v14h-7zM5.500 7.500L2.500 6.500v11l3-1M18.500 7.500l3-1v11l-3-1',
  rows: 'M4 6h2M4 12h2M4 18h2M9.500 6H20M9.500 12H20M9.500 18H20',
  spread: 'M3.500 5.500H12v13H3.500zM12 5.500h8.500v13H12z',
  single: 'M6.500 4h11v16h-11z',
  lock: 'M6 11h12v9H6zM8.500 11V8.200a3.500 3.500 0 017 0V11M12 14.500v2',
  device: 'M5 5.500h14v10H5zM2.500 18.500h19',
  code: 'M8 7.500L3.500 12 8 16.500M16 7.500l4.500 4.500-4.500 4.500M13.500 5.500l-3 13',
  star: 'M12 4l2.500 5.200 5.700.800-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800z',
  flag: 'M6 20.500v-16h11.500l-2.500 4 2.500 4H6',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  if (name === 'more') svg.setAttribute('class', 'dots');
  if (name === 'github') { svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('class', 'solid'); }
  svg.append(shape(name === 'github' ? OCTOCAT : PATHS[name]));
  return svg;
}
function shape(d) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); return p; }
// O símbolo oficial do GitHub (Octicons, “mark-github”), sem alterações.
const OCTOCAT = 'M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z';

/** O símbolo da marca, nas cores do tema. */
export function mark() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 32 32'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'emblem');
  svg.append(shape(MARK.thick), shape(MARK.thin));
  return svg;
}
export const brand = () => h('span', { class: 'brand', lang: 'en' }, mark(), h('span', {}, WORDMARK));

/** Troca de aparência com um esmaecer curto, quando o navegador e a pessoa permitem. */
export function fade(run) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return run();
  const t = document.startViewTransition(run);
  t.ready.catch(() => {}); t.finished.catch(() => {});
}

/**
 * Menu contextual. `at` é um botão ou um ponto { x, y }.
 * Itens: { label, icon, run, danger, disabled, checked, toggle, line }; `line` separa do grupo anterior.
 */
let pressed = false;
globalThis.addEventListener?.('pointerdown', (e) => { pressed = e.pointerType === 'mouse'; }, true);
for (const t of ['pointerup', 'pointercancel']) globalThis.addEventListener?.(t, () => { pressed = false; }, true);
export function openMenu(items, at) {
  // Botão direito ainda apertado: no Firefox, soltá-lo contaria como um clique fora e fecharia o menu.
  if (pressed && !(at instanceof Element)) return void addEventListener('pointerup', () => setTimeout(() => openMenu(items, at)), { once: true });
  const box = h('div', { class: 'menu', role: 'menu', popover: 'auto', tabindex: '-1' }, items.filter(Boolean).map((it) =>
    h('button', {
      role: it.checked === undefined ? 'menuitem' : it.toggle ? 'menuitemcheckbox' : 'menuitemradio', 'aria-checked': it.checked === undefined ? undefined : `${it.checked}`,
      class: `${it.danger ? 'danger' : ''} ${it.line ? 'line' : ''} ${it.on ? 'on' : ''}`, disabled: !!it.disabled, onclick: () => { box.hidePopover(); it.run(); },
    }, (it.icon || it.checked !== undefined) && icon(it.icon || 'tick'), it.hint ? h('span', { class: 'told' }, it.label, h('small', {}, it.hint)) : it.label)));
  for (const [k, it] of items.filter(Boolean).entries()) if (it.checked === false && !it.icon) box.children[k].firstChild.style.opacity = 0;
  box.addEventListener('keydown', (e) => {
    const list = [...box.querySelectorAll('button:not(:disabled)')], now = list.indexOf(document.activeElement);
    const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined && e.key !== 'Tab') return;
    e.preventDefault(); e.stopPropagation();
    if (to === undefined) return box.hidePopover();
    list[(to + list.length) % list.length].focus();
  });
  float(box, at);
  box.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}
/** Mostra uma camada junto de um botão ou de um ponto; ela se desfaz ao fechar. */
function float(box, at) {
  const button = at instanceof Element ? at : null, r = button ? button.getBoundingClientRect() : new DOMRect(at.x, at.y, 0, 0);
  box.style[r.left > innerWidth / 2 ? 'right' : 'left'] = `${Math.max(8, r.left > innerWidth / 2 ? document.documentElement.clientWidth - r.right : r.left)}px`;
  box.style[r.bottom > innerHeight * 0.6 ? 'bottom' : 'top'] = `${r.bottom > innerHeight * 0.6 ? innerHeight - r.top + 6 : r.bottom + 6}px`;
  const away = () => box.hidePopover();
  box.addEventListener('toggle', (e) => {
    if (e.newState === 'open') return;
    button?.setAttribute('aria-expanded', 'false');
    removeEventListener('scroll', away);
    setTimeout(() => box.remove(), 250);
  });
  document.body.append(box);
  box.showPopover();
  addEventListener('scroll', away, { passive: true });
  button?.setAttribute('aria-expanded', 'true');
}
/** Botão que abre um menu; clicar de novo fecha. */
export const menuButton = (props, content, items) => opener('menu', props, content, (el) => openMenu(items(), el));
/** Botão que abre uma janelinha com ajustes; `fill` a monta na hora. */
export const popButton = (props, content, fill) => opener('dialog', props, content, (el) => {
  const box = h('div', { class: 'pop', popover: 'auto', role: 'dialog', tabindex: '-1', 'aria-label': props['aria-label'] }, fill());
  float(box, el);
  box.style.maxHeight = `${innerHeight - el.getBoundingClientRect().bottom - 16}px`;
  box.focus({ preventScroll: true });
});
function opener(kind, props, content, show) {
  let open = false;
  const el = h('button', { 'aria-haspopup': kind, 'aria-expanded': 'false', ...props,
    onpointerdown: () => { open = el.getAttribute('aria-expanded') === 'true'; },
    onclick: () => { if (!open) show(el); open = false; } }, content);
  return el;
}

/** Pergunta em janela própria. Devolve true, o texto ou, com `fields` ([nome, rótulo, valor]), um objeto; null se a pessoa desistir. */
export function ask({ title, text, ok, input, value = '', fields, check }) {
  return new Promise((resolve) => {
    const field = input && h('input', { type: input, 'aria-label': title, autocomplete: 'off' });
    const many = fields?.map(([name, label, v]) => h('label', { class: 'field' }, h('span', {}, label), Object.assign(h('input', { type: 'text', name, autocomplete: 'off' }), { value: v })));
    const tick = check && h('input', { type: 'checkbox' });
    const box = h('dialog', { class: 'ask' }, h('form', { method: 'dialog' },
      h('h2', {}, title), text && h('p', {}, text), field, many, tick && h('label', { class: 'tick' }, tick, h('span', {}, check)),
      h('div', { class: 'row' }, h('button', { class: 'primary', value: 'ok' }, ok), h('button', { value: '', formnovalidate: true }, 'Cancelar'))));
    box.addEventListener('close', () => { box.remove(); resolve(box.returnValue === 'ok' ? (many ? Object.fromEntries(many.map((x) => { const i = x.querySelector('input'); return [i.name, i.value]; }))   : tick ? { value: field.value, checked: tick.checked } : field ? field.value : true) : null); });
    document.body.append(box);
    box.showModal();
    many?.[0].querySelector('input').focus();
    if (field) { field.value = value; field.select(); field.focus(); }
  });
}

let timer;
export function toast(message, action, run, stay = action ? 9000 : 6000) {
  const el = document.getElementById('toast');
  el.replaceChildren(h('span', {}, message));
  if (action) el.append(h('button', { onclick: () => { el.replaceChildren(); run(); } }, action));
  clearTimeout(timer);
  if (stay) timer = setTimeout(() => el.replaceChildren(), stay);
}
