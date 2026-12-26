// A biblioteca pessoal: a leitura em andamento em cima, e os livros em estante, capas, lista, galeria ou lombadas.
// Só a área dos livros rola, e só as linhas à vista existem na tela: rows.js diz onde cada uma fica.
import * as db from './db.js';
import { removeBook } from './vault.js';
import { privacy } from './privacy.js';
import { h, icon, toast, ask, brand, openMenu, menuButton, popButton } from './ui.js';
import { plant, phantom } from './decor.js';
import { DEMO, own } from './place.js';
import { themePicker, toggle } from './settings.js';
import { named, inText, lastFolio } from './folios.js';
import { STATES, SORTS, stateOf, count, fold, pickBooks, whenOf, timeText, GROUPS, LOOSE, groupBooks } from './catalog.js';
import { tidy, oneOf, keyOf, flag } from './prefs.js';
import { arrange, between, neighbour, hash, SIZES, listCols, BOUND } from './rows.js';
import { CLOTHS, clothOf, volume, openBook } from './volume.js';
import { gallery } from './gallery.js';
import { ROOMS, tidyRoom } from './room/rooms.js';
import { roomPanel } from './room/panel.js';
import { immersive, engine } from './room/view.js';
import { about, githubButton, openSource } from './about.js';
import { NAME, SLOGAN } from './brand.js';
import { dress, skin, lift, coloursOf, inked } from './spines.js';
import { Marks, markList } from './marks.js';

const KEY = 'clareia-estante'; // nome de quando o Wellread se chamava Clareia: mudá-lo apagaria as preferências de quem já usa
const prefs = { rev: 2, group: 'none', sort: 'opened', view: 'spines', size: 'padrao', titles: true, decor: false, folded: false, shelves: [], bound: BOUND, room: tidyRoom() };
try {
  const saved = JSON.parse(localStorage.getItem(own(KEY))) || {};
  if (!(saved.rev >= 2)) delete saved.group; // antes todo mundo tinha grupos, escolhidos ou não: a biblioteca agora começa contínua
  Object.assign(prefs, tidy(prefs, saved, {
    group: keyOf(GROUPS), sort: keyOf(SORTS), view: oneOf('spines', 'covers', 'list', 'flow', 'bound', 'room'), size: keyOf(SIZES), titles: flag, decor: flag, folded: flag,
    shelves: (v) => (Array.isArray(v) ? [...new Set(v.filter((s) => s && typeof s === 'string'))] : undefined),
  }), { room: tidyRoom(saved.room), bound: tidy(BOUND, saved.bound, { authors: flag, thick: oneOf('pages', 'even'), tall: oneOf('cover', 'even'), gap: oneOf('compact', 'comfort', 'airy'), marks: flag, motion: flag, wood: flag }) });
} catch { /* usa o padrão */ }
const keep = () => localStorage.setItem(own(KEY), JSON.stringify(prefs));

const VIEWS = { spines: ['Estante', 'shelf'], covers: ['Grade', 'covers'], list: ['Lista', 'rows'], flow: ['Galeria', 'flow'], bound: ['Lombadas', 'spines'], room: ['Imersiva', 'room'] };
const NEW = '\u0000nova';

const reading = (d) => stateOf(d) === STATES[0];
const done = (d) => stateOf(d) === STATES[2];
const placeOf = (d) => (done(d) ? 'Leitura concluída' : reading(d) ? `${named(d, d.page || 1)} de ${lastFolio(d)}` : count(d.pages, 'página', 'páginas'));
const startOf = (d) => (done(d) ? 'Ler novamente' : reading(d) ? 'Continuar lendo' : 'Começar a ler');
const progressOf = (d) => (done(d) ? 'Concluído' : reading(d) ? (d.pct ? `${d.pct}% lido` : `Na ${inText(d, d.page)}`) : 'Para ler');
const shelfName = (value) => (value === FAV ? 'Favoritos' : value || LOOSE);

// Sobrevivem a idas e voltas ao leitor. `only` é '' em “Sem prateleira”; `spots` guarda a rolagem de cada filtro.
// `chosen`: o livro no centro da galeria.
let query = '', only = null, state = null, picking = null, chosen = null;
if (prefs.view === 'room') engine().catch(() => {}); // o motor vem junto com os livros, e não depois deles
let greeted = false; // a entrada da tela inicial acontece uma vez por visita
let no3d = false; // sem WebGL nesta visita: a sala não é tentada de novo a cada volta
const spots = new Map();
const where = () => (only === FAV ? { fav: true } : { shelf: only });
const spotKey = () => `${prefs.view}|${state}|${only}|${fold(query.trim())}`;

const FAV = '\u0000fav'; // o filtro de favoritos ocupa o lugar de uma prateleira
/** A sala tem a própria entrada, com o 3D sendo montado: outra transição por cima só atrasaria. */
export const inRoom = () => prefs.view === 'room';
export const currentShelf = () => (only === FAV ? '' : only || '');

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** Lombadas com as animações desligadas, ou o sistema pedindo menos movimento. */
const calm = () => still.matches || (prefs.view === 'bound' && !prefs.bound.motion);
const short = matchMedia('(max-height: 560px)'); // janela baixa demais para o destaque aberto
let moving = null;
/** Muda a biblioteca levando cada livro à vista do lugar antigo ao novo. */
function rearrange(root, update) {
  // Dentro da galeria cada livro já desliza sozinho para o novo lugar.
  if (!document.startViewTransition || calm() || document.hidden || !root.querySelector('.shelves') || (root.dataset.view === prefs.view && ['flow', 'room'].includes(prefs.view))) return update();
  const name = () => {
    const box = root.querySelector('.shelves').getBoundingClientRect();
    const seen = [...root.querySelectorAll('.shelves [data-id]')].filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom; }).slice(0, 70);
    const parts = seen.map((el) => [el.querySelector('.volume') || el, `livro-${el.dataset.id}`]);
    for (const el of root.querySelectorAll('.above')) parts.push([el, 'alto']);
    for (const [el, value] of parts) el.style.viewTransitionName = value;
    return () => parts.forEach(([el]) => { el.style.viewTransitionName = ''; });
  };
  moving?.skipTransition();
  let clear = name();
  const t = moving = document.startViewTransition(() => { clear(); update(); clear = name(); });
  t.ready.catch(() => {}); t.finished.catch(() => {}).then(() => { clear(); if (moving === t) moving = null; });
}

/** `missing`: livros cuja cópia do PDF não está mais no navegador. `back`: voltando da leitura. */
export function renderLibrary(app, { docs, missing = new Set(), back = false, addFiles, addFolder, addLink, addPrivate, tryDemo, leaveDemo, restock, reload }) {
  picking = null;
  const life = new AbortController();
  const on = (target, type, fn, more) => target.addEventListener(type, fn, { signal: life.signal, ...more });
  // Grava só o que mudou, sobre o que está no banco agora.
  const edit = (d, more) => { Object.assign(d, more); return db.change('docs', d.id, (x) => Object.assign(x, more)); };

  // Pastas importadas e livros movidos podem trazer prateleiras novas.
  function shelves() {
    for (const d of docs) if (d.shelf && !prefs.shelves.includes(d.shelf)) prefs.shelves.push(d.shelf);
    keep();
    return prefs.shelves;
  }

  async function newShelf() {
    const name = (await ask({ title: 'Nova prateleira', text: 'Dê um nome, como Faculdade, Trabalho ou Receitas.', ok: 'Criar', input: 'text' }))?.trim();
    if (!name) return null;
    const same = shelves().find((s) => fold(s) === fold(name));
    if (same || name === LOOSE) { toast(`A prateleira “${name}” já existe.`); return same || null; }
    prefs.shelves.push(name);
    keep();
    return name;
  }

  async function move(list, shelf) {
    if (shelf === NEW) { shelf = await newShelf(); if (!shelf) return false; }
    const before = list.map((d) => [d, d.shelf || '']);
    const apply = (pairs) => Promise.all(pairs.map(([d, s]) => edit(d, { shelf: s })));
    await apply(list.map((d) => [d, shelf]));
    rearrange(main, render);
    toast(`${list.length === 1 ? `“${list[0].title}” foi` : `${list.length} livros foram`} para ${shelfName(shelf)}`, 'Desfazer', async () => { await apply(before); if (main.isConnected) rearrange(main, render); });
    return true;
  }

  async function discard(list) {
    const sum = async (of) => (await Promise.all(list.map((d) => of(d.id)))).reduce((a, b) => a + b, 0);
    const [n, tied] = await Promise.all([sum(db.notesCount), sum(db.marksCount)]);
    const lost = [n && count(n, 'anotação ou desenho', 'anotações e desenhos'), tied && count(tied, 'marcador', 'marcadores')].filter(Boolean).join(' e ');
    const yes = await ask({
      title: list.length === 1 ? `Remover “${list[0].title}”?` : `Remover ${list.length} livros?`,
      text: `${lost ? `Também ${n + tied === 1 ? 'será apagado' : 'serão apagados'}: ${lost}. ` : ''}Os arquivos no seu computador continuam lá.`,
      ok: 'Remover',
    });
    if (!yes) return false;
    for (const d of list) { await removeBook(d.id); }
    if (picking) for (const d of list) picking.delete(d);
    await reload();
    toast(list.length === 1 ? `“${list[0].title}” foi removido` : `${list.length} livros foram removidos`);
    return true;
  }

  const shelfSelect = (label, value, run) => {
    const select = h('select', { 'aria-label': label },
      value === null && h('option', { value: '', disabled: true, selected: true }, label),
      shelves().map((s) => h('option', { value: s, selected: s === value }, s)),
      h('option', { value: value === null ? '\u0000solto' : '', selected: value === '' }, LOOSE),
      h('option', { value: NEW }, 'Nova prateleira…'));
    select.addEventListener('change', () => run(select.value === '\u0000solto' ? '' : select.value));
    return select;
  };

  /* ---------- ficha do livro ---------- */

  const bar = (d) => h('span', { class: 'track', 'aria-hidden': 'true' }, h('i', { style: `width:${d.pct}%` }));
  const place = (d) => h('p', { class: 'place' }, h('span', {}, placeOf(d)), d.pct > 0 && !done(d) && h('span', {}, `${d.pct}%`));
  // Abrir com o clique simples leva a capa junto; Ctrl e botão do meio seguem abrindo outra aba.
  const go = (d, from) => ({ href: `#/ler/${d.id}`, onclick: (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const el = from(), box = el?.closest('dialog');
    openHere(d, el);
    box?.remove();
  } });
  const bookAt = (d) => { if (binding()) return calm() ? null : pulled?.d === d ? pulled.out?.cover : shelvesEl.querySelector(`[data-id="${d.id}"]`); if (flowing()) return scene.current === d ? scene.coverEl() : null; const el = shelvesEl.querySelector(`[data-id="${d.id}"]`); return el?.querySelector('.volume') || el; };

  /** Corrige o que veio errado do arquivo. Muda só a ficha na biblioteca; o que foi corrigido nunca mais é trocado sozinho. */
  async function amend(d) {
    const got = await ask({ title: 'Editar livro', text: `Muda só como o livro aparece aqui.${d.fileName ? ` O arquivo continua como “${d.fileName}”.` : ' O arquivo continua igual.'}`, ok: 'Salvar',
      fields: [['title', 'Título', d.title], ['subtitle', 'Subtítulo', d.subtitle || ''], ['author', 'Autor', d.author || ''], ['publisher', 'Editora', d.publisher || ''], ['year', 'Ano de publicação', d.year || '']] });
    if (!got) return;
    const more = Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.trim()]));
    more.title ||= d.title;
    more.year = /^\d{3,4}$/.test(more.year) ? +more.year : more.year ? d.year || 0 : 0;
    const changed = Object.keys(more).filter((k) => more[k] !== (d[k] || (k === 'year' ? 0 : '')));
    if (!changed.length) return;
    await edit(d, { ...Object.fromEntries(changed.map((k) => [k, more[k]])), edited: [...new Set([...(d.edited || []), ...changed])] });
    render(); renderResume();
  }
  const immersed = () => prefs.view === 'room', flowing = () => prefs.view === 'flow' || immersed(), binding = () => prefs.view === 'bound';
  /** Para onde o foco volta depois de uma janela sobre o livro. */
  const refocus = (d) => (flowing() ? scene.focus() : shelvesEl.querySelector(`[data-id="${d.id}"]`)?.focus({ preventScroll: true }));
  const bookMenu = (d) => [
    { label: startOf(d), icon: 'book', run: () => openBook(d, bookAt(d)) },
    { label: 'Ver detalhes', icon: 'page', run: () => detail(d) },
    { label: 'Ver marcadores', icon: 'mark', run: () => showMarks(d) },
    { label: d.fav ? 'Tirar dos favoritos' : 'Favoritar', icon: 'star', run: () => { edit(d, { fav: !d.fav }).then(render); toast(d.fav ? `“${d.title}” entrou nos favoritos` : `“${d.title}” saiu dos favoritos`); } },
    { label: 'Editar dados do livro', icon: 'pen', run: () => amend(d) },
    ...(d.password === undefined ? [] : [{ label: 'Esquecer a senha', icon: 'close', run: () => edit(d, { password: undefined, locked: true }).then(() => { render(); toast(`A senha de “${d.title}” não está mais guardada neste navegador.`); }) }]),
    { label: 'Remover', icon: 'trash', danger: true, run: () => discard([d]) },
  ];

  // O que não cabe na legenda: capítulo, tamanho, tempo e última leitura.
  const factsOf = (d) => [reading(d) && d.chapter, done(d) ? count(d.pages, 'página', 'páginas') : '', reading(d) && d.left && timeText(d.left), d.page || d.pct ? `Última leitura ${whenOf(d.opened, { hour: true })}` : 'Nunca aberto', d.shelf && `Na prateleira ${d.shelf}`].filter(Boolean);

  function detail(d) {
    const remarks = h('p', { class: 'notes-count', hidden: true });
    Promise.all([db.notesCount(d.id), db.daysOf(d.id)]).then(([n, days]) => { remarks.textContent = [n && count(n, 'anotação', 'anotações'), days > 1 && `Lido em ${days} dias diferentes`].filter(Boolean).join('. '); remarks.hidden = !remarks.textContent; });
    const box = h('dialog', { class: 'detail', 'aria-label': d.title }), source = d.fileName && h('p', { class: 'source', title: d.fileName }, `Arquivo: ${d.fileName}`), cover = volume(d, 400);
    const again = () => { box.close(); detail(d); };
    box.append(
      h('button', { class: 'shut', 'aria-label': 'Fechar', onclick: () => box.close() }, icon('close')),
      h('a', { ...go(d, () => cover), tabindex: '-1', 'aria-hidden': 'true' }, cover),
      h('div', {},
        h('h2', {}, d.title),
        d.subtitle && h('p', { class: 'subtitle' }, d.subtitle),
        d.author && h('p', { class: 'author' }, d.author),
        (d.publisher || d.year) && h('p', { class: 'imprint' }, [d.publisher, d.year].filter(Boolean).join(', ')),
        place(d), !done(d) && bar(d),
        h('p', { class: 'more-facts' }, factsOf(d).map((x) => h('span', {}, x))),
        missing.has(d.id) && h('p', { class: 'gone' }, 'O arquivo não está mais neste navegador. Ao abrir, você poderá escolhê-lo de novo.'),
        remarks, source,
        h('a', { class: 'primary', ...go(d, () => cover), autofocus: true }, startOf(d)),
        h('label', { class: 'field' }, h('span', {}, 'Prateleira'), shelfSelect('Prateleira', d.shelf || '', async (s) => { box.close(); if (!(await move([d], s))) detail(d); })),
        h('fieldset', { class: 'cloths' }, h('legend', {}, 'Cor da lombada'), [['Automática', coloursOf({ ...d, cloth: null })?.main || clothOf({ ...d, cloth: null })[1]], ...CLOTHS].map(([name, c], k) =>
          h('label', { style: `background:${c}`, class: k ? '' : 'auto', title: name }, h('input', { type: 'radio', name: 'cloth', 'aria-label': name, checked: k ? d.cloth === k - 1 : d.cloth == null, onchange: () => { edit(d, { cloth: k ? k - 1 : null }).then(render); } })))),
        h('div', { class: 'row' },
          h('button', { onclick: async () => { box.close(); await amend(d); detail(d); } }, icon('pen'), 'Editar'),
          h('button', { class: 'danger', onclick: async () => { box.close(); if (!(await discard([d]))) again(); } }, icon('trash'), 'Remover PDF'))));
    box.addEventListener('close', () => { box.remove(); refocus(d); });
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    document.body.append(box);
    box.showModal();
  }

  /** As páginas marcadas de um livro, sem abrir a leitura; escolher uma abre o leitor nela. */
  async function showMarks(d) {
    const marks = new Marks(d.id, await db.marksOf(d.id), () => { view.draw(); amount(); });
    delete d.marks;
    const box = h('dialog', { class: 'marks-of', 'aria-label': `Marcadores de ${d.title}` }), total = h('span', {});
    const amount = () => { total.textContent = marks.list.length ? count(marks.list.length, 'página marcada', 'páginas marcadas') : ''; };
    const view = markList({ marks, go: (m) => { const from = bookAt(d); box.close(); openBook(d, from, m.page); } });
    box.append(h('header', {}, h('div', {}, h('h2', {}, 'Marcadores'), h('p', { title: d.title }, d.title), total), h('button', { 'aria-label': 'Fechar', onclick: () => box.close() }, icon('close'))), view.el);
    amount();
    box.addEventListener('close', () => { box.remove(); refocus(d); });
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    document.body.append(box);
    box.showModal();
  }

  /* ---------- livros ---------- */

  // Lugar do livro na linha, em rem. Vale também para o que já está desenhado e só mudou de lugar.
  const settle = (el, b, view, from) => {
    if (view === 'bound') { Object.assign(el.style, { width: `${b.w}rem`, height: `${b.h}rem`, marginLeft: `${b.x - from}rem` }); return el; }
    Object.assign(el.style, { left: `${b.x}rem`, width: `${b.w}rem` });
    if (view === 'spines') el.style.setProperty('--h', `${b.h}rem`);
    el.classList.toggle('lean', !!b.lean);
    return el;
  };
  const labelOf = (d) => `${d.title}. ${d.author ? `${d.author}. ` : ''}${count(d.pages, 'página', 'páginas')}. ${progressOf(d)}${missing.has(d.id) ? '. Arquivo indisponível' : ''}`;
  function bookEl({ d, facing, w, h: high, fit }) {
    const { view } = prefs, bound = view === 'bound', spine = view === 'spines' && !facing;
    const seed = hash(d.id), [, cloth, foil] = clothOf(d);
    // Link, e não botão: o Firefox não deixa arrastar botões.
    const link = h('a', {
      href: `#/ler/${d.id}`, role: 'button', class: bound ? 'codex' : spine ? `spine band${seed % 4}${fit > 1 ? ' long' : ''}${fit > 2 ? ' wordy' : ''}` : 'open', draggable: 'true', data: { id: d.id },
      'aria-label': labelOf(d),
      'aria-pressed': picking ? `${picking.has(d)}` : undefined, 'aria-haspopup': picking || bound ? undefined : 'dialog', 'aria-expanded': bound && !picking ? 'false' : undefined, style: spine ? `--cloth:${cloth};--foil:${foil}` : null,
      onclick: (e) => {
        if (e.ctrlKey || e.metaKey) return; // abre em outra aba
        e.preventDefault();
        if (!picking) { tip.hidden = true; return bound ? touch(d, e) : detail(d); }
        picking.has(d) ? picking.delete(d) : picking.add(d);
        link.setAttribute('aria-pressed', `${picking.has(d)}`);
        renderTray();
      },
      onkeydown: (e) => { if (e.key === 'Delete') { tip.hidden = true; discard(picking?.has(d) ? [...picking] : [d]); } else if (e.key === ' ') { e.preventDefault(); if (bound && pulled?.d === d) putBack(); else link.click(); } },
      oncontextmenu: (e) => {
        e.preventDefault(); tip.hidden = true;
        const r = link.getBoundingClientRect(); // pela tecla de menu não há ponteiro
        openMenu(bookMenu(d), e.button === 2 ? { x: e.clientX, y: e.clientY } : { x: r.left + 12, y: r.top + 24 });
      },
      ondragstart: (e) => {
        tip.hidden = true;
        dragged = picking?.has(d) ? [...picking] : [d];
        e.dataTransfer.setData('text/plain', d.title);
        e.dataTransfer.effectAllowed = 'move';
        shelvesEl.classList.add('dragging');
      },
      ondragend: () => { dragged = null; shelvesEl.classList.remove('dragging'); mark(null); paint(); },
    });
    if (bound) {
      dress(link, d, dyed);
      link.append(skin(d, { w, h: high }, prefs.bound), prefs.bound.marks && reading(d) ? h('i', { class: 'tail' }) : '');
      return link;
    }
    if (spine) { link.append(h('span', {}, d.title), reading(d) ? h('i', { class: 'tail' }) : ''); return link; }
    const status = missing.has(d.id) ? h('small', { class: 'gone' }, 'Arquivo indisponível') : h('small', {}, progressOf(d));
    const name = h('strong', {}, d.title), author = d.author ? h('span', { class: 'author' }, d.author) : '';
    if (view === 'list') {
      // As colunas têm título lá em cima: aqui ficam só os valores.
      const how = missing.has(d.id) ? status : reading(d) && d.pct > 0 ? [bar(d), h('small', {}, `${d.pct}%`)] : status;
      link.append(h('span', { class: 'thumb' }, volume(d, 48)), h('span', { class: 'name' }, name, author), h('span', { class: 'how' }, how),
        h('span', { class: 'num pages' }, `${d.pages}`), h('span', { class: 'num when' }, d.page || d.pct ? whenOf(d.opened) : 'nunca'));
    } else if (view === 'covers') link.append(h('span', { class: 'stand' }, volume(d, w * rem)), name, author, h('span', { class: 'how' }, status, reading(d) && d.pct > 0 ? bar(d) : ''));
    else link.append(volume(d, w * rem), name);
    return h('div', { class: `item ${{ spines: 'facing', covers: 'front-cover', list: 'entry' }[view]}` }, link,
      menuButton({ class: 'more', 'aria-label': `Opções de ${d.title}` }, icon('more'), () => bookMenu(d)));
  }
  let dragged = null;
  // As cores tiradas das capas são gravadas em lotes, com a rolagem parada.
  const fresh = new Set();
  let saving = 0;
  function dyed(d) { fresh.add(d); clearTimeout(saving); saving = setTimeout(storeDyes, 700); }
  async function storeDyes() { const list = [...fresh]; fresh.clear(); for (const d of list) await db.change('docs', d.id, (x) => { x.dye = d.dye; }).catch(() => {}); }

  // O livro por extenso ao passar o mouse ou focar: na lombada, sem título embaixo, ou quando o nome aparece cortado.
  const tip = h('div', { class: 'spine-tip', hidden: true, 'aria-hidden': 'true' });
  const clipped = (el) => !el?.offsetWidth || el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
  function showTip(e) {
    const el = e.target.closest?.('.spine, .codex, .item > .open');
    if (!el || dragged || el.matches('.away') || (!el.matches('.spine, .codex') && !clipped(el.querySelector('strong')))) { tip.hidden = true; return; }
    const d = docs.find((x) => x.id === el.dataset.id), r = el.getBoundingClientRect();
    tip.replaceChildren(h('b', {}, d.title), d.subtitle ? h('span', {}, d.subtitle) : '', d.author ? h('i', {}, d.author) : '', h('span', {}, `${count(d.pages, 'página', 'páginas')}, ${progressOf(d).toLowerCase()}`));
    tip.hidden = false;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, r.left + Math.min(r.width, 320) / 2 - tip.offsetWidth / 2))}px`;
    const over = r.top - tip.offsetHeight - 14;
    tip.style.top = `${over > 8 ? over : Math.min(innerHeight - tip.offsetHeight - 8, r.bottom + 10)}px`;
  }

  /* ---------- prateleiras ---------- */

  function groups() {
    const { group } = prefs, books = pickBooks(docs, { query, ...where(), state, sort: prefs.sort }), shown = groupBooks(books, group, shelves());
    // Um título só aparece quando diz algo que os controles ainda não dizem.
    const said = group === 'none' || (shown.length === 1 && (group === 'shelf' ? only !== null || shown[0].name === LOOSE : group === 'state' ? state : false));
    for (const g of shown) g.head = !said;
    return shown;
  }

  // As mesmas opções servem ao título da prateleira e, quando só ela está à vista, ao menu de prateleiras.
  function shelfItems(name) {
    const at = prefs.shelves.indexOf(name);
    const swap = (to) => { [prefs.shelves[at], prefs.shelves[to]] = [prefs.shelves[to], prefs.shelves[at]]; keep(); rearrange(main, render); };
    const item = (label, run, disabled) => ({ label, run, disabled });
    return [
      item('Mover para cima', () => swap(at - 1), at === 0),
      item('Mover para baixo', () => swap(at + 1), at === prefs.shelves.length - 1),
      item('Renomear', async () => {
        const next = (await ask({ title: 'Renomear prateleira', ok: 'Salvar', input: 'text', value: name }))?.trim();
        if (!next || next === name) return;
        if (next === LOOSE || prefs.shelves.some((s) => s !== name && fold(s) === fold(next))) return toast(`A prateleira “${next}” já existe.`);
        prefs.shelves[at] = next;
        const list = docs.filter((d) => d.shelf === name);
        await Promise.all(list.map((d) => edit(d, { shelf: next })));
        if (only === name) only = next;
        render();
      }),
      item('Desfazer prateleira', async () => {
        const list = docs.filter((d) => d.shelf === name);
        if (list.length && !(await ask({ title: `Desfazer a prateleira “${name}”?`, text: `${count(list.length, 'livro continua', 'livros continuam')} na estante, em “${LOOSE}”.`, ok: 'Desfazer prateleira' }))) return;
        await Promise.all(list.map((d) => edit(d, { shelf: '' })));
        prefs.shelves = prefs.shelves.filter((s) => s !== name);
        if (only === name) only = null;
        render();
      })];
  }

  /* ---------- as linhas ---------- */

  const field = h('div', { class: 'field-of-books' });
  const shelvesEl = h('div', { class: 'shelves', role: 'region', 'aria-label': 'Livros' }, field);
  const summary = h('p', { class: 'sr-only', role: 'status' });
  const vase = Object.assign(plant(), { hidden: false });
  const heads = h('div', { class: 'columns', 'aria-hidden': 'true', hidden: true });
  let rem = 16, plan = { rows: [], index: new Map(), height: 0 }, width = 0;
  const drawn = new Map(); // linha → elemento
  let made = new Map(); // livro → { el, key }: o que está na tela e pode ser reaproveitado

  function lineEl(row) {
    const flat = binding(), el = h('div', { class: `line ${row.kind}${row.kind === 'rack' && prefs.bound.wood ? ' wooden' : ''}`, style: `height:${row.h}rem;${flat ? '' : `transform:translateY(${row.y}rem)`}` });
    let from = 0;
    if (row.kind === 'head') for (const g of row.parts) {
      const real = prefs.group === 'shelf' && g.group !== LOOSE;
      el.append(h('div', { style: `left:${g.x}rem;width:${g.w}rem` }, h('h3', { title: g.group }, g.group), h('span', { 'aria-label': count(g.total, 'livro', 'livros') }, `${g.total}`),
        real && !query.trim() ? menuButton({ 'aria-label': `Opções da prateleira ${g.group}` }, icon('more'), () => shelfItems(g.group)) : ''));
    }
    for (const b of row.books) {
      const key = `${prefs.view}|${prefs.size}|${b.facing}`, had = made.get(b.d.id);
      const book = had?.key === key ? had.el : bookEl(b);
      made.set(b.d.id, { el: book, key });
      el.append(settle(book, b, prefs.view, from));
      from = b.x + b.w;
    }
    if (pulled && plan.rows[plan.index.get(pulled.d.id)?.row] === row) attach(el, row);
    if (row.vase) el.append(vase);
    return el;
  }

  /** Desenha as linhas à vista, com folga, e solta as que ficaram longe. */
  function paint() {
    const top = shelvesEl.scrollTop / rem, high = shelvesEl.clientHeight / rem;
    const spare = binding() ? 0.4 : 0.8; // uma fileira de lombadas tem dezenas de livros: menos folga
    const [a, b] = between(plan.rows, top - high * spare, top + high * (1 + spare)), needed = new Set();
    for (let i = a; i < b; i++) needed.add(i);
    // O livro com o foco e o que está sendo arrastado não podem sumir no meio do gesto.
    for (const id of [document.activeElement?.closest?.('.shelves [data-id]')?.dataset.id, dragged?.[0]?.id, pulled?.d.id]) if (plan.index.has(id)) needed.add(plan.index.get(id).row);
    for (const [i, el] of drawn) if (!needed.has(i)) { el.remove(); drawn.delete(i); for (const x of plan.rows[i].books) made.delete(x.d.id); }
    let after = null; // de baixo para cima, para o Tab seguir a ordem das linhas
    for (const i of [...needed].sort((x, y) => y - x)) {
      if (!drawn.has(i)) { const el = lineEl(plan.rows[i]); drawn.set(i, el); field.insertBefore(el, after); }
      after = drawn.get(i);
    }
    // Nas lombadas as linhas correm normalmente na página; as que não estão desenhadas viram espaço.
    if (binding()) { let end = 0; for (const i of [...needed].sort((x, y) => x - y)) { const row = plan.rows[i]; drawn.get(i).style.marginTop = `${row.y - end}rem`; end = row.y + row.h; } }
    if (pulled?.fresh) { pulled.fresh = false; pulled.out.settle(); }
  }

  // O livro no alto da tela, para reencontrá-lo depois que tudo mudar de lugar.
  // Enquanto a pessoa não rola, a referência é a mesma: abrir e fechar o painel devolve cada livro ao lugar.
  let held = null;
  function anchor() {
    if (shelvesEl.hidden || shelvesEl.scrollTop < 8) return null;
    if (held && Math.abs(held.at - shelvesEl.scrollTop) < 2) return held;
    const top = shelvesEl.scrollTop / rem, row = plan.rows.slice(between(plan.rows, top + 0.5, top + 1)[0]).find((r) => r.books.length);
    return row ? { ids: row.books.map((b) => b.d.id), off: row.y - top } : null;
  }
  /** Refaz as linhas. `hold`: âncora devolvida por anchor(), ou uma posição em px. Com `whole`, a linha aparece inteira, com o título do grupo. */
  function relay(hold = anchor()) {
    if (flowing()) return;
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    // A barra de rolagem não desalinha os livros do resto da página.
    main.style.setProperty('--bar', `${shelvesEl.offsetWidth - shelvesEl.clientWidth}px`);
    const style = getComputedStyle(field);
    width = field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (!width) return;
    const focused = document.activeElement?.closest?.('.shelves [data-id]')?.dataset.id;
    const old = made;
    for (const el of drawn.values()) el.remove();
    drawn.clear();
    plan = arrange(shown, { view: prefs.view, size: prefs.size, width: width / rem, decor: prefs.decor, titles: prefs.titles, bound: prefs.bound });
    field.classList.toggle('flowed', binding());
    if (pulled && (picking || !binding() || !plan.index.has(pulled.d.id))) pulled = null;
    heads.replaceChildren(...Array.from({ length: listCols(width / rem) }, (_, k) => h('div', { class: k && !plan.rows.some((r) => r.books.length > k) ? 'spare' : '' }, h('span', { class: 'name' }, 'Livro e autor'), ...[['how', 'Progresso'], ['pages', 'Páginas'], ['when', 'Última leitura']].map(([c, t]) => h('span', { class: c }, t)))));
    field.style.height = `${plan.height}rem`;
    if (typeof hold === 'number') shelvesEl.scrollTop = hold;
    else if (hold) {
      const id = hold.ids.find((x) => plan.index.has(x)), at = id ? plan.index.get(id).row : -1, row = plan.rows[at];
      if (row && hold.whole) shelvesEl.scrollTop = (plan.rows[at - 1]?.kind === 'head' ? plan.rows[at - 1].y : at ? row.y - 0.5 : 0) * rem;
      else if (row) shelvesEl.scrollTop = (row.y - Math.max(hold.off, 0.5 - row.h)) * rem;
    }
    held = hold && typeof hold === 'object' ? { ids: hold.ids, off: hold.off, at: shelvesEl.scrollTop } : null;
    paint();
    for (const [id, x] of old) if (!x.el.isConnected && made.get(id) === x) made.delete(id);
    if (focused && document.activeElement?.dataset?.id !== focused) shelvesEl.querySelector(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
  }
  /** Leva o foco a um livro, mesmo que a linha dele ainda não exista na tela. */
  function focusBook(d) {
    const row = plan.rows[plan.index.get(d.id)?.row];
    if (!row) return;
    const top = shelvesEl.scrollTop / rem, high = shelvesEl.clientHeight / rem;
    if (row.y < top) shelvesEl.scrollTop = (row.y - 0.5) * rem;
    else if (row.y + row.h > top + high) shelvesEl.scrollTop = (row.y + row.h - high) * rem;
    paint();
    shelvesEl.querySelector(`[data-id="${d.id}"]`)?.focus({ preventScroll: true });
  }

  /* ---------- lombadas: puxar e guardar ---------- */

  let pulled = null; // { d, out, at, fresh }: o livro fora da fileira
  const slip = (d) => [
    h('h3', { title: d.title }, d.title), d.subtitle && h('p', { class: 'sub', title: d.subtitle }, d.subtitle), d.author && h('p', { class: 'writer', title: d.author }, d.author),
    place(d), reading(d) && d.pct > 0 && bar(d),
    missing.has(d.id) && h('p', { class: 'gone' }, 'Arquivo indisponível'),
    h('div', { class: 'act' }, h('a', { class: 'primary', ...go(d, () => bookAt(d)) }, icon('book'), startOf(d)),
      menuButton({ class: 'more', 'aria-label': `Opções de ${d.title}` }, icon('more'), () => bookMenu(d).slice(1))),
    h('button', { class: 'shut', 'aria-label': 'Guardar na estante', data: { tip: 'Guardar' }, onclick: () => { putBack(); refocus(d); } }, icon('close'))];
  function attach(line, row, moving = false) {
    const { d } = pulled, link = line.querySelector(`[data-id="${d.id}"]`), b = row.books.find((x) => x.d === d);
    pulled.out = lift({ d, b, width: width / rem, above: row.y, rem, options: prefs.bound, card: slip(d), calm: !moving || calm() });
    link.after(pulled.out.el); // logo depois do livro: o Tab segue dele para os botões
    link.classList.add('away');
    line.classList.add('holding');
    link.setAttribute('aria-expanded', 'true');
    pulled.fresh = true;
  }
  function pull(d) {
    if (pulled?.d === d) return;
    putBack();
    const at = plan.index.get(d.id);
    if (!at) return;
    tip.hidden = true;
    pulled = { d, at: performance.now() };
    paint();
    attach(drawn.get(at.row), plan.rows[at.row], true);
    paint();
    // O livro e o bilhete inteiros à vista, sem ficar sob o cabeçalho.
    const box = shelvesEl.getBoundingClientRect(), parts = [...pulled.out.el.querySelectorAll('.slip')].map((x) => x.getBoundingClientRect()), base = pulled.out.el.getBoundingClientRect();
    const low = Math.max(base.bottom + rem, ...parts.map((r) => r.bottom)) + rem / 2 - box.bottom, high = Math.min(base.top, ...parts.map((r) => r.top)) - rem / 2 - box.top;
    const by = high < 0 ? high : low > 0 ? Math.min(low, high) : 0;
    if (by) shelvesEl.scrollBy({ top: by, behavior: calm() ? 'instant' : 'smooth' });
  }
  function putBack() {
    if (!pulled) return;
    const { d, out } = pulled, link = shelvesEl.querySelector(`[data-id="${d.id}"]`);
    pulled = null;
    link?.setAttribute('aria-expanded', 'false');
    const line = link?.closest('.line');
    out.back(() => { if (pulled?.d !== d) link?.classList.remove('away'); if (!line?.querySelector('.pulled')) line?.classList.remove('holding'); });
  }
  /** Clique puxa, de novo guarda; o teclado puxa com Enter e abre com outro Enter. */
  function touch(d, e) {
    if (pulled?.d !== d) return pull(d);
    if (!e.detail) openBook(d, bookAt(d)); else if (e.detail === 1) putBack();
  }

  /* ---------- galeria ---------- */

  const caption = (d) => [
    h('div', { class: 'name tells' }, h('h3', { title: d.title }, d.title)),
    h('p', { class: 'author tells', title: d.author || null }, d.author || ''),
    h('p', { class: 'meta tells' }, [reading(d) ? placeOf(d) : count(d.pages, 'página', 'páginas'), missing.has(d.id) ? 'Arquivo indisponível' : reading(d) && !d.pct ? 'Lendo' : progressOf(d)].join(' · ')),
    h('div', { class: `gauge tells${reading(d) && d.pct > 0 ? '' : ' unread'}` }, bar(d)),
    h('div', { class: 'act' },
      picking ? h('button', { class: 'primary', 'aria-pressed': `${picking.has(d)}`, onclick: () => { pick(d); scene.focus(); } }, icon(picking.has(d) ? 'tick' : 'plus'), picking.has(d) ? 'Selecionado' : 'Selecionar')
        : h('a', { class: 'primary', ...go(d, () => scene.coverEl()) }, icon('book'), startOf(d)),
      !picking && menuButton({ class: 'more', 'aria-label': `Opções de ${d.title}` }, icon('more'), () => bookMenu(d).slice(1)))];
  const pick = (d) => { picking.has(d) ? picking.delete(d) : picking.add(d); renderTray(); scene.remark(); };
  // Na galeria não há o destaque da leitura atual: ela fica à mão no cabeçalho, e o resumo abre ao passar o mouse ou clicar.
  const lately = h('div', { class: 'lately', hidden: true });
  const latelyButton = h('button', { 'aria-expanded': 'false', 'aria-controls': 'ultima', onclick: () => { const open = card.hidden || !pinned; pinned = open; showLast(open); } }, icon('book'), h('span', {}, 'Última leitura'));
  const card = h('div', { class: 'last-read', id: 'ultima', role: 'group', 'aria-label': 'Última leitura', hidden: true });
  let pinned = false, waiting = 0;
  function showLast(open) { clearTimeout(waiting); card.hidden = !open; if (!open) pinned = false; latelyButton.setAttribute('aria-expanded', `${open}`); }
  const soon = (open, ms) => { clearTimeout(waiting); waiting = setTimeout(() => showLast(open), ms); };
  lately.append(latelyButton, card);
  lately.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { if (card.hidden) soon(true, 140); else clearTimeout(waiting); } });
  lately.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pinned) soon(false, 260); });
  lately.addEventListener('focusout', (e) => { if (e.relatedTarget && !lately.contains(e.relatedTarget)) showLast(false); });
  lately.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !card.hidden) { e.stopPropagation(); showLast(false); latelyButton.focus({ preventScroll: true }); } });
  on(document, 'pointerdown', (e) => { if (!card.hidden && !lately.contains(e.target)) showLast(false); });
  function renderLast() {
    const [last] = docs.filter(reading).sort(SORTS.opened[1]);
    lately.hidden = !flowing() || !last;
    if (lately.hidden) return showLast(false);
    const cover = volume(last, 90);
    card.replaceChildren(cover, h('div', {},
      h('b', { title: last.title }, last.title), last.author && h('p', { class: 'author' }, last.author),
      place(last), bar(last),
      h('a', { class: 'primary', ...go(last, () => cover) }, startOf(last))));
  }
  const acts = {
    caption, label: labelOf,
    marked: (d) => (picking ? picking.has(d) : null),
    press: (d) => { if (picking) pick(d); return !!picking; },
    open: (d, from) => openBook(d, from), details: detail,
    menu: (d, at) => openMenu(bookMenu(d), at),
    erase: (d) => discard(picking?.has(d) ? [...picking] : [d]),
    // Uma busca mostra outro livro sem esquecer onde a pessoa estava.
    chosen: (d, auto) => { if (!auto || !docs.some((x) => x.id === chosen)) chosen = d.id; },
  };
  const flat = gallery(acts);
  // A tela da sala é leve; o motor em 3D ela busca sozinha. Sem WebGL, a galeria assume o lugar dela.
  let room = false;
  /** `net`: o motor nem chegou a ser lido; a próxima visita tenta de novo. */
  function lost(net) {
    const now = room; room = false; no3d = !net || navigator.onLine; now.close(); now.el.remove();
    if (!immersed()) return;
    toast('Este navegador não mostra a cena em 3D. Seus livros estão na Galeria.'); syncControls(); render();
  }
  if (!no3d) room = immersive({ ...acts, open: (d) => room.depart(d), room: () => prefs.room, put: (more) => { prefs.room = tidyRoom({ ...prefs.room, ...more }); keep(); }, lamp: () => putRoom({ lit: !prefs.room.lit }, false), lost, found: (d) => dyed(d) });
  function putRoom(more, redo) { if (more.quality) { more.gauge = null; if (room) room.forgetGauge(); } prefs.room = tidyRoom({ ...prefs.room, ...more }); keep(); if (redo) syncControls(); if (room) { if (redo) room.redress(); else room.relight(); } }
  const stageNow = () => (immersed() && room ? room : flat);
  /** A cena da vez: a galeria ou a sala. */
  const scene = {
    get el() { return stageNow().el; }, get current() { return stageNow().current; }, coverEl: () => stageNow().coverEl(),
    focus: () => stageNow().focus(), key: (e) => stageNow().key(e), remark: () => stageNow().remark(),
    set(...a) { const now = stageNow(), other = now === flat ? room : flat; if (other) other.rest(); now.set(...a); },
    rest() { flat.rest(); if (room) room.rest(); }, close() { flat.close(); if (room) room.close(); },
  };
  const openHere = (d, from) => (immersed() && room && room.current === d ? room.depart(d) : openBook(d, from));
  on(document, 'keydown', (e) => {
    const free = e.target === document.body || (main.contains(e.target) && !e.target.matches('input, select'));
    if (e.key === '/' && free && docs.length) { e.preventDefault(); search.focus(); return search.select(); }
    scene.key(e);
  });

  /* ---------- soltar um livro numa prateleira ---------- */

  let target = null;
  function mark(group) {
    if (group === target) return;
    target = group;
    for (const [i, el] of drawn) {
      const part = group !== null && plan.rows[i].parts.find((p) => p.group === group);
      el.classList.toggle('drop-on', !!part);
      if (part) el.style.setProperty('--from', `${part.x}rem`), el.style.setProperty('--wide', `${part.w}rem`);
    }
  }
  on(shelvesEl, 'dragover', (e) => {
    const line = dragged && prefs.group === 'shelf' && e.target.closest('.line');
    if (!line) return mark(null);
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    // Prateleiras pequenas dividem a linha: vale a que está debaixo do mouse, ou a mais próxima.
    const parts = plan.rows[[...drawn].find(([, el]) => el === line)[0]].parts, x = (e.clientX - line.getBoundingClientRect().left) / rem;
    mark(parts.findLast((p) => p.x <= x + 1)?.group ?? parts[0].group);
  });
  on(shelvesEl, 'click', (e) => { if (pulled && !e.target.closest('[data-id], .pulled')) putBack(); });
  on(shelvesEl, 'dblclick', (e) => {
    if (!pulled || e.target.closest('.slip') || !(performance.now() - pulled.at < 900 || e.target.closest('.tome'))) return;
    openBook(pulled.d, bookAt(pulled.d));
  });
  on(shelvesEl, 'contextmenu', (e) => { if (pulled && e.target.closest('.tome')) { e.preventDefault(); openMenu(bookMenu(pulled.d), { x: e.clientX, y: e.clientY }); } });
  on(shelvesEl, 'dragleave', (e) => { if (!shelvesEl.contains(e.relatedTarget)) mark(null); });
  on(shelvesEl, 'drop', (e) => {
    const group = target;
    mark(null);
    if (!dragged || group === null) return;
    e.preventDefault();
    const shelf = group === LOOSE ? '' : group, list = dragged.filter((d) => (d.shelf || '') !== shelf);
    if (list.length) { picking = null; move(list, shelf); }
  });

  // Lixeira que aparece só enquanto um livro é arrastado.
  const bin = h('div', { class: 'bin', 'aria-hidden': 'true' }, icon('trash'), 'Solte aqui para remover');
  bin.addEventListener('dragover', (e) => { if (dragged) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; bin.classList.add('hot'); } });
  bin.addEventListener('dragleave', () => bin.classList.remove('hot'));
  bin.addEventListener('drop', (e) => { bin.classList.remove('hot'); if (dragged) { e.preventDefault(); const list = dragged; setTimeout(() => discard(list)); } });
  const tray = h('div', { class: 'tray', role: 'region', 'aria-label': 'Livros selecionados', hidden: true });

  let shown = [];
  /** Conteúdo novo. Sem `hold`, a leitura da estante continua no mesmo livro. */
  function render(hold) {
    if (only === FAV ? !docs.some((d) => d.fav) : only && !shelves().includes(only)) only = null;
    shown = flowing() ? [{ name: '', books: pickBooks(docs, { query, ...where(), state, sort: prefs.sort }) }].filter((g) => g.books.length) : groups();
    renderControls();
    made = new Map();
    const empty = !shown.length;
    blank.replaceChildren(empty ? nothing() : '');
    blank.hidden = !empty;
    for (const x of [flat.el, room && room.el].filter(Boolean)) x.hidden = !flowing() || empty || x !== scene.el;
    shelvesEl.hidden = flowing();
    heads.hidden = empty || prefs.view !== 'list';
    if (flowing()) scene.set(shown[0]?.books || [], chosen, typeof hold === 'number');
    else { scene.rest(); relay(typeof hold === 'number' || hold?.ids ? hold : undefined); }
    const n = shown.reduce((s, g) => s + g.books.length, 0);
    if (summary.dataset.n !== `${n}`) { summary.dataset.n = n; summary.textContent = count(n, 'livro à vista', 'livros à vista'); }
    renderTray();
  }
  /** Troca de filtro: volta para onde a pessoa estava naquele filtro, ou para o começo. */
  function refilter(change, animate = true) {
    if (!flowing()) spots.set(spotKey(), shelvesEl.scrollTop);
    trail.clear();
    change();
    const go = () => render(spots.get(spotKey()) || 0);
    if (animate) rearrange(main, go); else go();
  }
  const blank = h('div', { class: 'blank', hidden: true });

  // Nada encontrado: diz por quê e oferece o caminho de volta.
  function nothing() {
    const q = query.trim(), place = only === null ? '' : ` em ${shelfName(only)}`;
    const bare = !q && !state && only;
    const title = bare ? `A prateleira “${only}” está vazia` : q ? `Nenhum livro com “${q}”${place}` : { [STATES[0]]: 'Nenhum livro em andamento', [STATES[1]]: 'Nada esperando por você', [STATES[2]]: 'Nenhum livro concluído ainda' }[state] || 'Nada por aqui ainda';
    const hint = q ? 'Confira a grafia ou procure por parte do título, do autor ou da prateleira.'
      : { [STATES[0]]: 'O livro que você começar a ler aparece aqui.', [STATES[1]]: 'Todos os livros daqui já foram abertos.', [STATES[2]]: 'Ao chegar à última página, o livro vem para cá.' }[state] || (bare ? 'Mova um livro para cá pelos detalhes dele, ou adicione um PDF: ele já entra nesta prateleira.' : 'Adicione um PDF para começar.');
    return h('div', { class: 'nothing', role: 'status' }, h('h3', {}, title), h('p', {}, hint),
      h('button', { class: 'soft', onclick: () => { refilter(() => { query = search.value = ''; only = state = null; }); search.focus({ preventScroll: true }); } }, 'Mostrar todos os livros'));
  }

  function renderTray() {
    tray.hidden = !picking;
    main.classList.toggle('picking', !!picking);
    pickButton.setAttribute('aria-pressed', `${!!picking}`);
    if (!picking) return;
    const list = [...picking];
    const finish = () => { picking = null; render(); };
    tray.replaceChildren(
      h('span', { role: 'status' }, list.length ? count(list.length, 'selecionado', 'selecionados') : 'Clique nos livros'),
      list.length ? shelfSelect('Mover para…', null, async (s) => { if (await move(list, s)) finish(); else renderTray(); }) : '',
      list.length ? h('button', { class: 'danger', onclick: () => discard(list) }, icon('trash'), 'Remover') : '',
      h('button', { class: 'primary', onclick: finish }, 'Pronto'));
  }

  /* ---------- topo ---------- */

  const resume = h('section', { class: 'resume', 'aria-labelledby': 'agora' });
  const fold1 = () => { prefs.folded = !prefs.folded; keep(); rearrange(main, () => { renderResume(); relay(); resume.querySelector('.fold')?.focus({ preventScroll: true }); }); };
  const foldButton = () => h('button', { class: `fold${prefs.folded ? ' folded' : ''}`, 'aria-label': prefs.folded ? 'Mostrar o destaque inteiro' : 'Recolher o destaque', 'aria-expanded': `${!prefs.folded}`, data: { tip: prefs.folded ? 'Expandir' : 'Recolher' }, onclick: fold1 }, icon('down'));
  function renderResume() {
    if (!docs.length) return resume.replaceChildren(welcome());
    const now = docs.filter(reading).sort(SORTS.opened[1]), [last] = now, slim = prefs.folded || short.matches;
    renderLast();
    if (flowing()) return resume.replaceChildren(); // na galeria, o destaque é o livro do centro
    resume.replaceChildren(last ? (slim ? folded(last) : current(last, now.slice(1, 4))) : idle(slim));
  }
  function current(d, others) {
    const cover = volume(d, 90);
    return h('div', { class: 'alcove' },
      h('a', { ...go(d, () => cover), class: 'standing', tabindex: '-1', 'aria-hidden': 'true' }, cover),
      h('div', { class: 'now' },
        h('h2', { id: 'agora', class: 'sr-only' }, 'Continue de onde parou'),
        h('p', { class: 'headline', title: d.title }, d.title),
        d.author && h('p', { class: 'author' }, d.author),
        d.chapter && h('p', { class: 'chapter-now', title: d.chapter }, d.chapter)),
      h('div', { class: 'pace' },
        h('p', { class: 'place' }, h('span', {}, `${placeOf(d)}${d.pct ? ` · ${d.pct}%` : ''}`), h('span', {}, d.left ? timeText(d.left) : '')), bar(d),
        missing.has(d.id) ? h('p', { class: 'gone' }, 'O arquivo não está mais neste navegador.') : h('p', { class: 'facts' }, `Última leitura ${whenOf(d.opened, { hour: true })}`)),
      others.length ? h('div', { class: 'others', role: 'group', 'aria-label': 'Também em andamento' }, others.map((x) => {
        const small = volume(x, 60);
        return h('a', { ...go(x, () => small), 'aria-label': `${startOf(x)}: ${x.title}, ${placeOf(x).toLowerCase()}`, title: `Também em andamento: ${x.title}\n${placeOf(x)}` }, small);
      })) : '',
      h('div', { class: 'act' }, h('a', { class: 'primary', ...go(d, () => cover) }, icon('book'), startOf(d)),
        menuButton({ class: 'more', 'aria-label': `Opções de ${d.title}` }, icon('more'), () => bookMenu(d).slice(1)), foldButton()));
  }
  function folded(d) {
    const cover = volume(d, 40);
    return h('div', { class: 'alcove slim' },
      h('a', { ...go(d, () => cover), class: 'standing', tabindex: '-1', 'aria-hidden': 'true' }, cover),
      h('h2', { id: 'agora', class: 'headline', title: d.title }, d.title),
      h('div', { class: 'pace' }, bar(d), h('span', {}, d.pct ? `${d.pct}%` : placeOf(d))),
      h('div', { class: 'act' }, h('a', { class: 'primary', ...go(d, () => cover) }, icon('book'), startOf(d)), !short.matches && foldButton()));
  }
  // Há livros, mas nenhum começado: a biblioteca sugere os que esperam.
  function idle(slim) {
    const next = docs.filter((d) => !done(d)).sort(SORTS.added[1]).slice(0, 3), some = next.length ? next : [...docs].sort(SORTS.opened[1]).slice(0, 3);
    return h('div', { class: `alcove idle${slim ? ' slim' : ''}` },
      !slim && h('div', { class: 'waiting' }, some.map((d) => { const cover = volume(d, 100); return h('a', { ...go(d, () => cover), 'aria-label': `${startOf(d)}: ${d.title}`, title: d.title }, cover); })),
      h('div', { class: 'now' },
        h('h2', { id: 'agora', class: 'headline' }, next.length ? 'O que vamos ler agora?' : 'Você terminou todos os livros'),
        !slim && h('p', {}, next.length ? 'Nenhum livro em andamento. Escolha uma capa para começar, ou procure na sua biblioteca.' : 'Releia um favorito da estante ou adicione um novo PDF para a próxima leitura.')),
      h('div', { class: 'act' }, next.length
        ? h('a', { class: 'primary', ...go(next[0], () => resume.querySelector('.volume')) }, icon('book'), 'Começar o mais recente')
        : h('button', { class: 'primary', onclick: addFiles }, icon('plus'), 'Adicionar PDF'), !short.matches && foldButton()));
  }
  const ways = () => [
    { label: 'Guardar na biblioteca', hint: 'Uma cópia fica neste navegador', icon: 'plus', run: addFiles },
    addLink && { label: 'Vincular arquivo local', hint: 'Lê o original, sem copiar; o navegador pode pedir autorização de novo', icon: 'page', run: addLink },
    { label: 'Sessão privada', hint: 'Abre um PDF sem guardar nada dele', icon: 'neutral', run: addPrivate },
    { label: 'Adicionar pasta', hint: 'Cada subpasta vira uma prateleira', icon: 'folder', line: true, run: addFolder },
  ];
  const PILLARS = [['lock', 'Privacidade primeiro', 'Sem cadastro e sem rastreamento.'], ['device', 'Tudo no seu dispositivo', 'Seus livros não são enviados a servidores.'], openSource && ['code', 'Código aberto', 'Qualquer pessoa pode conferir como funciona.']].filter(Boolean);
  function welcome() {
    const shelf = (book) => h('div', { class: 'first-shelf' }, h('i', { class: 'daylight', 'aria-hidden': 'true' }), book, Object.assign(plant(), { hidden: false }));
    if (DEMO) return h('div', { class: 'welcome' }, shelf(phantom()), h('h2', { id: 'agora' }, 'A estante de demonstração está vazia'), h('p', {}, 'Você removeu os livros de exemplo. Sua biblioteca continua como estava.'),
      h('div', { class: 'start' }, h('button', { class: 'primary', onclick: restock }, 'Repor os livros'), h('button', { onclick: leaveDemo }, 'Sair da demonstração')));
    const box = h('div', { class: `welcome${greeted ? '' : ' enter'}` },
      shelf(h('button', { class: 'first-book', 'aria-label': 'Escolher um PDF no computador', onclick: addFiles }, phantom())),
      h('div', { class: 'words' },
        h('h2', { id: 'agora' }, 'Toda biblioteca começa com um livro.'),
        h('p', {}, 'Um espaço para suas leituras, descobertas e ideias. Comece adicionando seu primeiro livro.'),
        h('div', { class: 'start' }, h('button', { class: 'primary', onclick: addFiles }, icon('plus'), 'Adicionar primeiro livro')),
        h('p', { class: 'hint' }, h('span', {}, 'Ou solte um PDF em qualquer lugar desta janela.'), h('span', {}, 'Solte para colocar na estante.')),
        h('div', { class: 'ways' }, h('button', { onclick: addFolder }, 'Importar pasta'), h('button', { onclick: addPrivate }, 'Abrir sem guardar'), h('button', { onclick: tryDemo }, 'Explorar biblioteca de demonstração'))),
      h('ul', { class: 'pillars' }, PILLARS.map(([ic, name, text]) => h('li', {}, icon(ic), h('b', {}, name), h('span', {}, text)))));
    greeted = true;
    return box;
  }
  // Só na demonstração: atalhos para quem quiser, sem roteiro.
  const ideas = () => { const noted = docs.find((d) => d.title === 'O Alienista'); return [
    { label: 'Entrar na sala imersiva', hint: 'Uma estante em 3D, com cinco ambientes', icon: 'room', run: () => change('view', 'room') },
    { label: 'Passar as capas na galeria', hint: 'Uma capa por vez, como numa vitrine', icon: 'flow', run: () => change('view', 'flow') },
    { label: 'Separar por prateleira', hint: 'Romances, poesia, contos e novelas', icon: 'shelf', run: () => { change('view', 'spines'); change('group', 'shelf'); } },
    noted && { label: 'Abrir um livro com anotações', hint: 'Grifos, uma nota e um marcador; a luz da página fica no alto da leitura', icon: 'pen', line: true, run: () => openBook(noted, bookAt(noted)) },
  ]; };

  const search = h('input', { type: 'search', placeholder: 'Título ou autor', 'aria-label': 'Buscar na biblioteca' });
  search.value = query;
  search.addEventListener('input', () => refilter(() => { query = search.value; }, false));
  search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); refilter(() => { search.value = query = ''; }, false); } });

  // Andamento e prateleira são filtros separados: dá para ver só o que se está lendo numa prateleira.
  const filters = h('div', { class: 'filters', role: 'group', 'aria-label': 'Status de leitura' });
  const shelfButton = menuButton({ class: 'chooser' }, '', () => {
    const item = (label, value, n) => ({ label: `${label} (${n})`, checked: only === value, run: () => refilter(() => { only = value; }) });
    const inside = new Map();
    for (const d of docs) inside.set(d.shelf || '', (inside.get(d.shelf || '') || 0) + 1);
    return [{ label: 'Todas as prateleiras', checked: only === null, run: () => refilter(() => { only = null; }) }, docs.some((d) => d.fav) && item('Favoritos', FAV, docs.filter((d) => d.fav).length), ...shelves().map((s) => item(s, s, inside.get(s) || 0)), inside.get('') && prefs.shelves.length && item(LOOSE, '', inside.get('')),
      { label: 'Nova prateleira', icon: 'plus', line: true, run: async () => { const name = await newShelf(); if (name) refilter(() => { only = name; state = null; }); } },
      ...(only && only !== FAV ? shelfItems(only).slice(2).map((x, k) => ({ ...x, label: `${x.label.replace(' prateleira', '')} “${only}”`, line: !k })) : [])].filter(Boolean);
  });
  // Tudo o que muda a arrumação mora numa janelinha só; ela mostra apenas o que vale para a forma em uso.
  const radios = (label, key, options, cls, from = prefs, set = change) => {
    const items = Object.entries(options).map(([v, o]) => h('label', {}, h('input', { type: 'radio', name: `lib-${key}`, value: v, checked: from[key] === v, onchange: () => set(key, v) }), h(cls === 'guides' ? 'span' : 'b', {}, [o].flat()[0])));
    return h('fieldset', { class: `choice ${cls}` }, h('legend', {}, label), cls === 'guides' ? h('div', { class: 'rail' }, items) : items);
  };
  const orderButton = popButton({ class: 'chooser', 'aria-label': 'Organizar' }, [icon('sort'), h('span', {}, 'Organizar'), icon('down')], () => {
    const { year, ...always } = GROUPS;
    return [
      h('div', { class: 'pair' }, !flowing() && radios('Agrupar por', 'group', docs.some((d) => d.year) || prefs.group === 'year' ? GROUPS : always, 'views'), radios('Ordenar por', 'sort', SORTS, 'views')),
      prefs.view === 'covers' && radios('Tamanho das capas', 'size', SIZES, 'guides'),
      binding() && h('div', { class: 'duo switches' },
        radios('Espessura', 'thick', { pages: 'Proporcional', even: 'Uniforme' }, 'guides', prefs.bound, bind), radios('Altura', 'tall', { cover: 'Variável', even: 'Uniforme' }, 'guides', prefs.bound, bind),
        radios('Espaço entre livros', 'gap', { compact: 'Compacto', comfort: 'Confortável', airy: 'Espaçado' }, 'guides', prefs.bound, bind),
        radios('Prateleira', 'top', { wood: 'Madeira', line: 'Minimalista' }, 'guides', { top: prefs.bound.wood ? 'wood' : 'line' }, (k, v) => bind('wood', v === 'wood')),
        toggle('Autores', 'O nome sai quando não há espaço', prefs.bound.authors, (on) => bind('authors', on)), toggle('Marcadores de leitura', 'Uma fita nos livros começados', prefs.bound.marks, (on) => bind('marks', on)),
        toggle('Animações', 'O livro desliza e gira ao ser puxado', prefs.bound.motion, (on) => bind('motion', on))),
      prefs.view === 'spines' && h('div', { class: 'switches' }, toggle('Títulos embaixo dos livros', 'Sem eles, o nome aparece ao passar o mouse', prefs.titles, (on) => change('titles', on)),
        toggle('Vaso na estante', 'Aparece quando sobra espaço na madeira', prefs.decor, (on) => change('decor', on)))];
  });
  function renderControls() {
    const base = pickBooks(docs, { query, ...where() }), focused = filters.contains(document.activeElement);
    const sums = new Map(STATES.map((s) => [s, 0]));
    for (const d of base) sums.set(stateOf(d), sums.get(stateOf(d)) + 1);
    filters.replaceChildren(...[['Todos', null], ...STATES.map((s) => [s, s])].map(([label, value]) =>
      h('button', { 'aria-pressed': `${state === value}`, onclick: () => refilter(() => { state = value; }) }, label, h('span', {}, `${value ? sums.get(value) : base.length}`))));
    if (focused) filters.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    const label = only === null ? 'Prateleiras' : shelfName(only);
    shelfButton.replaceChildren(icon('shelf'), h('span', {}, label), icon('down'));
    shelfButton.setAttribute('aria-label', `Prateleira: ${only === null ? 'todas' : label}`);
    shelfButton.classList.toggle('chosen', only !== null);
    shelfButton.title = `Prateleira: ${only === null ? 'todas' : label}`;
    orderButton.title = `Ordem: ${SORTS[prefs.sort][0]}${flowing() || prefs.group === 'none' ? '' : `. Agrupado por ${GROUPS[prefs.group].toLowerCase()}`}`;
  }

  /* ---------- formas e preferências ---------- */

  /** Ajuste só das lombadas. */
  const bind = (key, v) => { prefs.bound = { ...prefs.bound, [key]: v }; keep(); syncControls(); if (key !== 'motion') rearrange(main, () => render()); };
  const trail = new Map(); // forma → rolagem em que ela ficou
  let entered = null;
  const whereabouts = () => (flowing() ? chosen : shelvesEl.scrollTop);
  const change = (key, v) => {
    if (prefs[key] === v) return;
    // Ir e voltar sem mexer em nada devolve a rolagem exata; depois de mexer, a outra forma mostra o mesmo livro.
    if (key !== 'view' || whereabouts() !== entered) trail.clear();
    if (key === 'view' && !flowing()) trail.set(prefs.view, shelvesEl.scrollTop);
    const here = key === 'view' && (flowing() ? scene.current && { ids: [scene.current.id], off: 1, whole: true } : anchor() && { ...anchor(), whole: true });
    if (here && (v === 'flow' || v === 'room') && !here.ids.includes(chosen)) chosen = here.ids[0];
    if (key === 'sort') chosen = null;
    prefs[key] = v;
    keep();
    if (key === 'decor') return relay();
    // Trocar a forma não tira a pessoa do lugar; uma ordem nova começa do começo.
    rearrange(main, () => { syncControls(); if (key === 'view') renderResume(); render(key === 'sort' ? 0 : trail.get(key === 'view' ? v : '') ?? (here || undefined)); entered = whereabouts(); });
  };
  const roomButton = popButton({ class: 'chooser', 'aria-label': 'Ambiente', hidden: true }, [icon('lamp'), h('span', {}, 'Ambiente'), icon('down')], () => [roomPanel(() => prefs.room, putRoom)]);
  const modes = h('div', { class: 'modes', role: 'group', 'aria-label': 'Visualização' }, Object.entries(VIEWS).map(([v, [name, ic]]) =>
    h('button', { value: v, 'aria-label': name, 'aria-pressed': `${prefs.view === v}`, data: { tip: name }, onclick: () => change('view', v), ...(v === 'room' ? { onpointerenter: () => !no3d && engine().catch(() => {}) } : {}) }, icon(ic))));
  function syncControls() {
    main.dataset.view = immersed() && room === false ? 'flow' : prefs.view;
    // Os textos acompanham a parede do ambiente; com alto contraste, valem as cores da pessoa.
    if (immersed() && room !== false && docs.length && document.documentElement.dataset.theme !== 'contraste') main.dataset.theme = ROOMS[prefs.room.place].ui; else delete main.dataset.theme;
    roomButton.hidden = !immersed() || room === false;
    main.dataset.size = prefs.size;
    main.dataset.group = prefs.group;
    main.classList.toggle('untitled', !prefs.titles);
    main.classList.toggle('calm', binding() && !prefs.bound.motion);
    for (const b of modes.children) b.setAttribute('aria-pressed', `${b.value === prefs.view}`);
  }
  on(short, 'change', () => { renderResume(); relay(); });
  const setButton = popButton({ 'aria-label': 'Configurações', data: { tip: 'Configurações' } }, icon('gear'), () => [themePicker(), h('div', { class: 'foot' }, !DEMO && h('button', { onclick: (e) => { e.target.closest('.pop').hidePopover(); privacy(setButton, reload); } }, 'Privacy & Storage'), h('button', { onclick: (e) => { e.target.closest('.pop').hidePopover(); about(setButton); } }, `Sobre o ${NAME}`))]);
  const pickButton = h('button', { 'aria-label': 'Selecionar vários livros', 'aria-pressed': 'false', data: { tip: 'Selecionar vários' }, onclick: () => { picking = picking ? null : new Set(); render(); } }, icon('check'));
  const main = h('main', { class: `library${docs.length ? '' : ' bare'}` },
    h('div', { class: 'above' },
      h('header', { class: 'masthead' }, h('h1', {}, brand()), DEMO ? h('p', { class: 'slogan' }, 'Biblioteca de demonstração') : h('p', { class: 'slogan', lang: 'en' }, SLOGAN), lately,
        DEMO ? [docs.length > 0 && menuButton({ class: 'folder' }, ['O que explorar', icon('down')], ideas), h('button', { class: 'soft', onclick: leaveDemo }, 'Sair da demonstração')]
          // Na biblioteca vazia, a própria tela já oferece essas ações.
          : !docs.length ? addLink && menuButton({ class: 'folder' }, ['Outros modos de abrir', icon('down')], ways) : [
            h('button', { class: 'folder', 'aria-label': 'Adicionar pasta', onclick: addFolder }, icon('folder'), h('span', {}, 'Adicionar pasta')),
            h('div', { class: 'add' }, h('button', { class: 'soft', onclick: addFiles }, icon('plus'), 'Adicionar PDF'),
              menuButton({ class: 'soft', 'aria-label': 'Outros modos de abrir' }, icon('down'), ways))],
        githubButton(), setButton),
      docs.length > 0 && h('div', { class: 'toolbar', role: 'group', 'aria-label': 'Minha biblioteca' },
        h('h2', {}, 'Minha biblioteca'), filters,
        h('div', { class: 'find' }, icon('search'), search),
        h('div', { class: 'choosers' }, shelfButton, orderButton, roomButton),
        h('div', { class: 'looks-of' }, modes, pickButton)),
      docs.length > 0 && resume),
    docs.length ? [summary, heads, shelvesEl, flat.el, room && room.el, blank] : resume);
  let resting = 0;
  on(shelvesEl, 'scroll', () => { tip.hidden = true; resting ||= requestAnimationFrame(() => { resting = 0; if (shelvesEl.hidden) return; paint(); spots.set(spotKey(), shelvesEl.scrollTop); }); }, { passive: true });
  const skin3d = new MutationObserver(() => syncControls()); skin3d.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  const watch = new ResizeObserver(() => { if (!field.clientWidth) return; if (Math.abs(field.clientWidth - seenWidth) > 0.5) { seenWidth = field.clientWidth; trail.clear(); relay(); } else paint(); });
  let seenWidth = 0;
  main.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') showTip(e); });
  main.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) showTip(e); });
  main.addEventListener('focusout', () => { tip.hidden = true; });
  main.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && picking) { picking = null; return render(); }
    if (e.key === 'Escape' && pulled && !e.defaultPrevented) { const { d } = pulled; putBack(); return refocus(d); }
    // Setas andam pelos livros, como quem passa o dedo nas lombadas; para cima e para baixo, pela mesma vertical.
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key], id = e.target.dataset?.id;
    if (!id || !(step || e.key === 'Home' || e.key === 'End')) return;
    e.preventDefault();
    const lines = plan.rows.filter((r) => r.books.length);
    const next = step ? neighbour(plan, id, step) : e.key === 'Home' ? lines[0].books[0].d : lines.at(-1).books.at(-1).d;
    if (next) { focusBook(next); if (pulled) pull(next); } // com um livro na mão, as setas trocam de livro
  });

  app.replaceChildren(main, bin, tray, tip);
  if (back) main.classList.add('returning');
  syncControls();
  renderResume();
  if (docs.length) {
    render(spots.get(spotKey()) || 0);
    seenWidth = field.clientWidth;
    watch.observe(shelvesEl);
    let early = true; // na primeira visita a letra pode chegar depois dos livros
    inked.then(() => { if (!early && main.isConnected && binding()) render(); });
    queueMicrotask(() => { early = false; });
  }

  return {
    /** Alguns dados de um livro chegaram depois. */
    changed(id, more) {
      const d = docs.find((x) => x.id === id);
      if (!d) return;
      Object.assign(d, more);
      renderResume();
      if (flowing() || plan.index.has(id)) render();
    },
    /** Livros relidos do banco. Devolve false quando a tela precisa ser outra (vazia ou deixando de ser). */
    sync(data) {
      if (!data.docs.length !== !docs.length) return false;
      const known = new Map(docs.map((d) => [d.id, d]));
      docs.splice(0, docs.length, ...data.docs.map((d) => (known.has(d.id) ? Object.assign(known.get(d.id), d) : d)));
      missing = data.missing;
      renderResume();
      render();
      return true;
    },
    /** Livros cujo PDF não foi encontrado: a conferência terminou depois de a tela aparecer. */
    lost(set) { missing = set; renderResume(); render(); },
    close() { clearTimeout(saving); storeDyes(); life.abort(); watch.disconnect(); skin3d.disconnect(); cancelAnimationFrame(resting); if (!flowing()) spots.set(spotKey(), shelvesEl.scrollTop); scene.close(); },
  };
}
