// A galeria: um livro no centro e os vizinhos em profundidade. As contas estão em flow.js; aqui, só gestos e desenho.
// Existem na tela apenas os livros ao alcance dos olhos, com uma pequena folga para as capas chegarem antes.
import { h, icon } from './ui.js';
import * as covers from './covers.js';
import { volume, clothOf } from './volume.js';
import { stageOf, sizeOf, placeOf, glide, lane, clamp } from './flow.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const AHEAD = 2; // livros prontos além dos visíveis, de cada lado

/**
 * `caption(d)`: o que aparece sob o livro escolhido. `label(d)`: nome falado. `press(d)`: clique durante a seleção; devolve false fora dela.
 * `open(d, el)`, `menu(d, e, el)`, `erase(d)`, `chosen(d, auto)`: abrir, opções, remover e aviso de troca (`auto`: foi a lista que mudou, não a pessoa).
 */
export function gallery({ caption, label, press, open, menu, erase, details, chosen, marked }) {
  const stage = h('div', { class: 'podium', role: 'listbox', tabindex: '0', 'aria-label': 'Galeria de livros', 'aria-orientation': 'horizontal' });
  const words = h('div', { class: 'legend' });
  const slider = h('input', { type: 'range', min: '1', step: '1', 'aria-label': 'Posição na galeria', oninput: () => go(slider.value - 1) });
  const scrub = h('div', { class: 'scrub' }, slider), tally = h('output', { class: 'tally' });
  const prev = h('button', { 'aria-label': 'Livro anterior', onclick: () => step(-1) }, icon('back'));
  const next = h('button', { 'aria-label': 'Próximo livro', onclick: () => step(1) }, icon('back'));
  const nav = h('div', { class: 'travel', role: 'group', 'aria-label': 'Navegar pela galeria' }, prev, scrub, next, tally);
  const el = h('section', { class: 'gallery', 'aria-label': 'Livros', hidden: true }, stage, words, nav);

  let books = [], row = lane(0), room = null, target = 0, index = -1, frame = 0, last = 0, grip = null;
  const motion = { pos: 0, speed: 0 };
  const cards = new Map(); // lugar → livro desenhado
  const ghosts = new Set(); // livros que saíram do filtro e estão se apagando

  /* ---------- um livro ---------- */

  function cardOf(i) {
    const d = books[i], [, cloth] = clothOf(d);
    const cover = volume(d, 160), haze = h('i', { class: 'haze' }), spine = h('i', { class: 'edge binding' });
    const node = h('a', { class: 'tome', href: `#/ler/${d.id}`, role: 'option', id: `galeria-${d.id}`, tabindex: '-1', draggable: 'false', data: { id: d.id },
      'aria-label': label(d), style: `--cloth:${cloth}` },
      h('i', { class: 'ground' }), spine, h('i', { class: 'edge leaves' }), cover, haze);
    // A lombada continua a borda da própria capa; sem imagem, é do mesmo tecido.
    const wrap = () => { const img = cover.querySelector('img'); if (img) spine.style.setProperty('--wrap', `url("${img.src}")`); };
    if (cover.querySelector('img')) wrap(); else node.addEventListener('load', wrap, { capture: true, once: true });
    const card = { d, node, cover, haze, sign: signOf(d), fade: 1, drift: 0, sharp: false };
    fit(card);
    mark(card);
    return number(card, i);
  }
  const signOf = (d) => `${label(d)}|${d.title}|${clothOf(d)[0]}|${d.ratio}`;
  const number = (card, i) => { card.node.setAttribute('aria-posinset', `${i + 1}`); card.node.setAttribute('aria-setsize', `${books.length}`); return card; };
  function fit(card, size = sizeOf(card.d, room.tall)) {
    card.size = size;
    Object.assign(card.node.style, { width: `${size.w}px`, height: `${size.h}px`, marginLeft: `${-size.w / 2}px`, bottom: `${room.base}px` });
    card.node.style.setProperty('--thick', `${size.thick}px`);
  }
  const mark = (card) => { const on = marked(card.d); card.node.classList.toggle('marked', on === true); if (on !== null) card.node.setAttribute('aria-checked', `${on}`); else card.node.removeAttribute('aria-checked'); };
  /** O livro do centro troca a miniatura pela capa inteira, sem piscar: a nova só entra depois de pronta. */
  async function sharpen(card) {
    if (!card || card.sharp || !card.cover.querySelector('img') || card.size.w * devicePixelRatio <= 250) return;
    card.sharp = true;
    const src = await covers.load(card.d.id, true, () => card.node.isConnected), old = card.cover.querySelector('img');
    if (!src || !old) return;
    const img = h('img', { src, alt: '', draggable: 'false' });
    await img.decode().catch(() => {});
    if (old.isConnected && img.naturalWidth) old.replaceWith(img);
  }

  /* ---------- desenho ---------- */

  function place(card, t) {
    const p = placeOf(t, room), { style } = card.node, near = clamp(room.reach + 1 - Math.abs(t), 0, 1) * card.fade;
    style.transform = `translate3d(${p.x.toFixed(2)}px,${p.y.toFixed(2)}px,${p.z.toFixed(2)}px) rotateY(${p.turn.toFixed(2)}deg)`;
    const over = 2000 - Math.round(Math.abs(t) * 20);
    if (card.over !== over) style.zIndex = card.over = over;
    if (card.near !== near) style.setProperty('--near', card.near = near);
    const far = p.far.toFixed(3);
    if (card.far !== far) card.haze.style.opacity = card.far = far;
    card.t = t;
  }
  function draw() {
    const { pos } = motion, reach = room.reach + AHEAD, a = Math.floor(pos), widths = [a, a + 1].map((s) => { const i = row.at(s); return i < 0 ? null : sizeOf(books[i], room.tall).w; });
    // O livro do centro pode ser estreito ou deitado: os vizinhos abrem o espaço dele aos poucos.
    const [w0, w1] = [widths[0] ?? widths[1] ?? room.tall * 0.7, widths[1] ?? widths[0] ?? room.tall * 0.7], k = pos - a;
    room.half = (w0 + (w1 - w0) * k * k * (3 - 2 * k)) / 2;
    for (const [s, card] of cards) if ((Math.abs(s - pos) > reach + 1 && s !== Math.round(target)) || books[row.at(s)] !== card.d) { card.node.remove(); cards.delete(s); }
    const need = [];
    for (let s = Math.ceil(pos - reach); s <= pos + reach; s++) if (!cards.has(s) && row.at(s) >= 0) need.push(s);
    const goal = Math.round(target);
    if (!cards.has(goal) && row.at(goal) >= 0 && !need.includes(goal)) need.push(goal);
    // De fora para dentro: capas refeitas do PDF começam pela última pedida, a mais próxima do centro.
    for (const s of need.sort((x, y) => Math.abs(y - target) - Math.abs(x - target))) { const card = cardOf(row.at(s)); cards.set(s, card); stage.append(card.node); }
    for (const [s, card] of cards) place(card, s - pos + card.drift);
    for (const card of ghosts) place(card, card.t);
  }
  const wake = () => { if (!frame && room) { last = 0; frame = requestAnimationFrame(tick); } };
  function tick(now) {
    frame = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    let busy = !!grip?.moved;
    if (!busy) busy = !glide(motion, target, dt);
    if (still.matches && !grip?.moved) { motion.pos = target; motion.speed = 0; busy = false; }
    for (const card of cards.values()) {
      if (card.drift) { card.drift = still.matches || Math.abs(card.drift) < 0.004 ? 0 : card.drift * Math.exp(-dt * 13); busy ||= !!card.drift; }
      if (card.fade < 1) { card.fade = still.matches ? 1 : Math.min(1, card.fade + dt * 5); busy ||= card.fade < 1; }
    }
    for (const card of ghosts) { card.fade -= dt * 6; if (card.fade <= 0 || still.matches) { card.node.remove(); ghosts.delete(card); } else busy = true; }
    if (!busy) { motion.pos = target; motion.speed = 0; if (Number.isInteger(target)) row.rest(); }
    draw();
    if (busy) frame = requestAnimationFrame(tick); else if (!grip) sharpen(cards.get(target));
  }

  /* ---------- escolha ---------- */

  /** A legenda do livro. Na troca, só o texto esmaece; botão e lugares ficam firmes. */
  function tell(d, soft) {
    const held = words.contains(document.activeElement);
    words.replaceChildren(...caption(d));
    if (held) words.querySelector('.primary')?.focus({ preventScroll: true });
    if (soft && !still.matches) for (const x of words.querySelectorAll('.tells')) x.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  }

  function select(i, force) {
    if (i < 0 || (i === index && !force)) return;
    index = i;
    const d = books[i];
    stage.setAttribute('aria-activedescendant', `galeria-${d.id}`);
    slider.value = i + 1;
    slider.setAttribute('aria-valuetext', `${i + 1} de ${books.length}: ${d.title}`);
    scrub.style.setProperty('--p', books.length > 1 ? i / (books.length - 1) : 0);
    tally.textContent = `${(i + 1).toLocaleString('pt-BR')} de ${books.length.toLocaleString('pt-BR')}`;
    // Desligar um botão com o foco soltaria o teclado: ele só avisa que chegou ao fim.
    prev.setAttribute('aria-disabled', `${i === 0}`); next.setAttribute('aria-disabled', `${i === books.length - 1}`);
    tell(d, !force);
    chosen(d, force);
  }
  function aim(slot) { // posição livre, da roda e do trackpad
    target = clamp(slot, row.first, row.last);
    if (!row.joined(Math.round(target))) return go(Math.round(target + row.shift));
    select(row.at(Math.round(target)));
    wake();
  }
  function go(i) {
    if (!books.length || !room) return;
    i = clamp(i, 0, books.length - 1);
    target = row.aim(i, motion.pos, room.reach);
    select(i);
    wake();
  }
  const step = (by) => go(index + by);

  /* ---------- roda, trackpad, arrasto e clique ---------- */

  let resting = 0, wheeled = 0;
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey || !books.length) return; // Ctrl com a roda é o zoom do navegador
    e.preventDefault();
    const by = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 40 : 1);
    if (!by || grip) return;
    // Um clique da roda anda um livro; o trackpad manda muitos passos miúdos e desliza livremente.
    const notch = Math.abs(by) >= 50 && e.timeStamp - wheeled > 60;
    wheeled = e.timeStamp;
    if (notch) go(index + Math.sign(by)); else aim(target + by / 110);
    clearTimeout(resting);
    resting = setTimeout(() => { if (!grip && !Number.isInteger(target)) aim(Math.round(target)); }, 130);
  }, { passive: false });

  // O foco fica sempre na galeria: os livros entram e saem da tela, ela não.
  stage.addEventListener('mousedown', (e) => { if (!e.button) { e.preventDefault(); stage.focus({ preventScroll: true }); } });
  stage.addEventListener('pointerdown', (e) => {
    if (e.button || !books.length || !e.isPrimary) return;
    grip = { id: e.pointerId, x: e.clientX, moved: false, trail: [] };
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== grip?.id) return;
    const far = e.clientX - grip.x;
    if (!grip.moved) {
      if (Math.abs(far) < 6) return;
      stage.setPointerCapture(grip.id);
      clearTimeout(resting);
      row.hold(Math.round(motion.pos));
      Object.assign(grip, { moved: true, from: motion.pos, x: e.clientX, trail: [] });
      stage.classList.add('held');
      return wake();
    }
    const raw = grip.from - far / (room.tall * 0.36), kept = clamp(raw, row.first, row.last);
    motion.pos = kept + (raw - kept) * 0.25; // nas pontas a fila cede um pouco e volta
    grip.trail.push([e.timeStamp, motion.pos]);
    if (grip.trail.length > 6) grip.trail.shift();
    target = Math.round(kept);
    select(row.at(target));
    wake();
  });
  let dragged = false;
  function release(e) {
    if (e.pointerId !== grip?.id) return;
    const { moved, trail } = grip;
    grip = null;
    if (!moved) return;
    dragged = true;
    setTimeout(() => { dragged = false; });
    stage.classList.remove('held');
    const [t0, p0] = trail[0] || [0, 0], [t1, p1] = trail.at(-1) || [0, 0];
    motion.speed = t1 > t0 && e.timeStamp - t1 < 60 ? clamp((p1 - p0) / (t1 - t0) * 1000, -40, 40) : 0;
    // Soltar com impulso leva alguns livros adiante.
    target = clamp(Math.round(motion.pos + motion.speed * 0.16), row.first, row.last);
    select(row.at(target));
    wake();
  }
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  const cardAt = (e) => { const id = e.target.closest('.tome')?.dataset.id; return id && [...cards].find(([s, c]) => c.d.id === id && row.joined(s)); };
  let ready = null; // o livro que já estava no centro no primeiro clique
  stage.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // abre em outra aba
    e.preventDefault();
    const hit = cardAt(e);
    if (dragged || !hit) return;
    const i = row.at(hit[0]), { d } = hit[1];
    if (e.detail < 2) ready = i === index ? d : null;
    if (press(d)) mark(hit[1]);
    go(i);
  });
  stage.addEventListener('dblclick', (e) => { const hit = cardAt(e); if (hit && hit[1].d === ready && marked(ready) === null) open(ready, hit[1].cover); });
  stage.addEventListener('contextmenu', (e) => {
    const hit = cardAt(e), card = hit?.[1] || cards.get(target);
    if (!card || (!hit && e.button === 2)) return;
    e.preventDefault();
    if (hit) go(row.at(hit[0]));
    const r = stage.getBoundingClientRect(); // pela tecla de menu não há ponteiro
    menu(card.d, e.button === 2 ? { x: e.clientX, y: e.clientY } : { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  });

  /** Teclas valem com o foco na galeria ou em lugar nenhum; nunca em campos, menus, janelas ou outros controles. */
  function key(e) {
    const on = document.activeElement, here = on === stage || on === document.body || !on;
    if (el.hidden || !books.length || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || el.closest('[inert]') || document.querySelector('dialog[open], .menu:popover-open')) return;
    if (!here && !(on === prev || on === next || words.contains(on))) return;
    const to = { ArrowRight: index + 1, ArrowLeft: index - 1, PageDown: index + 10, PageUp: index - 10, Home: 0, End: books.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); return go(to); }
    if (!here) return;
    const d = books[index];
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (press(d)) return mark(cards.get(Math.round(target))); if (e.key === 'Enter') open(d, coverEl()); else details(d); }
    else if (e.key === 'Delete' && on === stage) erase(d);
  }
  const coverEl = () => cards.get(Math.round(target))?.cover || null;

  /* ---------- conteúdo e medidas ---------- */

  function measure() {
    const w = stage.clientWidth, high = stage.clientHeight;
    if (!w || !high) return false;
    if (room?.w === w && room.high === high) return true;
    room = { w, high, half: 0, ...stageOf(w, high, parseFloat(getComputedStyle(document.documentElement).fontSize)) };
    stage.style.perspective = `${room.deep}px`;
    stage.style.perspectiveOrigin = `50% ${room.eye}px`;
    for (const card of cards.values()) fit(card);
    return true;
  }
  const watch = new ResizeObserver(() => { if (books.length && measure()) { draw(); wake(); } });
  watch.observe(stage);

  return {
    el, key, coverEl,
    focus: () => stage.focus({ preventScroll: true }),
    get current() { return books[index] || null; },
    /** Nova lista. Quem continua desliza do lugar antigo; quem sai se apaga; quem entra aparece. */
    set(list, id, fresh) {
      const before = books, was = index, old = new Map(), had = room && cards.size;
      if (!grip?.moved) grip = null;
      clearTimeout(resting);
      let i = list.findIndex((d) => d.id === id);
      // O escolhido saiu da lista: numa busca, vale o primeiro; ao remover, o vizinho.
      if (i < 0 && !fresh && was >= 0) { const left = new Set(list), heir = before.slice(was).find((d) => left.has(d)) || before.slice(0, was).findLast((d) => left.has(d)); i = heir ? list.indexOf(heir) : -1; }
      i = Math.max(0, i);
      for (const card of cards.values()) if (!old.has(card.d.id) || Math.abs(card.t) < Math.abs(old.get(card.d.id).t)) { if (old.has(card.d.id)) old.get(card.d.id).node.remove(); old.set(card.d.id, card); } else card.node.remove();
      const rest = clamp(motion.pos - target, -1, 1);
      books = list; row = lane(list.length); cards.clear(); index = -1;
      target = i; motion.pos = i + rest; if (!rest) motion.speed = 0;
      slider.max = Math.max(1, list.length);
      nav.classList.toggle('alone', list.length < 2);
      if (!list.length) { for (const card of old.values()) card.node.remove(); return; }
      select(i, true);
      if (!measure()) { for (const card of old.values()) card.node.remove(); return; }
      for (let s = Math.ceil(motion.pos - room.reach - AHEAD); s <= motion.pos + room.reach + AHEAD; s++) {
        const d = list[s];
        if (!d) continue;
        // O nome, o andamento ou a cor podem ter mudado: aí o livro é refeito, mas parte de onde estava.
        const kept = old.get(d.id), same = kept?.sign === signOf(d), card = same ? number(kept, s) : cardOf(s);
        if (kept) { Object.assign(card, { drift: kept.t - (s - motion.pos), fade: kept.fade }); if (same) { mark(card); old.delete(d.id); } } else if (had) card.fade = 0;
        cards.set(s, card);
      }
      for (const card of old.values()) if (list.includes(card.d) || still.matches) card.node.remove(); else { card.node.removeAttribute('id'); card.node.setAttribute('aria-hidden', 'true'); ghosts.add(card); }
      stage.append(...[...cards.values()].map((c) => c.node));
      draw();
      wake();
    },
    /** Só a seleção múltipla ou a legenda mudou. */
    remark() { for (const card of cards.values()) mark(card); if (index >= 0) tell(books[index]); },
    /** Fora de cena: solta os elementos e as imagens. */
    rest() { cancelAnimationFrame(frame); frame = 0; clearTimeout(resting); for (const c of [...cards.values(), ...ghosts]) c.node.remove(); cards.clear(); ghosts.clear(); books = []; index = -1; room = null; },
    close() { this.rest(); watch.disconnect(); },
  };
}
