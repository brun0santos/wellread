// A luminária na tela: aplica a luz ao ambiente do leitor, desenha o painel “Luz” e cuida das pausas.
import { h, icon } from './ui.js';
import { settings, set, setLight, adjust, live, toggle, segments, onSettings, isDark } from './settings.js';
import { SCENES, REST, SNOOZE, toneOf, illuminate, shade, ReadingClock } from './light.js';

const NAMES = ['paper', 'ink', 'soft', 'line', 'bg', 'surface', 'elevated', 'border', 'rule', 'text', 'muted', 'accent', 'accent-hover', 'on-accent', 'tone', 'danger', 'ribbon', 'inverse', 'on-inverse', 'edge-a', 'edge-b', 'edge-c', 'hl-y', 'hl-g', 'hl-p', 'hl-b'];
const PAGE = ['paper', 'ink', 'soft', 'line'];
const root = document.documentElement;
const six = (c) => c.trim().replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
const plain = (l) => l.light === 100 && l.warmth === 0;
// No alto contraste as cores são da pessoa que precisa delas: a luz não mexe.
export const lightLocked = () => settings.tint === 'contraste';
const wanted = () => (lightLocked() ? { light: 100, warmth: 0 } : { light: settings.light, warmth: settings.warmth });

export class Lamp {
  constructor({ sheet, onFrame, onRest }) {
    Object.assign(this, { sheet, onFrame, onRest, now: wanted() });
    this.read();
  }
  /** Lê as cores do tema e do papel sem luz nenhuma. Refeito quando um deles muda. */
  read() {
    this.#clear();
    const take = (el, names) => { const css = getComputedStyle(el); return Object.fromEntries(names.map((n) => [n, six(css.getPropertyValue(`--${n}`))]).filter(([, v]) => /^#[\da-f]{6}$/i.test(v))); };
    this.base = take(root, NAMES);
    this.page = take(this.sheet, PAGE);
    this.board = +getComputedStyle(root).getPropertyValue('--board-l');
    this.now = wanted();
    cancelAnimationFrame(this.frame);
    this.#shine();
  }
  /** Vai até a luz pedida aos poucos, como um botão giratório. */
  go(ms) {
    const from = { ...this.now }, to = wanted(), start = performance.now();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.rest);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = (t) => {
      const k = still ? 1 : Math.min(1, Math.max(0, (t - start) / ms)), e = 1 - (1 - k) ** 3;
      this.now = k === 1 ? to : { light: from.light + (to.light - from.light) * e, warmth: from.warmth + (to.warmth - from.warmth) * e };
      this.#shine();
      this.onFrame();
      if (k < 1) this.frame = requestAnimationFrame(step);
      else this.rest = setTimeout(this.onRest, 150);
    };
    this.frame = requestAnimationFrame(step);
  }
  #shine() {
    this.tone = toneOf(this.now, this.base.paper, this.base.ink);
    this.lit = plain(this.now) ? this.base : illuminate(this.base, this.tone);
    if (plain(this.now)) return this.#clear();
    for (const [k, v] of Object.entries(this.lit)) root.style.setProperty(`--${k}`, v);
    for (const [k, v] of Object.entries(illuminate(this.page, this.tone))) this.sheet.style.setProperty(`--${k}`, v);
    root.style.setProperty('--glow', shade('#ffffff', this.tone));
    root.style.setProperty('--board-l', (this.board * Math.cbrt(this.tone[1])).toFixed(3));
  }
  #clear() {
    for (const k of [...NAMES, 'glow', 'board-l']) root.style.removeProperty(`--${k}`);
    for (const k of PAGE) this.sheet.style.removeProperty(`--${k}`);
  }
  /** Cores para uma amostra, sem mexer na tela. */
  sample(light) {
    const base = { ...this.base, ...this.page };
    return illuminate(base, toneOf(light, base.paper, base.ink));
  }
  off() { cancelAnimationFrame(this.frame); clearTimeout(this.rest); this.#clear(); }
}

/* ---------- painel ---------- */

const vars = (colors) => Object.entries(colors).map(([k, v]) => `--${k}:${v}`).join(';');
const chosen = () => Object.keys(SCENES).find((k) => SCENES[k][1].light === settings.light && SCENES[k][1].warmth === settings.warmth);

export function lampPanel(lamp, rest) {
  if (lightLocked()) return [h('p', { class: 'hint' }, 'No papel Alto contraste as cores ficam fixas, para o texto não perder força. Escolha outro papel em Aparência para usar a luz.'), restPanel(rest)];
  const status = live(h('p', { class: 'scene-note', role: 'status' }), (el) => {
    const now = chosen(), from = SCENES[settings.scene];
    const text = now ? SCENES[now][2] : `Personalizada${from ? `, a partir de ${from[0]}` : ''}.`;
    if (el.textContent !== text) el.textContent = text;
  });
  const scenes = h('fieldset', { class: 'choice scenes' }, h('legend', {}, 'Ambiente'), Object.entries(SCENES).map(([key, [name, values]]) => {
    const input = h('input', { type: 'radio', name: 'scenes', value: key, onchange: () => setLight(values, key) });
    return h('label', {}, live(input, () => { input.checked = chosen() === key; }), h('i', { 'aria-hidden': 'true', style: vars(lamp.sample(values)) }), h('span', {}, name));
  }));
  const reset = h('button', { class: 'reset', onclick: () => { setLight(SCENES.natural[1], 'natural', { lightFigures: false }); scenes.querySelector('input').focus(); } }, 'Voltar ao padrão');
  const figures = toggle('Suavizar também as figuras', 'Desligado, fotos e gráficos ficam fora da luz', settings.lightFigures, (on) => set('lightFigures', on));
  // Papel claro só escurece até onde o preto se lê; menos que isso pede papel escuro, e quem decide é a pessoa.
  const darker = live(h('button', { class: 'reset darker', onclick: () => { set('tint', 'noite'); scenes.querySelector('input:checked, input').focus(); } }, 'Menos luz ainda: usar papel Noite'), (el) => { el.hidden = isDark() || settings.light > 35; });
  return [
    h('section', { class: 'scene-box' }, scenes, h('div', {}, status, darker)),
    h('section', { class: 'type', 'aria-label': 'Luz' },
      h('div', { class: 'headed' }, h('h3', {}, 'Ajuste fino'), live(reset, () => { reset.hidden = chosen() === 'natural' && !settings.lightFigures; })),
      adjust('light'), adjust('warmth'),
      h('div', { class: 'swatch', 'aria-hidden': 'true' }, h('b', {}, 'Página de amostra'), h('p', {}, 'A leitura segue tranquila, com a letra firme e ', h('mark', { data: { c: 'y' } }, 'os grifos à vista'), '.')),
      live(figures, () => { figures.querySelector('input').checked = settings.lightFigures; }),
      h('p', { class: 'hint' }, 'A luz muda as cores do Wellread, não o brilho do monitor. Ela para onde o texto ainda se lê bem.')),
    restPanel(rest),
  ];
}

function restPanel(rest) {
  const times = segments('restEvery', 'Avisar a cada', REST.map((min) => [min, `${min} min`]));
  return h('section', { class: 'type rest-box', 'aria-label': 'Pausas' },
    toggle('Lembrete de pausa', 'Conta só o tempo de leitura', settings.restOn, (on) => set('restOn', on)),
    live(times, () => { times.hidden = !settings.restOn; }),
    live(h('p', { class: 'hint left' }), (el) => { el.hidden = !settings.restOn; el.textContent = rest.clock.due ? 'Hora da pausa.' : `Próximo aviso em ${rest.clock.left} min de leitura.`; }),
    h('details', {}, h('summary', {}, 'O que é a regra 20-20-20?'),
      h('p', {}, 'A cada 20 minutos, olhe por 20 segundos para algo a uns 6 metros de você (20 pés). É só um jeito fácil de lembrar de mudar o foco de vez em quando; não substitui a orientação de um oftalmologista.')));
}

/* ---------- pausas ---------- */

const IDLE = 5 * 60000; // sem mexer em nada por tanto tempo, provavelmente ninguém está lendo

export class RestReminder {
  constructor({ host, onTime, listening, signal }) {
    this.clock = new ReadingClock(settings.restEvery);
    this.onTime = onTime;
    this.card = h('div', { class: 'rest-card', role: 'status', hidden: true });
    host.append(this.card);
    let touched = Date.now();
    for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart']) document.addEventListener(type, () => { touched = Date.now(); }, { passive: true, capture: true, signal });
    const timer = setInterval(() => {
      if (!settings.restOn) return;
      const now = Date.now();
      const reading = !document.hidden && document.hasFocus() && (now - touched < IDLE || listening());
      if (this.clock.tick(now, reading)) this.#show();
      this.#tell();
    }, 1000);
    const off = onSettings((key) => {
      if (key !== 'restOn' && key !== 'restEvery') return;
      this.clock = new ReadingClock(settings.restEvery);
      this.#hide();
    });
    signal.addEventListener('abort', () => { clearInterval(timer); off(); });
    this.#tell();
  }
  #tell() {
    const text = settings.restOn && !this.clock.due ? `${this.clock.left}′` : '';
    if (text === this.said) return;
    this.said = text;
    this.onTime(text);
    document.querySelector('.rest-box .left')?.sync();
  }
  #show() {
    this.card.replaceChildren(h('b', {}, 'Que tal uma pausa?'), h('p', {}, 'Olhe por 20 segundos para algo a uns 6 metros de você.'),
      h('div', {}, h('button', { onclick: () => { this.clock.snooze(); this.#hide(); } }, `Adiar ${SNOOZE} min`), h('button', { onclick: () => this.dismiss() }, 'Dispensar')));
    this.card.hidden = false;
  }
  #hide() { this.card.hidden = true; this.#tell(); }
  get open() { return !this.card.hidden; }
  dismiss() { this.clock.reset(); this.#hide(); }
}
