// A sala imersiva, do lado da tela: a legenda, os controles, os gestos e a escolha do livro. Mesmo contrato da galeria (gallery.js).
// Isto é leve e aparece na hora, com um desenho simples da estante (sketch.js); o motor em 3D (engine.js) chega depois e toma o lugar dele.
import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import { h, icon } from '../ui.js';
import * as covers from '../covers.js';
import { hash } from '../rows.js';
import { thingsOf } from './rooms.js';
import { furnish, pose, viewOf } from './plan.js';
import { sketch } from './sketch.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** O motor, buscado uma vez. Chamar antes de precisar adianta a leitura. */
let coming = null;
export const engine = () => (coming ??= import('./engine.js').catch((e) => { coming = null; throw e; }));

export function immersive({ caption, label, press, open, menu, erase, details, chosen, marked, found, room: set, put, lamp, lost }) {
  const canvas = h('canvas', { class: 'scene', 'aria-hidden': 'true' }), draft = h('canvas', { class: 'draft', 'aria-hidden': 'true' }), options = h('div', { class: 'sr-only', role: 'presentation' });
  const stage = h('div', { class: 'theatre', role: 'listbox', tabindex: '0', 'aria-label': 'Livros na estante', 'aria-orientation': 'horizontal' }, draft, canvas, options);
  const words = h('div', { class: 'title-page' }), hint = h('div', { class: 'whisper', 'aria-hidden': 'true', hidden: true });
  const prev = h('button', { 'aria-label': 'Estante anterior', onclick: () => leaf(-1) }, icon('back')), next = h('button', { 'aria-label': 'Próxima estante', onclick: () => leaf(1) }, icon('back'));
  const tally = h('output', { class: 'tally' }), nav = h('div', { class: 'aisle', role: 'group', 'aria-label': 'Andar pelas estantes' }, prev, tally, next);
  const el = h('section', { class: 'immersive', 'aria-label': 'Livros', hidden: true }, stage, words, nav, hint);

  let books = [], plan = null, index = -1, bayOf = [], size = { w: 0, h: 0 }, ready = false, motor = null, gone = false, asked = false, over = null, signs = '';
  const calm = () => still.matches || !set().motion;

  /** Depois que a página já apareceu, o motor vem em segundo plano. */
  async function start() {
    if (asked) return;
    asked = true;
    try {
      await Promise.race([first, new Promise((ok) => setTimeout(ok, 300))]); // criar o motor ocupa a página: a foto passa na frente
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
      const { makeEngine } = await engine();
      if (gone) return;
      motor = makeEngine(canvas, { room: set, calm, found, lost: () => lost(), shown, gauged: (gauge) => put({ gauge }), settled });
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok))); // criar o motor e montar a sala são dois passos
      if (gone) return;
      if (plan) motor.raise({ books, plan, size, index });
    } catch (e) { console.warn(e); motor = null; if (!gone) lost(!coming); }
  }
  /* Enquanto o 3D é montado, mostra-se a foto da estante guardada na última visita (covers.js) ou, sem ela, o desenho simples.
     Atrás da foto, a cena espera a luz se firmar: a troca não se nota. Qualquer gesto adianta a troca. */
  const DRAWING = 2; // sobe quando a aparência da sala muda: as fotos antigas deixam de valer
  let pictured = '', waiting = false, stirred = false, asking = '', later = 0, kept = '', first = null; // first: a resposta do primeiro pedido de foto
  function sign() {
    const { gauge, motion, ...look } = set();
    return `${DRAWING}|${size.w}x${size.h}@${devicePixelRatio}|${size.head}|${Math.round(size.foot)}|${index}|${JSON.stringify(look)}|${books.length}|${hash(books.map((d) => `${d.id}${d.dye ? JSON.stringify(d.dye) : ''}`).join() + signs)}`;
  }
  function shown() { if (pictured && !stirred) waiting = true; else reveal(); }
  function reveal(now) {
    waiting = false;
    if (canvas.classList.contains('here')) return;
    canvas.classList.add('here');
    const end = () => { draft.hidden = true; draft.width = draft.height = 0; pictured = ''; };
    if (now || calm()) end(); else canvas.animate([{ opacity: .01 }, { opacity: 1 }], { duration: 420, easing: 'ease' }).finished.then(end, end);
  }
  function stir(now) { stirred = true; if (waiting) reveal(now); }
  function settled() {
    if (waiting) reveal();
    clearTimeout(later);
    later = setTimeout(async () => {
      const mark = sign(), opening = index === 0;
      if (gone || !plan || over !== null || document.hidden || !motor?.rested || kept === mark) return;
      kept = mark;
      const blob = await motor.photo();
      if (blob) await covers.savePhoto(opening, mark, blob).catch(() => {});
    }, 500);
  }
  function rough() {
    if (!plan || motor?.unveiled) return;
    const mark = sign();
    if (pictured === mark || asking === mark) return;
    asking = mark; pictured = '';
    let done = false;
    const draw = () => {
      if (done || gone || !plan || motor?.unveiled || asking !== mark) return;
      done = true;
      const b = bayOf[index] ?? 0, bay = plan.bays[b];
      sketch(draft, { plan, view: size, bay, items: pose(plan, bay, books, index).items, books, set: set(), index });
    };
    // A foto costuma chegar em poucos milésimos; se demorar, o desenho entra e ela o substitui.
    setTimeout(draw, 250);
    const reply = covers.photo(index === 0, mark).then((bitmap) => {
      if (!bitmap) return draw();
      if (!gone && asking === mark && !motor?.unveiled) { done = true; draft.width = bitmap.width; draft.height = bitmap.height; draft.getContext('2d').drawImage(bitmap, 0, 0); pictured = kept = mark; }
      bitmap.close();
      return undefined;
    }).catch(draw);
    first ??= reply;
  }

  /* ---------- escolha ---------- */
  function tell(d, soft) {
    const held = words.contains(document.activeElement);
    words.replaceChildren(...caption(d));
    words.dataset.long = d.title.length > 46 ? 'very' : d.title.length > 22 ? 'yes' : 'no';
    if (held) words.querySelector('.primary')?.focus({ preventScroll: true });
    if (soft && !calm()) for (const x of words.querySelectorAll('.tells')) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' });
  }
  /** A legenda ao lado fica na altura da fileira do livro escolhido, junto dele. */
  function seat() {
    if (!plan || plan.below) { words.style.removeProperty('--row'); return; }
    const b = bayOf[index] ?? 0, me = plan.bays[b].items.find((it) => it.i === index), mid = size.h / 2 - (plan.bays[b].ends[me.row].y + 1.15 - size.y) / size.unit, half = words.offsetHeight / 2;
    words.style.setProperty('--row', `${clamp(mid, size.head + half + 8, size.h - half - (nav.hidden ? 16 : nav.offsetHeight + 34))}px`);
  }
  function select(i, force) {
    if (i < 0 || (i === index && !force)) return;
    const was = bayOf[index];
    index = i;
    const d = books[i], b = bayOf[i];
    if (was !== b || force) listing(b);
    stage.setAttribute('aria-activedescendant', `sala-${d.id}`);
    aisle();
    tell(d, !force);
    chosen(d, force);
    if (plan) { seat(); if (!force) stir(); if (motor) motor.choose(i); if (!pictured) rough(); }
  }
  function aisle() {
    if (!plan) return;
    const b = bayOf[index] ?? 0, n = plan.bays.length;
    nav.hidden = n < 2;
    tally.replaceChildren(h('span', {}, 'Estante '), `${(b + 1).toLocaleString('pt-BR')} de ${n.toLocaleString('pt-BR')}`);
    prev.setAttribute('aria-disabled', `${b === 0}`); next.setAttribute('aria-disabled', `${b === n - 1}`);
  }
  /** Os livros do vão, para quem usa leitor de tela. */
  function listing(b) {
    if (!plan) return;
    options.replaceChildren(...plan.bays[b].items.map((it) => { const d = books[it.i], on = marked(d); return h('span', { role: 'option', id: `sala-${d.id}`, 'aria-label': label(d), 'aria-posinset': `${it.i + 1}`, 'aria-setsize': `${books.length}`, 'aria-selected': `${it.i === index}`, ...(on === null ? {} : { 'aria-checked': `${on}` }) }); }));
  }
  const go = (i) => { if (books.length) select(clamp(i, 0, books.length - 1)); };
  function leaf(by) { const b = (bayOf[index] ?? 0) + by, bay = plan?.bays[b]; if (bay) go(bay.items[0].i); }

  /* ---------- gestos ---------- */
  const hitAt = (e) => { const r = canvas.getBoundingClientRect(); return motor?.unveiled ? motor.at(e.clientX - r.left, e.clientY - r.top) : null; };
  function hover(hit) {
    stage.style.cursor = hit ? 'pointer' : '';
    const i = hit?.i ?? null;
    if (i !== over) { over = i; if (i !== null) stir(); motor?.hover(i ?? -1); }
    if (i !== null && i !== index) whisper(books[i].title, books[i].author, i); else if (hit?.lamp) whisper(set().lit ? 'Apagar a luz' : 'Acender a luz', '', hit.lamp); else hint.hidden = true;
  }
  function whisper(title, small, what) {
    hint.replaceChildren(h('b', {}, title), small ? h('span', {}, small) : '');
    hint.hidden = false;
    const r = motor.rect(what), w = hint.offsetWidth;
    hint.style.left = `${clamp((r.left + r.right) / 2 - w / 2, 12, size.w - w - 12)}px`; hint.style.top = `${Math.max(stage.offsetTop + 4, r.top - hint.offsetHeight - 10)}px`;
  }
  let frame = 0, spotted = null;
  stage.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || grip?.moved) return; spotted = e; frame ||= requestAnimationFrame(() => { frame = 0; if (spotted && plan && canvas.isConnected) hover(hitAt(spotted)); }); });
  stage.addEventListener('pointerleave', () => { spotted = null; if (over !== null || !hint.hidden) hover(null); });
  let wheeled = 0;
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey || !plan) return;
    e.preventDefault();
    const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(by) < 4 || e.timeStamp - wheeled < (plan.bays.length > 1 ? 420 : 160)) return;
    wheeled = e.timeStamp;
    if (plan.bays.length > 1) leaf(Math.sign(by)); else go(index + Math.sign(by));
  }, { passive: false });
  let grip = null, dragged = false, readyOne = null;
  stage.addEventListener('mousedown', (e) => { stage.classList.remove('tabbed'); if (!e.button) { e.preventDefault(); stage.focus({ preventScroll: true }); } });
  // A moldura de foco é só para quem chega pela tecla Tab: com o mouse ela apareceria do nada.
  stage.addEventListener('keyup', (e) => { if (e.key === 'Tab' && e.target === stage) stage.classList.add('tabbed'); });
  stage.addEventListener('blur', () => stage.classList.remove('tabbed'));
  stage.addEventListener('pointerdown', (e) => { if (!e.button && e.isPrimary && plan) grip = { id: e.pointerId, x: e.clientX, from: bayOf[index] * plan.pitch, moved: false }; });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== grip?.id) return;
    const far = e.clientX - grip.x;
    if (!grip.moved && Math.abs(far) < 8) return;
    if (!grip.moved) { grip.moved = true; stage.setPointerCapture(grip.id); hint.hidden = true; }
    // Nas pontas a estante cede um pouco e volta.
    const want = grip.from - (far / size.w) * plan.wide, end = (plan.bays.length - 1) * plan.pitch, held = clamp(want, 0, end);
    stir(); motor?.walk(held + (want - held) * 0.2);
  });
  function release(e) {
    if (e.pointerId !== grip?.id) return;
    const { moved, x } = grip; grip = null;
    if (!moved) return;
    dragged = true; setTimeout(() => { dragged = false; });
    const by = Math.abs(e.clientX - x) > size.w * 0.07 ? Math.sign(x - e.clientX) : 0;
    motor?.walk(bayOf[index] * plan.pitch);
    if (by) { if (plan.bays.length > 1) leaf(by); else go(index + by); }
  }
  stage.addEventListener('pointerup', release); stage.addEventListener('pointercancel', release);
  stage.addEventListener('click', (e) => {
    const hit = dragged ? null : hitAt(e);
    if (hit?.lamp) { lamp(); return hover(hit); }
    if (!hit) return;
    const { i } = hit, d = books[i];
    if (e.ctrlKey || e.metaKey) return void window.open(`#/ler/${d.id}`, '_blank', 'noopener');
    if (e.detail < 2) readyOne = i === index ? d : null;
    if (press(d)) listing(bayOf[index]);
    go(i); hint.hidden = true;
  });
  stage.addEventListener('dblclick', (e) => { const hit = hitAt(e); if (hit?.i !== undefined && books[hit.i] === readyOne && marked(readyOne) === null) open(readyOne); });
  stage.addEventListener('contextmenu', (e) => {
    const i = e.button === 2 ? hitAt(e)?.i : index;
    if (!(i >= 0)) return;
    e.preventDefault(); go(i);
    const r = stage.getBoundingClientRect();
    menu(books[i], e.button === 2 ? { x: e.clientX, y: e.clientY } : { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  });
  function key(e) {
    const on = document.activeElement, here = on === stage || on === document.body || !on;
    if (el.hidden || !books.length || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || el.closest('[inert]') || document.querySelector('dialog[open], .menu:popover-open, .pop:popover-open')) return;
    if (!here && !(on === prev || on === next || words.contains(on))) return;
    const row = (by) => { // a mesma vertical, na fileira de cima ou de baixo
      const bay = plan?.bays[bayOf[index]], me = bay?.items.find((it) => it.i === index), to = bay?.items.filter((it) => it.row === me.row + by);
      return to?.length ? to.reduce((a, b) => (Math.abs(b.x - me.x) < Math.abs(a.x - me.x) ? b : a)).i : index;
    };
    const to = { ArrowRight: () => index + 1, ArrowLeft: () => index - 1, ArrowDown: () => row(1), ArrowUp: () => row(-1), Home: () => 0, End: () => books.length - 1 }[e.key];
    if (to) { e.preventDefault(); hint.hidden = true; spotted = null; return go(to()); }
    if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); return leaf(e.key === 'PageDown' ? 1 : -1); }
    if (!here) return;
    const d = books[index];
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (press(d)) return listing(bayOf[index]); if (e.key === 'Enter') open(d); else details(d); } else if (e.key === 'Delete' && on === stage) erase(d);
  }

  /* ---------- medidas e ambiente ---------- */
  function lay() {
    const w = stage.clientWidth, high = stage.clientHeight;
    if (!w || !high || !books.length) { size = { w, h: high }; return false; }
    const s = set(), narrow = w < 820 || w / high < 1.12, head = el.closest('.library')?.querySelector('.above')?.offsetHeight || 0;
    el.classList.toggle('narrow', narrow); el.style.setProperty('--head', `${head}px`);
    nav.hidden = true; el.classList.add('below');
    // Quanto a legenda ocupa embaixo e, à parte, quanto ocuparia ao lado.
    const under = words.offsetHeight + (narrow ? 26 : 0), side = high * 0.045, gap = clamp(w * 0.035, 32, 64), column = clamp(w * 0.215, 220, 330) + gap;
    plan = furnish(books, { aspect: w / Math.max(120, high - head - side), low: w / Math.max(120, high - head - under), narrow, column: column / w, style: s.shelf, things: thingsOf(s) });
    if (narrow && plan.bays.length > 1) { nav.hidden = false; plan = furnish(books, { aspect: 1, low: w / Math.max(120, high - head - under - nav.offsetHeight), narrow, style: s.shelf, things: thingsOf(s) }); }
    el.classList.toggle('below', plan.below);
    const foot = plan.below ? under + (narrow && !nav.hidden ? nav.offsetHeight : 0) : side;
    size = { w, h: high, head, foot }; Object.assign(size, viewOf(plan, size));
    el.style.setProperty('--at', `${w / 2 + plan.text / size.unit}px`); el.style.setProperty('--wide', `${(plan.left - plan.text) / size.unit - gap}px`);
    // Embaixo, a legenda encosta na prateleira.
    el.style.setProperty('--shelf', `${high - foot}px`);
    bayOf = []; plan.bays.forEach((bay, b) => bay.items.forEach((it) => { bayOf[it.i] = b; }));
    over = null;
    listing(bayOf[index] ?? 0); aisle(); seat();
    if (waiting) stir(); // mudou o tamanho ou a estante: a foto já não é esta
    motor?.raise({ books, plan, size, index });
    rough(); start();
    return true;
  }
  const watch = new ResizeObserver(() => { if (books.length && ready && (stage.clientWidth !== size.w || stage.clientHeight !== size.h)) lay(); });
  watch.observe(stage);

  return {
    el, key, coverEl: () => null,
    /** Abre o livro com a passagem em 3D; sem ela, direto. */
    depart(d) {
      hint.hidden = true; stir(true);
      if (calm() || document.querySelector('.passage') || !motor?.depart(d, (c) => { draft.after(c); c.removeAttribute('style'); lay(); })) location.hash = `#/ler/${d.id}`;
    },
    focus: () => stage.focus({ preventScroll: true }),
    get current() { return books[index] || null; },
    set(list, id, fresh) {
      const before = books, was = index;
      let i = list.findIndex((d) => d.id === id);
      if (i < 0 && !fresh && was >= 0) { const left = new Set(list), heir = before.slice(was).find((d) => left.has(d)) || before.slice(0, was).findLast((d) => left.has(d)); i = heir ? list.indexOf(heir) : -1; }
      const sign = (d) => `${d.title}|${d.author}|${d.pages}|${d.cloth}|${d.ratio}`, now = list.map(sign).join('\n');
      const same = ready && plan && list.length === before.length && list.every((d, k) => d === before[k]) && now === signs;
      books = [...list]; ready = true;
      if (!books.length) return;
      i = Math.max(0, i);
      if (same) return select(i, true);
      if (signs !== now && motor) motor.rest(); // um dado mudou: os livros são refeitos
      signs = now; index = -1; plan = null;
      select(i, true);
      lay();
    },
    remark() { if (index >= 0) { tell(books[index]); listing(bayOf[index] ?? 0); } },
    redress() { if (plan) lay(); }, relight() { stir(); motor?.relight(); if (!motor?.unveiled) rough(); }, forgetGauge() { motor?.forgetGauge(); },
    rest() { clearTimeout(later); motor?.rest(); books = []; index = -1; plan = null; ready = false; hint.hidden = true; },
    close() { gone = true; clearTimeout(later); watch.disconnect(); motor?.close(); },
    get rested() { return !!motor?.rested; }, get info() { return { ...motor?.info, bays: plan?.bays.length, rows: plan?.rows }; },
  };
}
