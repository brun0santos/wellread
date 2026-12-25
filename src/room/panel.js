// O painel do ambiente: poucos ajustes, efeito na hora. Tudo fica nas preferências deste navegador.
import { h, icon } from '../ui.js';
import { toggle } from '../settings.js';
import { ROOMS, ROOM, SHELVES, SURFACES, THINGS, QUALITY, thingsOf } from './rooms.js';

/** `get()`: preferências atuais; `put(mudança, refazer)`: aplica e guarda. `refazer`: muda matéria ou objetos, não só a luz. */
export function roomPanel(get, put) {
  const body = h('div', { class: 'room-panel' });
  const slide = (label, key, min, max, low, high) => {
    const input = h('input', { type: 'range', min, max, step: 0.05, value: get()[key], 'aria-label': label, oninput: () => put({ [key]: +input.value }, false) });
    return h('label', { class: 'dial' }, h('span', {}, label), h('i', {}, low), input, h('i', {}, high));
  };
  const pick = (label, key, options) => { const s = h('select', { onchange: () => put({ [key]: s.value }, true) }, Object.entries(options).map(([v, name]) => h('option', { value: v, selected: get()[key] === v }, name))); return h('label', { class: 'field' }, h('span', {}, label), s); };
  function draw() {
    const on = document.activeElement?.closest?.('.room-panel') && document.activeElement.getAttribute('data-key'), set = get(), bare = ROOMS[set.place].bare, things = thingsOf(set), lamps = things.some((t) => t === 'lamp' || t === 'banker');
    body.replaceChildren(
      h('fieldset', { class: 'places' }, h('legend', {}, 'Ambiente'), Object.entries(ROOMS).map(([v, r]) => h('label', {},
        h('input', { type: 'radio', name: 'sala', value: v, checked: set.place === v, data: { key: v }, onchange: () => { put({ place: v, surface: 'auto', things: null }, true); draw(); } }),
        h('i', { class: 'vista', style: r.swatch.map((c, i) => `--c${i}:${c}`).join(';') }), h('b', { lang: 'en' }, r.name))), h('p', {}, `${ROOMS[set.place].told}.`)),
      h('fieldset', { class: 'places shapes' }, h('legend', {}, 'Estante'), Object.entries(SHELVES).map(([v, [name]]) => h('label', {},
        h('input', { type: 'radio', name: 'estante', value: v, checked: set.shelf === v, data: { key: v }, onchange: () => { put({ shelf: v }, true); draw(); } }),
        h('i', { class: `shape ${v}` }), h('b', { lang: 'en' }, name))), h('p', {}, `${SHELVES[set.shelf][1]}.`)),
      h('div', { class: 'dials' }, slide('Luz', 'light', 0.4, 1.6, 'Baixa', 'Alta'), slide('Temperatura', 'warmth', -1, 1, 'Fria', 'Quente'), slide('Sombras', 'shadow', 0, 1, 'Leves', 'Marcadas')),
      h('div', { class: 'fields' }, pick('Superfície', 'surface', SURFACES), pick('Qualidade gráfica', 'quality', QUALITY)),
      h('fieldset', { class: 'things', disabled: bare }, h('legend', {}, 'Decoração'), bare ? h('p', {}, 'Este ambiente não leva objetos.') : Object.entries(THINGS).map(([v, name]) => h('button', { type: 'button', 'aria-pressed': `${things.includes(v)}`, data: { key: v }, onclick: () => { put({ things: things.includes(v) ? things.filter((t) => t !== v) : [...things, v] }, true); draw(); } }, name))),
      h('div', { class: 'switches' }, lamps && toggle('Luminária acesa', 'Clicar nela também acende e apaga', set.lit, (v) => put({ lit: v }, false)), toggle('Animações', 'Os livros se viram e a câmera desliza', set.motion, (v) => put({ motion: v }, false))),
      h('button', { class: 'reset', type: 'button', onclick: () => { put({ ...ROOM, place: set.place, gauge: set.gauge }, true); draw(); } }, icon('back'), 'Voltar ao padrão do ambiente'));
    if (on) body.querySelector(`[data-key="${on}"]`)?.focus();
  }
  draw();
  return body;
}
