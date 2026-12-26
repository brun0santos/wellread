import * as db from './db.js';
import { NAME } from './brand.js';
import { safeLink } from './safe.js';
import { h, icon, toast, ask, openMenu, menuButton, fade } from './ui.js';
import { settings, set, onSettings, settingsPanel, nudgeSize, paintRange, isDark, LAYOUTS } from './settings.js';
import { BULLET } from './extract.js';
import { Pages } from './pages.js';
import { shortFolio, named, inText, together, span, lastFolio, sheetOf } from './folios.js';
import { Book, ribbon, tag, pull } from './book.js';
import { Marks, markList } from './marks.js';
import { Geometry, wholeWords } from './geometry.js';
import { TOOLS, touches, drawStroke, INKS, MARKS } from './ink.js';
import { toolArt } from './tools.js';
import { openPdf, draw, foliosOf } from './pdf.js';
import { nightPage } from './night.js';
import * as catalog from './catalog.js';
import { Chrome } from './chrome.js';
import { Lamp, RestReminder, lampPanel } from './lamp.js';
import { shade } from './light.js';
import { Speaker, speechSupported, voicesFor } from './speech.js';

// O build encurta #000000 para #000; as contas de cor esperam seis dígitos.
const cssColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
const COLORS = { y: 'Amarelo', g: 'Verde', p: 'Rosa', b: 'Azul' };
const TAGS = { h1: 'h2', h2: 'h3', h3: 'h4', quote: 'blockquote', code: 'pre' }; // o resto é parágrafo
const HEAD = /^h/;
// “1.2”, “Capítulo 3:” no começo de um título: aparece mais discreto que o nome.
const NUMBERED = /^(?:(?:cap[íi]tulo|chapter|parte|part|apêndice|appendix)\s+[\dIVXLCA-Z]{1,5}\s*[.:–—-]?|\d{1,2}(?:\.\d{1,2})*[.)]?)\s+(?=\p{L})/iu;
const WIDE = 1100; // a partir daqui o painel divide a tela em vez de cobrir
const BESIDE = 1024; // a partir daqui a página já se ajusta ao espaço ao lado do painel

// Compara sem acentos nem maiúsculas, mantendo um caractere para cada um.
const fold = (s) => Array.from({ length: s.length }, (_, i) => s[i].normalize('NFD')[0].toLowerCase()[0]).join('');

export function openReader(app, { doc, cover, blocks, file, notes: stored, marks: kept = [], at = 0, password, onOpen }) {
  document.title = `${doc.private ? 'Sessão privada' : doc.title} | ${NAME}`; // o título vai para o histórico do navegador
  const notes = stored.filter((n) => n.parts?.length && n.parts.every((p) => blocks[p.b]));
  const inks = stored.filter((n) => n.kind === 'ink');
  const life = new AbortController();
  const on = (target, type, fn, opts) => target.addEventListener(type, fn, { signal: life.signal, ...opts });
  const float = document.getElementById('float');
  const zoom = document.getElementById('zoom');
  const source = openPdf(file, password, { remember: !doc.private });
  source.then(onOpen).catch(() => {});
  source.catch((e) => { console.error(e); toast('Não foi possível abrir as páginas do PDF. O modo texto continua funcionando.'); });
  const geo = new Geometry(blocks);
  // Veio de um marcador da biblioteca: entra direto naquela página.
  if (at) {
    doc.page = Math.min(doc.pages, at);
    if (blocks.length) { const first = geo.first(doc.page); doc.pos = first.i; doc.off = first.off; }
  }
  const isBook = () => settings.view === 'livro';
  const paged = () => settings.view === 'pages' && blocks.length > 0;

  /* ---------- texto ---------- */

  const els = [];
  function fill(i) {
    els[i].replaceChildren(...inline(blocks[i], notes.flatMap((n) => n.parts.filter((p) => p.b === i).map((p) => ({ ...p, n })))));
  }
  // O que o bloco diz (ênfase, links, chamadas de nota) vem do PDF; a aparência fica no CSS.
  function inline(b, marks = [], from = 0) {
    const { i } = b, cuts = new Set([from, b.text.length]), links = b.links || [], refs = from ? [] : b.refs || [];
    const lead = (HEAD.test(b.kind) ? NUMBERED : b.kind === 'li' ? BULLET : null)?.exec(b.text)?.[0].length || 0;
    if (lead) cuts.add(lead);
    for (const [s, e] of links) cuts.add(s).add(e);
    for (const [s, e] of b.spans) cuts.add(s).add(e);
    for (const [s, e] of refs) cuts.add(s).add(e);
    for (const m of marks) cuts.add(m.s).add(m.e);
    const at = [...cuts].filter((x) => x >= from).sort((x, y) => x - y);
    const out = [];
    for (let k = 0; k < at.length - 1; k++) {
      const [s, e] = [at[k], at[k + 1]];
      let node = document.createTextNode(b.text.slice(s, e));
      const style = b.spans.find(([x, y]) => x <= s && y >= e)?.[2] || 0;
      if (style & 4) node = h('code', {}, node);
      if (style & 1) node = h('strong', {}, node);
      if (style & 2) node = h('em', {}, node);
      if (style & 24) node = h(style & 8 ? 'sup' : 'sub', {}, node);
      if (e <= lead) node = h('span', { class: b.kind === 'li' ? 'mk' : 'no' }, node);
      const to = links.find(([x, y]) => x <= s && y >= e)?.[2], ref = refs.find(([x, y]) => x <= s && y >= e);
      if (ref) node = h('a', { class: 'ref', href: location.hash, role: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-label': `Nota ${b.text.slice(ref[0], ref[1])}`, data: { note: ref[2] } }, node);
      else if (typeof to === 'number') node = h('a', { href: location.hash, data: { page: to } }, node);
      else if (safeLink(to)) { const { href } = safeLink(to); node = h('a', { class: 'out', href, target: '_blank', rel: 'noopener noreferrer', title: href }, node); }
      const m = marks.findLast((x) => x.s <= s && x.e >= e);
      if (m) {
        const last = m.e === e && m.n.parts.at(-1).b === i;
        node = h('mark', { style: m.n.alpha ? `--a:${m.n.alpha * 100}%` : undefined, data: { id: m.n.id, c: m.n.color }, class: m.n.note && last ? 'has-note' : '' }, node);
        if (m.s === s && m.n.parts[0].b === i) {
          node.tabIndex = 0;
          node.setAttribute('role', 'button');
          node.setAttribute('aria-label', `${m.n.note ? 'Trecho com nota' : 'Trecho marcado'}: ${m.n.text}`);
        }
      }
      out.push(node);
    }
    return out;
  }

  /* ---------- nota de rodapé ---------- */

  const noteBox = h('div', { id: 'footnote', popover: 'auto', role: 'dialog', tabindex: '-1' });
  let noteFrom = null, wasOpen = false;
  // Tocar fora fecha antes do clique: guarda se era a mesma chamada, para o toque só fechar.
  on(document, 'pointerdown', (e) => { wasOpen = !!noteFrom && e.target.closest?.('.ref') === noteFrom; });
  /** Um link do PDF para fora só abre depois de a pessoa ver o endereço de verdade. */
  async function leaveBy(e) {
    const url = safeLink(e.target.closest('a.out')?.getAttribute('href'));
    if (!url) return;
    e.preventDefault();
    noteBox.hidePopover();
    const yes = await ask({ title: url.protocol === 'mailto:' ? 'Escrever para este endereço?' : `Abrir ${url.host}?`, text: `Este link do PDF leva para fora do ${NAME}: ${url.href.slice(0, 300)}${url.href.length > 300 ? '…' : ''}`, ok: 'Abrir link' });
    if (yes) window.open(url.href, '_blank', 'noopener,noreferrer');
  }
  on(noteBox, 'click', (e) => {
    const link = e.target.closest('a[data-page]');
    if (link) { e.preventDefault(); noteBox.hidePopover(); goToPage(+link.dataset.page); }
    leaveBy(e);
  });
  const middle = (e) => { if (e.button === 1) leaveBy(e); }; // o botão do meio também abriria o link, sem perguntar
  on(noteBox, 'auxclick', middle);
  noteBox.addEventListener('toggle', (e) => { if (e.newState === 'closed') { noteFrom?.setAttribute('aria-expanded', 'false'); noteFrom = null; } });
  function openNote(ref) {
    const b = blocks[ref.dataset.note], no = ref.textContent.trim(), skip = b.text.match(/^(?:\d+|[*†‡§]+)[.)]?\s*/)?.[0].length || 0;
    if (noteBox.matches(':popover-open')) noteBox.hidePopover();
    noteBox.setAttribute('aria-label', `Nota ${no}`);
    noteBox.replaceChildren(
      h('div', { class: 'headed' }, h('strong', {}, `Nota ${no}`), h('button', { class: 'icon', 'aria-label': 'Fechar nota', onclick: () => { noteBox.hidePopover(); ref.focus({ preventScroll: true }); } }, icon('close'))),
      h('p', { lang: doc.lang }, inline(b, [], skip)),
      h('button', { class: 'reset', onclick: () => { noteBox.hidePopover(); goTo(b.i); } }, 'Ver no rodapé'));
    noteBox.showPopover({ source: ref });
    const r = [...ref.getClientRects()].at(-1), { offsetWidth: w, offsetHeight: ht } = noteBox;
    const above = r.top - ht - 10;
    noteBox.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2))}px`;
    noteBox.style.top = `${r.bottom + 10 + ht < innerHeight - 12 ? r.bottom + 10 : Math.max(12, above)}px`;
    noteFrom = ref;
    ref.setAttribute('aria-expanded', 'true');
    noteBox.focus({ preventScroll: true });
  }

  // Figura, gráfico e desenho têm sempre as cores do PDF, em qualquer papel. Tabela e
  // equação são texto recortado: seguem o papel, para não brilhar no escuro.
  const isFlat = (b) => !!(b.table || b.math || b.whole);
  async function paintFigure(target) {
    const b = blocks[target.dataset.i], shown = target.querySelector('canvas');
    const turn = target.dataset.ready = `${(+target.dataset.ready || 0) + 1}`;
    try {
      const { pdf } = await source, night = isDark() && isFlat(b), canvas = night ? h('canvas') : shown;
      await draw(pdf, b.page, canvas, target.clientWidth || 600, b.box);
      if (!night) return;
      const css = getComputedStyle(sheet), color = (name) => css.getPropertyValue(name).trim().replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
      await nightPage(canvas, { paper: color('--paper'), ink: color('--ink') }, []);
      if (target.dataset.ready !== turn) return;
      shown.width = canvas.width; shown.height = canvas.height;
      shown.getContext('2d').drawImage(canvas, 0, 0);
    } catch (e) { if (!life.signal.aborted) console.error(e); }
  }
  const figures = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const canvas = target.querySelector('canvas');
      if (!isIntersecting) { canvas.width = 0; delete target.dataset.ready; continue; }
      if (!target.dataset.ready) paintFigure(target);
    }
  }, { rootMargin: '1000px', scrollMargin: '2500px' });

  /* Ampliar: redesenha a partir do PDF em cada tamanho, então nada fica borrado. */
  function enlarge(b) {
    const canvas = h('canvas', { role: 'img', 'aria-label': describe(b) }), cap = captionOf(b);
    const pan = h('div', { class: 'pan', tabindex: '0', role: 'group', 'aria-label': 'Figura. Use as setas para percorrer' }, canvas);
    const label = h('output', {});
    let scale = 1, fit = 1, turn = 0;
    const show = async (next) => {
      const cx = (pan.scrollLeft + pan.clientWidth / 2) / (pan.scrollWidth || 1), cy = (pan.scrollTop + pan.clientHeight / 2) / (pan.scrollHeight || 1);
      scale = Math.max(1, Math.min(8, next));
      const width = b.box.w * fit * scale, mine = ++turn;
      canvas.style.width = `${width}px`; canvas.style.height = `${b.box.h * fit * scale}px`;
      label.value = `${Math.round(scale * 100)}%`;
      less.setAttribute('aria-disabled', scale <= 1); more.setAttribute('aria-disabled', scale >= 8);
      pan.scrollTo(cx * pan.scrollWidth - pan.clientWidth / 2, cy * pan.scrollHeight - pan.clientHeight / 2);
      try {
        const { pdf } = await source, fresh = h('canvas');
        await draw(pdf, b.page, fresh, width, b.box);
        if (mine !== turn || !zoom.open) return;
        canvas.width = fresh.width; canvas.height = fresh.height;
        canvas.getContext('2d').drawImage(fresh, 0, 0);
      } catch (e) { if (!life.signal.aborted) console.error(e); }
    };
    const tool = (name, sign, run) => h('button', { class: 'icon', 'aria-label': name, 'data-tip': name, onclick: run }, icon(sign));
    const less = tool('Reduzir', 'minus', () => show(scale / 1.4)), more = tool('Ampliar', 'plus', () => show(scale * 1.4));
    zoom.replaceChildren(
      h('div', { class: 'bar' }, less, label, more, h('button', { onclick: () => show(1) }, 'Ajustar à tela'), h('button', { class: 'primary', onclick: () => zoom.close() }, 'Fechar')),
      pan, cap ? h('p', { class: 'legend', lang: doc.lang }, inline(cap)) : '');
    zoom.onkeydown = (e) => {
      const next = { '+': scale * 1.4, '=': scale * 1.4, '-': scale / 1.4, 0: 1 }[e.key];
      if (next && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); show(next); }
    };
    zoom.showModal();
    fit = Math.min((pan.clientWidth - 2) / b.box.w, (pan.clientHeight - 2) / b.box.h);
    pan.focus();
    show(1);
  }

  const captionOf = (b) => [blocks[b.i + 1], blocks[b.i - 1]].find((x) => x?.kind === 'cap');
  const nameOf = (b) => (b.scanned ? `${named(doc, b.page)}, digitalizada` : b.whole ? `${named(doc, b.page)}, como no original` : b.table ? 'Tabela' : b.math ? 'Equação' : b.drawing ? 'Desenho' : 'Figura');
  // Leitor de tela: a legenda diz o que é; tabela e equação levam também o que está escrito nelas.
  const describe = (b) => [captionOf(b)?.text || nameOf(b), (b.table || b.math) && b.text].filter(Boolean).join('. ');
  function figure(b, i) {
    const ratio = `aspect-ratio:${b.box.w}/${b.box.h};--ratio:${b.box.w / b.box.h};`;
    // Selo ao lado de uma dica: pequeno, junto do texto, sem ampliar.
    if (b.stamp) {
      const box = h('span', { class: 'fig', style: ratio, data: { i } }, h('canvas'));
      figures.observe(box);
      return h('div', { class: 'figure stamp', 'aria-hidden': 'true', data: { i } }, box);
    }
    const box = h('button', {
      class: `fig${isFlat(b) ? ' flat' : ''}`, 'aria-label': `${describe(b)}. Ampliar`, data: { i },
      style: `${ratio}max-width:${b.scanned || b.whole ? '100%' : b.math ? `${(b.box.w / 10.5).toFixed(2)}em` : `${Math.round(b.box.w * 1.7)}px`}`,
      onclick: () => enlarge(b),
    }, h('canvas'));
    figures.observe(box);
    return h('div', { class: `figure${b.math ? ' math' : b.scanned || b.whole ? ' whole' : ''}`, data: { i } }, box, b.math ? '' : h('p', {}, `${nameOf(b)}: clique para ampliar`));
  }

  const titleOf = (b) => catalog.titleOf(blocks, b);
  // Nunca some em silêncio: o que não coube no texto continua a um clique.
  const original = (page) => { flow.pin = geo.first(page); set('view', 'livro'); };
  const lostPages = blocks.filter((b) => b.lost).length, mostlyLost = lostPages > 2 && lostPages > doc.pages / 3;

  const sections = [], parts = [];
  let wordsIn = 0;
  // Começa uma parte nova em cada capítulo; sem capítulos, a cada tanto de texto.
  function opens(b) {
    if (!parts.length) return true;
    const last = blocks[b.i - 1], head = b.kind === 'num' || (b.kind === 'h1' && last.kind !== 'num');
    return (head && wordsIn > 400) || (HEAD.test(b.kind) && last.kind !== 'num' && wordsIn > 4000) || (last.page !== b.page && wordsIn > 8000) || (last.page !== b.page && +parts.at(-1).childElementCount >= 40);
  }
  const article = h('article', { class: 'text', lang: doc.lang });
  blocks.forEach((b, i) => {
    let section = sections.at(-1);
    const fresh = opens(b);
    if (fresh) { parts.push(h('div', { class: 'part' })); article.append(parts.at(-1)); wordsIn = 0; }
    wordsIn += b.text.length / 6;
    if (fresh || +section.dataset.page !== b.page) {
      section = h('section', { data: { page: b.page } }, h('p', { class: 'folio' }, named(doc, b.page)));
      if (sections.at(-1)?.dataset.page === `${b.page}`) section.firstChild.remove(); // a página continua: o número já apareceu
      sections.push(section);
      parts.at(-1).append(section);
    }
    if (b.kind === 'fig') els.push(figure(b, i));
    else { els.push(h(TAGS[b.kind] || 'p', { class: `b ${b.kind}`, data: { i, level: b.level } })); fill(i); }
    if (b.kind === 'code' && b.text.split('\n').length < 8) els[i].classList.add('short');
    section.append(els[i]);
    if (b.lost && !mostlyLost) section.append(h('p', { class: 'lost' }, 'Parte desta página não pôde virar texto. ', h('button', { onclick: () => original(b.page) }, `Ver a ${inText(doc, b.page)} original`)));
  });
  const scanned = blocks.filter((b) => b.scanned).length;
  if (scanned) {
    sections[0].prepend(h('p', { class: 'notice' }, scanned === doc.pages
      ? 'Este PDF é uma digitalização: as páginas são fotos, sem texto. Use o modo livro para ler e desenhar sobre elas. Buscar e ouvir não funcionam nele.'
      : `Este PDF tem páginas digitalizadas (${scanned}), que aparecem como imagem. Buscar e ouvir funcionam só nas outras.`));
  } else if (mostlyLost) {
    sections[0].prepend(h('p', { class: 'notice' }, 'Várias páginas deste PDF têm imagens ou desenhos que não aparecem no texto. Use “Página original” para vê-las como foram impressas.'));
  } else if (!blocks.length) {
    article.append(h('p', { class: 'notice' }, 'Nenhum texto foi encontrado neste PDF. Use o modo livro para ver as páginas.'));
  }

  function rangeOf(i, start, end) {
    const walker = document.createTreeWalker(els[i], NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let pos = 0, node, begun = false;
    while ((node = walker.nextNode())) {
      const next = pos + node.length;
      if (!begun && start < next) { range.setStart(node, start - pos); begun = true; }
      if (begun && end <= next) { range.setEnd(node, end - pos); return range; }
      pos = next;
    }
    return null;
  }
  const paintText = (name, ranges) => {
    if (!CSS.highlights) return;
    ranges.length ? CSS.highlights.set(name, new Highlight(...ranges)) : CSS.highlights.delete(name);
  };

  /* ---------- livro ---------- */

  let preview = null, spoken = null, hits = [];
  const rectsOn = (no, parts) => parts.flatMap((p) => geo.rects(p.b, p.s, p.e).filter((r) => r[0] === no));
  const book = new Book({
    source, total: doc.pages, fit: settings.fit, trim: doc.trim,
    hooks: {
      label: (list) => together(doc, list), named: (no) => named(doc, no), inText: (no) => inText(doc, no),
      colors() {
        const { base, lit, tone, now } = lamp;
        return { paper: lit.paper, ink: lit.ink, dark: isDark(), base, glow: now.light < 100 || now.warmth ? shade('#ffffff', tone) : null, figures: settings.lightFigures };
      },
      marks(no) {
        const list = notes.map((n) => ({ color: n.color, alpha: n.alpha, rects: rectsOn(no, n.parts) }));
        if (preview) list.push({ color: preview.color, alpha: preview.alpha, rects: rectsOn(no, preview.parts) });
        if (hits.length) list.push({ color: 'busca', rects: hits.filter(([i]) => Math.abs(blocks[i].page - no) < 2).flatMap(([i, s, e]) => geo.rects(i, s, e).filter((r) => r[0] === no)) });
        if (spoken) list.push({ color: 'fala', rects: rectsOn(no, [{ b: spoken.block, s: spoken.start, e: spoken.end }]) });
        return list.filter((m) => m.rects.length);
      },
      layout: () => settings.layout,
      figures: (no, w, ht) => blocks.filter((b) => b.kind === 'fig' && b.page === no && !b.table && !b.scanned && !b.whole).map(({ box }) => [box.x / w, box.y / ht, box.w / w, box.h / ht]),
      inks: (no) => inks.filter((k) => k.page === no),
      bookmarked: (no) => marks.has(no),
      mark: (no) => toggleMark(no),
      onPage: () => { if (isBook()) { hideFloat(); keepPlace(); track(); } },
      onZoom: (z) => { zoomText.textContent = `${Math.round(z * 100)}%`; hideFloat(); },
    },
  });
  const visiblePages = () => book.pair().filter(Boolean);
  // Só troca o ponto exato do texto quando a página realmente mudou.
  function keepPlace() {
    const pages = visiblePages();
    if (!blocks.length || pages.includes(geo.pageOf(pin().i, pin().off))) return;
    Object.assign(flow.pin, geo.first(pages[0]));
  }

  /* ---------- texto em páginas ---------- */

  const sheetRibbon = ribbon('right', (no) => toggleMark(no));
  sheetRibbon.addEventListener('click', (e) => { if (e.detail) toggleMark(+sheetRibbon.dataset.page); });
  const sheet = h('div', { class: 'sheet' }, article, sheetRibbon);
  const flow = new Pages({ book: sheet, article, parts, blocks, els, rangeOf, onChange: () => track() });
  const pin = () => flow.pin;
  if (blocks.length) flow.pin = { i: Math.min(doc.pos || 0, blocks.length - 1), off: doc.off || 0 };
  let current = flow.pin.i;

  function turn(dir) {
    hideFloat();
    getSelection().removeAllRanges();
    if (isBook()) book.turn(dir); else if (paged()) flow.turn(dir);
    // No texto corrido, uma tela por vez, deixando duas linhas para o olho se achar.
    else scrollBy({ top: dir * (innerHeight - Math.max(96, settings.size * settings.leading * 2)), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  /* ---------- posição ---------- */

  const words = catalog.wordsBefore(blocks);
  let saveTimer;
  const save = () => { clearTimeout(saveTimer); return db.put('docs', doc); };

  // Procura primeiro a página, depois o bloco, para não medir o documento todo.
  function locate() {
    const line = innerHeight * 0.33;
    let lo = 0, hi = sections.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (sections[mid].getBoundingClientRect().top <= line) lo = mid; else hi = mid - 1;
    }
    let found = null;
    for (const el of sections[lo]?.querySelectorAll('[data-i]:not(.fig)') || []) {
      if (found && el.getBoundingClientRect().top > line) break;
      found = el;
    }
    return found ? +found.dataset.i : 0;
  }

  const pageNow = () => (isBook() ? visiblePages()[0] : blocks.length ? geo.pageOf(pin().i, pin().off) : doc.page || 1);
  const left = () => catalog.minutesLeft(words, pin().i);
  const timeLeft = () => catalog.timeText(left());

  // Capítulos: o índice do próprio PDF ou, sem ele, os títulos achados no texto.
  let chapters = catalog.headings(blocks);
  source.then(async ({ pdf }) => {
    const found = await catalog.outline(pdf);
    if (!found.length || life.signal.aborted) return;
    chapters = found;
    showTicks();
    track();
  }).catch(() => {}).then(() => { if (!life.signal.aborted) marks.complete(markInfo); });
  // Livros guardados antes de o número impresso ser lido: ele chega logo depois de abrir, e tudo o que mostra página é refeito.
  if (doc.folios === undefined) source.then(({ pdf }) => foliosOf(pdf)).then((found) => {
    if (life.signal.aborted) return;
    doc.folios = found;
    save();
    if (!found) return;
    for (const s of sections) { const el = s.querySelector('.folio'); if (el) el.textContent = named(doc, +s.dataset.page); }
    marks.complete(markInfo);
    if (panel) renderPanel();
    track();
    if (isBook()) book.refresh();
  }).catch((e) => console.warn(e));
  function chapterAt(page) {
    const at = !isBook() && chapters[0]?.i !== undefined ? chapters.findLast((c) => c.i <= current) : catalog.chapterOf(chapters, page);
    if (!at) return null;
    const next = chapters.find((c) => c.page > at.page), end = next ? Math.max(at.page, next.page - 1) : doc.pages;
    return { title: at.title, range: span(doc, at.page, end) };
  }
  let scrubbing = false;
  function showProgress(page, pct) {
    const at = chapterAt(page);
    chapterLine.hidden = !at;
    if (at) chapterLine.replaceChildren(h('span', {}, at.title), `, ${at.range}`);
    railInfo.textContent = `${pct}% de ${lastFolio(doc)} ${lastFolio(doc) === 1 ? 'página' : 'páginas'}`;
    if (!scrubbing) moveRail(page);
  }
  function moveRail(page) {
    rail.value = page;
    railBox.style.setProperty('--p', doc.pages > 1 ? (page - 1) / (doc.pages - 1) : 1);
    rail.setAttribute('aria-valuetext', `${named(doc, page)} de ${lastFolio(doc)}${chapterAt(page) && isBook() ? `, ${chapterAt(page).title}` : ''}`);
  }
  function showTicks() {
    const starts = [...new Set(chapters.map((c) => c.page))].filter((p) => p > 1);
    ticks.replaceChildren(...(starts.length > 60 ? [] : starts.map((p) => h('i', { style: `--at:${(p - 1) / (doc.pages - 1)}` }))));
  }

  // Uma tela pode juntar o fim de uma página do PDF e o começo da outra.
  function whereNow() {
    const { from, to, piece } = flow.view(), a = geo.pageOf(from.i, from.off), b = Math.max(a, blocks[to].page);
    if (b > a) return [h('span', {}, span(doc, a, b).replace(/^./, (c) => c.toUpperCase()).replace(/ a (?=\d+$)/, '–')), h('small', {}, `de ${lastFolio(doc)}`)];
    const section = sections.find((x) => +x.dataset.page === a && x.parentNode === parts[flow.open]), p = section ? piece(section) : { of: 0 };
    return [h('span', {}, named(doc, a)), h('small', {}, p.of > 1 && p.at >= 0 ? `parte ${p.at + 1} de ${p.of}` : `de ${lastFolio(doc)}`)];
  }

  function track() {
    let end;
    if (isBook()) {
      end = !book.can(1);
      pageButton.replaceChildren(book.label);
      prevButton.disabled = !book.can(-1); nextButton.disabled = end;
    } else {
      if (!blocks.length) return;
      const flat = paged();
      end = flat ? flow.last : innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      const next = flat ? flow.current() : locate();
      els[current].classList.remove('current');
      els[(current = next)].classList.add('current');
      if (flat) { prevButton.disabled = flow.first; nextButton.disabled = flow.last; }
      else { flow.pin = { i: current, off: 0 }; prevButton.disabled = scrollY < 4; nextButton.disabled = end; }
      pageButton.replaceChildren(...(flat ? whereNow() : [h('span', {}, named(doc, blocks[current].page)), h('small', {}, `de ${lastFolio(doc)}`)]));
    }
    const page = pageNow(), last = isBook() ? visiblePages().at(-1) : page;
    pageButton.setAttribute('aria-label', `${isBook() && !/^folha/.test(book.label) ? 'Página ' : ''}${[...pageButton.childNodes].map((n) => n.textContent).join(', ')}. Ir para outra página`);
    showMarks(page);
    const pct = end ? 100 : Math.min(99, Math.round(isBook() ? (last / doc.pages) * 100 : (current / Math.max(1, blocks.length - 1)) * 100));
    showProgress(page, pct);
    // Capítulo e tempo vão junto: a biblioteca mostra onde a leitura parou sem abrir o arquivo.
    const next = { pos: pin().i, off: pin().off, page, pct, chapter: chapterAt(page)?.title || '', left: left() };
    if (Object.entries(next).some(([k, v]) => doc[k] !== v)) {
      Object.assign(doc, next);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 600);
    }
  }
  let queued = false;
  const queueTrack = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; if (!life.signal.aborted) track(); }); } };

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function goTo(i, { smooth = false, range } = {}) {
    if (!blocks.length) return;
    if (isBook()) { flow.pin = { i, off: range?.[0] || 0 }; return book.goTo(geo.pageOf(i, range?.[0] || 0)); }
    if (paged()) return flow.goTo(i, range?.[0], smooth);
    // Páginas fora da tela têm altura estimada; a segunda passada corrige.
    const jump = () => {
      const top = (range ? rangeOf(i, range[0], range[1] ?? range[0] + 1) || els[i] : els[i]).getBoundingClientRect().top;
      scrollTo({ top: scrollY + top - innerHeight * 0.25, behavior: smooth && !calm.matches ? 'smooth' : 'instant' });
    };
    jump();
    if (!smooth) requestAnimationFrame(() => { jump(); requestAnimationFrame(jump); });
  }
  function goToPage(no) {
    if (isBook()) return book.goTo(no);
    const at = geo.first(no);
    goTo(at.i, { range: [at.off] });
  }
  function hold(at) { if (paged()) flow.reflow(); else if (!isBook() && blocks.length && scrollY > 0) goTo(at); }

  /* ---------- anotações ---------- */

  /* ---------- marcadores de página ---------- */

  let arriving = 0; // página marcada que a pessoa acabou de escolher na lista
  const markInfo = (page) => {
    const label = shortFolio(doc, page);
    return { label: label === `${page}` ? '' : label, chapter: catalog.chapterOf(chapters, page)?.title || '' };
  };
  const marksHere = () => (isBook() ? visiblePages() : [pageNow()]);
  const marks = new Marks(doc.id, kept, () => {
    for (const s of sections) s.classList.toggle('tied', marks.has(+s.dataset.page));
    markView?.draw();
    showAmounts();
    track();
    if (isBook()) book.paint();
  });
  function toggleMark(no) {
    const had = marks.of(no);
    if (!had) marks.add(no, markInfo(no)); else if (had.name) marks.removeWithUndo(had); else marks.remove(had);
    if (isBook()) book.tie(no); else if (paged()) pull(sheetRibbon, marks.has(no));
  }
  function markItems(pages) {
    const one = pages.length < 2, side = (k) => (one ? '' : k ? ' (direita)' : ' (esquerda)');
    return [
      ...pages.map((no, k) => ({ label: `${marks.has(no) ? 'Tirar da' : 'Marcar a'} ${inText(doc, no)}${side(k)}`, icon: 'mark', on: marks.has(no), run: () => toggleMark(no) })),
      { label: marks.list.length ? `Ver todos os marcadores (${marks.list.length})` : 'Ver os marcadores', icon: 'list', line: true, run: allMarks }];
  }
  // Com uma página à vista o botão marca na hora; com duas, pergunta qual.
  function pressMark() {
    const pages = marksHere();
    if (pages.length < 2) return toggleMark(pages[0]);
    if (markOpen) { markOpen = false; return; }
    openMenu(markItems(pages), markButton);
  }
  let markOpen = false;
  function showMarks(page) {
    const pages = marksHere(), some = pages.some((no) => marks.has(no)), many = pages.length > 1;
    markButton.setAttribute('aria-pressed', `${some}`);
    markButton.setAttribute('aria-label', many ? `Marcar a ${inText(doc, pages[0])} ou a ${inText(doc, pages[1])}` : some ? 'Tirar o marcador desta página' : 'Marcar esta página');
    markButton.dataset.tip = many ? 'Marcar uma das páginas' : some ? 'Tirar o marcador' : 'Marcar esta página';
    if (many) markButton.setAttribute('aria-haspopup', 'menu'); else { markButton.removeAttribute('aria-haspopup'); markButton.removeAttribute('aria-expanded'); }
    markMore.hidden = many;
    tag(sheetRibbon, !isBook() && paged() ? page : 0, marks.has(page), inText(doc, page));
    markView?.here();
    if (arriving && pages.includes(arriving) && !book.flip) { const no = arriving; arriving = 0; if (marks.has(no) && isBook()) requestAnimationFrame(() => book.nod(no)); }
  }

  const refresh = (n) => { n.parts.forEach((p) => fill(p.b)); book.paint(); updateCount(); if (panel === 'notas') renderPanel(); };
  const sorted = () => [...notes].sort((a, b) => a.parts[0].b - b.parts[0].b || a.parts[0].s - b.parts[0].s);
  const history = [], future = [];
  const steps = () => { undoButton.disabled = !history.length; redoButton.disabled = !future.length; };
  const remember = (step) => { history.push(step); future.length = 0; steps(); };
  function addNote(parts, color, alpha = 1) {
    const n = {
      id: crypto.randomUUID(), doc: doc.id, color, ...(alpha < 1 && { alpha }), note: '', parts, created: Date.now(),
      text: parts.map((p) => blocks[p.b].text.slice(p.s, p.e)).join('\n'), page: geo.pageOf(parts[0].b, parts[0].s),
    };
    insert(notes, n);
    remember(() => drop(notes, n));
    return n;
  }
  function insert(list, item) {
    list.push(item);
    db.put('notes', item);
    if (list === notes) refresh(item); else { book.paint(); if (panel === 'notas') renderPanel(); }
  }
  function drop(list, item) {
    const at = list.indexOf(item);
    if (at < 0) return;
    list.splice(at, 1);
    db.del('notes', item.id);
    hideFloat();
    if (list === notes) refresh(item); else { book.paint(); if (panel === 'notas') renderPanel(); }
  }
  function removeNote(n) {
    drop(notes, n);
    const back = () => { if (!life.signal.aborted && !notes.includes(n)) insert(notes, n); };
    remember(back);
    toast('Anotação excluída', 'Desfazer', back);
  }
  // Refazer é o contrário do que o desfazer mudou: compara as listas antes e depois.
  function step(from, to) {
    const run = from.pop();
    if (!run) return;
    const before = [notes, inks].map((l) => [...l]);
    run();
    const now = [notes, inks].map((l) => [...l]);
    to.push(() => [notes, inks].forEach((list, k) => {
      now[k].filter((x) => !before[k].includes(x)).forEach((x) => drop(list, x));
      before[k].filter((x) => !now[k].includes(x) && !list.includes(x)).forEach((x) => insert(list, x));
    }));
    steps();
  }
  const undo = () => step(history, future), redo = () => step(future, history);

  // Converte a seleção do navegador em trechos por bloco.
  function selectedParts() {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return null;
    const r = sel.getRangeAt(0);
    if (!article.contains(r.commonAncestorContainer)) return null;
    const parts = [];
    const touched = r.commonAncestorContainer.parentElement.closest('.b');
    const candidates = touched ? [touched] : article.querySelectorAll('.b');
    for (const el of candidates) {
      if (!r.intersectsNode(el)) { if (parts.length) break; continue; }
      const i = +el.dataset.i, text = blocks[i].text;
      const offset = (node, off) => { const m = document.createRange(); m.selectNodeContents(el); m.setEnd(node, off); return m.toString().length; };
      const s = el.contains(r.startContainer) ? offset(r.startContainer, r.startOffset) : 0;
      const e = el.contains(r.endContainer) ? offset(r.endContainer, r.endOffset) : text.length;
      const whole = wholeWords(text, s, e);
      if (whole) parts.push({ b: i, s: whole[0], e: whole[1] });
    }
    return parts.length ? parts : null;
  }

  const hideFloat = () => { float.hidden = true; float.replaceChildren(); };
  function placeFloat(rect) {
    float.hidden = false;
    const w = float.offsetWidth, ht = float.offsetHeight;
    const above = rect.top - ht - 12;
    float.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2))}px`;
    float.style.top = `${above > 76 ? above : Math.max(76, Math.min(innerHeight - ht - 90, rect.bottom + 12))}px`;
  }
  const swatches = (pick, active) => h('div', { class: 'pens', role: 'group', 'aria-label': 'Cor da marcação' },
    Object.entries(COLORS).map(([c, name]) => h('button', { data: { c }, 'aria-label': `Marcar em ${name.toLowerCase()}`, 'aria-pressed': active ? `${c === active}` : undefined, onclick: () => pick(c) })));

  function selectionMenu() {
    if (isBook()) return;
    const parts = selectedParts();
    if (!parts) { if (float.dataset.mode === 'menu') hideFloat(); return; }
    const rect = getSelection().getRangeAt(0).getBoundingClientRect();
    const done = () => { getSelection().removeAllRanges(); hideFloat(); };
    float.dataset.mode = 'menu';
    float.replaceChildren(
      swatches((c) => { set('pen', c); done(); addNote(parts, c); }),
      h('button', { onclick: () => { done(); editNote(addNote(parts, settings.pen || 'y')); } }, 'Anotar'),
      speechSupported ? h('button', { onclick: () => { done(); listen(parts[0].b, parts[0].s); } }, 'Ouvir daqui') : '');
    placeFloat(rect);
  }

  const markOf = (n) => article.querySelector(`mark[data-id="${n.id}"]`);
  function anchorRect(n) {
    if (!isBook()) return markOf(n)?.getBoundingClientRect();
    const rects = n.parts.flatMap((p) => geo.rects(p.b, p.s, p.e)).filter((r) => visiblePages().includes(r[0]));
    return rects.length ? book.screenRect(rects.at(-1)) : null;
  }
  // Logo depois de grifar no livro: oferece os próximos passos sem interromper.
  function afterMark(n) {
    const rect = anchorRect(n);
    if (!rect) return;
    float.dataset.mode = 'menu';
    float.replaceChildren(
      h('button', { onclick: () => editNote(n) }, icon('pen'), 'Escrever nota'),
      speechSupported ? h('button', { onclick: () => { hideFloat(); listen(n.parts[0].b, n.parts[0].s); } }, icon('sound'), 'Ouvir daqui') : '');
    placeFloat(rect);
  }

  function editNote(n) {
    const rect = anchorRect(n);
    if (!rect) return;
    const area = h('textarea', { rows: '4', placeholder: 'Escreva sua nota', 'aria-label': 'Nota' });
    area.value = n.note;
    let t;
    const store = () => { clearTimeout(t); if (notes.includes(n)) db.put('notes', n); };
    area.addEventListener('input', () => { n.note = area.value; clearTimeout(t); t = setTimeout(store, 300); });
    area.addEventListener('change', () => { store(); if (notes.includes(n)) refresh(n); });
    const close = () => { area.blur(); hideFloat(); if (!isBook()) markOf(n)?.focus({ preventScroll: true }); };
    area.addEventListener('keydown', (e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.stopPropagation(); e.preventDefault(); close(); } });
    float.dataset.mode = 'note';
    float.replaceChildren(h('div', { class: 'editor' },
      swatches((c) => { n.color = c; store(); refresh(n); editNote(n); }, n.color),
      area,
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: close }, 'Pronto'), h('button', { onclick: () => removeNote(n) }, 'Excluir'))));
    placeFloat(rect);
    area.focus({ preventScroll: true });
  }

  function exportNotes() {
    const body = sorted().map((n) => `${n.text.split('\n').map((l) => `> ${l}`).join('\n>\n')}\n\n${n.note ? `${n.note}\n\n` : ''}${named(doc, n.page)}`).join('\n\n---\n\n');
    const url = URL.createObjectURL(new Blob([`# Anotações: ${doc.title}\n\n${body}\n`], { type: 'text/markdown' }));
    h('a', { href: url, download: `Anotações - ${doc.title}.md` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- canetas ---------- */

  let tool = null;
  const toolButtons = {};
  const loaded = () => settings.ink[tool];
  // Cor, espessura e opacidade do instrumento escolhido; some assim que a pessoa começa a riscar.
  function toolOptions() {
    if (!loaded()) return;
    const ink = loaded(), marker = !!TOOLS[tool].marker, kept = float.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
    const change = (more) => { set('ink', { ...settings.ink, [tool]: { ...ink, ...more } }); toolOptions(); };
    const colors = marker ? Object.keys(COLORS).map((c) => [c, COLORS[c], MARKS[c]]) : Object.entries(INKS).map(([c, [name, light, dark]]) => [c, name, isDark() ? dark : light]);
    const hex = colors.find(([c]) => c === ink.color)[2];
    const row = (label, cls, items) => h('div', { class: 'option', role: 'group', 'aria-label': label }, h('span', {}, label), h('div', { class: cls }, items));
    const canvas = h('canvas', { class: 'sample', role: 'img', 'aria-label': 'Amostra do traço' });
    float.dataset.mode = 'tool';
    float.replaceChildren(h('div', { class: 'case' }, canvas,
      row('Cor', 'pens', colors.map(([c, name, tone]) =>
        h('button', { style: `--pen:${tone}`, 'aria-label': name, 'aria-pressed': `${c === ink.color}`, onclick: () => change({ color: c }) }))),
      row('Espessura', 'sizes', [[0.6, 'Fina'], [1, 'Média'], [1.7, 'Grossa']].map(([v, name]) =>
        h('button', { 'aria-label': name, 'aria-pressed': `${v === ink.size}`, onclick: () => change({ size: v }) }, h('i', { style: `height:${marker ? v * 8 : v * 3}px` })))),
      row('Opacidade', 'sizes', [[0.35, 'Leve'], [0.65, 'Meia'], [1, 'Cheia']].map(([v, name]) =>
        h('button', { 'aria-label': name, 'aria-pressed': `${v === (ink.alpha ?? 1)}`, onclick: () => change({ alpha: v }) }, h('i', { class: 'drop', style: `--pen:${hex};--a:${v * 100}%` }))))));
    placeFloat(toolButtons[tool].getBoundingClientRect());
    sample(canvas, ink);
    if (kept) float.querySelector(`[aria-label="${kept}"]`)?.focus();
    showNibs();
  }
  // O traço de verdade, no papel de agora e no tamanho em que vai sair na página.
  function sample(canvas, ink) {
    const dpr = devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    const paper = cssColor('--paper'), page = book.pw * book.zoom || 600, marker = !!TOOLS[tool].marker;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = cssColor('--ink');
    ctx.font = "500 15px 'Literata Variable', serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (marker) ctx.fillText('Uma linha de leitura', W / 2, H / 2 + 1);
    const points = Array.from({ length: 41 }, (_, k) => [(24 + (k / 40) * (W - 48)) / page, (H / 2 + (marker ? 0 : Math.sin(k / 40 * Math.PI * 3) * H * 0.2)) / page]);
    drawStroke(ctx, { tool, ...ink, points }, { x: 0, y: 0, w: page, h: page }, isDark() && { paper, ink: cssColor('--ink') });
  }
  function showNibs() {
    for (const [k, b] of Object.entries(toolButtons)) {
      const ink = settings.ink[k];
      if (ink) b.style.setProperty('--nib', k === 'marca' ? MARKS[ink.color] : INKS[ink.color][isDark() ? 2 : 1]);
    }
  }
  function pick(name) {
    tool = tool === name ? null : name;
    if (tool && book.lens) toggleLens();
    book.el.dataset.tool = tool || '';
    for (const [k, b] of Object.entries(toolButtons)) b.setAttribute('aria-pressed', `${k === tool}`);
    hideFloat();
    chrome.refresh(); // com uma caneta na mão, o estojo fica à vista
  }
  function toggleLens() {
    if (!book.lens && tool) pick(tool);
    book.setLens(!book.lens);
    lensButton.setAttribute('aria-pressed', `${book.lens}`);
  }

  const inPoints = (p) => { const s = book.size(p.page); return [p.x * s.w, p.y * s.h]; };
  // Do ponto A ao B na ordem de leitura, como uma seleção de texto.
  function partsBetween(a, b) {
    if (a.b > b.b || (a.b === b.b && a.off > b.off)) [a, b] = [b, a];
    const parts = [];
    for (let i = a.b; i <= b.b; i++) {
      if (blocks[i].kind === 'fig') continue;
      const w = wholeWords(blocks[i].text, i === a.b ? a.off : 0, i === b.b ? Math.min(b.off + 1, blocks[i].text.length) : blocks[i].text.length);
      if (w) parts.push({ b: i, s: w[0], e: w[1] });
    }
    return parts;
  }

  function startPen(e) {
    const at = book.locate(e.clientX, e.clientY);
    if (!at.page || !at.on) return null;
    const { page } = at;
    if (tool === 'borracha') {
      const gone = [];
      const rub = (x, y) => {
        const p = book.locate(x, y, page), s = book.size(page);
        for (const k of inks.filter((k) => k.page === page && touches(k, [p.x, p.y], s.h / s.w))) { gone.push(k); drop(inks, k); }
        const n = noteAt(p);
        if (n) { gone.push(n); drop(notes, n); }
      };
      rub(e.clientX, e.clientY);
      return { move: (ev) => rub(ev.clientX, ev.clientY), end: () => { if (gone.length) remember(() => gone.forEach((k) => insert(k.parts ? notes : inks, k))); } };
    }
    // Marca-texto sobre uma linha gruda no texto e vira anotação de verdade.
    const from = TOOLS[tool].marker && geo.at(page, ...inPoints(at));
    if (from) {
      let frame;
      const { color, alpha = 1 } = loaded();
      return {
        move: (ev) => {
          const to = geo.at(page, ...inPoints(book.locate(ev.clientX, ev.clientY, page)), 14);
          if (!to) return;
          preview = { color, alpha, parts: partsBetween(from, to) };
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => book.paint());
        },
        end: () => {
          cancelAnimationFrame(frame);
          const parts = preview?.parts;
          preview = null;
          if (parts?.length) afterMark(addNote(parts, color, alpha)); else book.paint();
        },
      };
    }
    const stroke = { id: crypto.randomUUID(), doc: doc.id, kind: 'ink', page, tool, ...loaded(), points: [[at.x, at.y]], created: Date.now() };
    const round = (n) => Math.round(n * 1e4) / 1e4;
    book.sketch(page, stroke);
    return {
      move: (ev) => {
        const list = ev.getCoalescedEvents?.() || [];
        for (const c of list.length ? list : [ev]) {
          const p = book.locate(c.clientX, c.clientY, page), [lx, ly] = stroke.points.at(-1);
          if (Math.hypot(p.x - lx, p.y - ly) > 0.0012) stroke.points.push([round(p.x), round(p.y)]);
        }
        book.sketch(page, stroke);
      },
      end: () => { inks.push(stroke); db.put('notes', stroke); remember(() => drop(inks, stroke)); book.endSketch(); if (panel === 'notas') renderPanel(); },
      cancel: () => book.endSketch(),
    };
  }

  function noteAt(p) {
    if (!p.page) return null;
    const [x, y] = inPoints(p);
    return notes.findLast((n) => rectsOn(p.page, n.parts).some(([, x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1));
  }

  let action = null;
  on(book.el, 'pointerdown', (e) => {
    if (e.button || action) return;
    hideFloat();
    book.el.setPointerCapture(e.pointerId);
    const [sx, sy] = [e.clientX, e.clientY], corner = !tool && e.target.closest('.ribbon');
    if (tool) { action = startPen(e); if (action) action.id = e.pointerId; return; }
    if (book.zoom > 1) {
      const pan = [...book.pan];
      let moved = false;
      book.el.classList.add('panning');
      action = {
        id: e.pointerId,
        move: (ev) => { moved ||= Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6; book.pan = [pan[0] + ev.clientX - sx, pan[1] + ev.clientY - sy]; book.place(); },
        end: () => { book.el.classList.remove('panning'); if (!moved) tap(sx, sy, false, corner); },
      };
      return;
    }
    const drag = book.drag(sx, sy);
    action = { id: e.pointerId, move: (ev) => drag.move(ev.clientX, ev.clientY), end: () => { if (!drag.end()) tap(sx, sy, true, corner); } };
  });
  let cornerAt = 0;
  function tap(x, y, edges, corner) {
    if (corner) { cornerAt = performance.now(); if (!book.flip) toggleMark(+corner.dataset.page); return; }
    const p = book.locate(x, y), n = noteAt(p);
    if (n && p.on) return editNote(n);
    if (!edges) return;
    if (p.u > book.columns * (book.two ? 0.82 : 0.75)) turn(1);
    else if (p.u < (book.two ? 0.36 : 0.25)) turn(-1);
  }
  on(book.el, 'pointermove', (e) => { book.look(e.clientX, e.clientY); if (action?.id === e.pointerId) action.move(e); });
  const finish = (e) => { if (action?.id === e.pointerId) { const a = action; action = null; a.end(); } };
  on(book.el, 'pointerup', finish);
  on(book.el, 'pointercancel', (e) => { if (action?.id === e.pointerId) { const a = action; action = null; (a.cancel || a.end)(); } });
  // Dois cliques num parágrafo: abre o mesmo ponto em letra grande.
  on(book.el, 'dblclick', (e) => {
    if (tool || performance.now() - cornerAt < 700) return;
    const p = book.locate(e.clientX, e.clientY);
    const at = p.on && p.page && geo.at(p.page, ...inPoints(p), 8);
    if (!at || noteAt(p)) return;
    flow.pin = { i: at.b, off: 0 };
    set('view', settings.textView);
  });

  /* ---------- ouvir ---------- */

  const player = h('div', { class: 'player pill', hidden: true });
  let failed = false;
  const speaker = speechSupported && new Speaker({
    blocks, lang: doc.lang, options: () => settings,
    onSentence(s) {
      spoken = s;
      if (!s) { paintText('fala', []); return book.paint(); }
      if (isBook()) {
        const page = geo.pageOf(s.block, s.start);
        if (visiblePages().includes(page)) book.paint(); else goTo(s.block, { range: [s.start] });
        flow.pin = { i: s.block, off: s.start };
        return track();
      }
      const range = rangeOf(s.block, s.start, s.end);
      paintText('fala', range ? [range] : []);
      const rect = range?.getBoundingClientRect();
      if (rect && paged()) {
        // Vira a folha sozinho quando a frase começa em outra tela.
        const box = article.getBoundingClientRect(), x = range.getClientRects()[0]?.left ?? rect.left;
        if (x < box.left - 4 || x > box.right - 4 || !rect.width) goTo(s.block, { smooth: true, range: [s.start, s.end] });
      } else if (rect && (rect.top < 110 || rect.bottom > innerHeight * 0.75)) goTo(s.block, { smooth: true, range: [s.start, s.end] });
    },
    onState(error) {
      if (error && !failed) { failed = true; toast('A voz escolhida falhou. Tente outra voz.'); }
      renderPlayer();
    },
  });
  function listen(i, offset) {
    if (!words.at(-1)) return toast('Este PDF não tem texto para ouvir: as páginas são imagens.');
    if (!voicesFor(doc.lang).length) {
      if (speechSynthesis.getVoices().some((v) => !v.localService)) return toast('Este navegador só oferece vozes online para este idioma, e elas enviariam o texto do livro para fora. Instale uma voz no sistema para ouvir.', '', null, 12000);
      return toast('Este navegador não encontrou nenhuma voz instalada para este idioma. No Linux, o Firefox usa as vozes do speech-dispatcher com o espeak-ng.');
    }
    failed = false;
    player.hidden = false;
    chrome.reveal('low');
    speaker.play(i, offset);
  }
  const toggleListen = () => (!player.hidden && speaker.playing ? speaker.pause() : player.hidden ? listen(pin().i, pin().off) : speaker.play());
  const stopListen = () => { speaker.stop(); player.hidden = true; };
  function renderPlayer() {
    const voices = voicesFor(doc.lang);
    const chosen = voices.find((v) => v.voiceURI === settings.voice) || voices[0];
    const again = () => speaker.playing && speaker.play();
    const voice = h('select', { 'aria-label': 'Voz', onchange: (e) => { set('voice', e.target.value); again(); renderPlayer(); } },
      voices.map((v) => h('option', { value: v.voiceURI, selected: v === chosen }, `${v.name}`)));
    const rate = h('select', { 'aria-label': 'Velocidade', onchange: (e) => { set('rate', +e.target.value); again(); } },
      [0.7, 0.85, 1, 1.2, 1.5, 1.8].map((r) => h('option', { value: `${r}`, selected: r === settings.rate }, `${`${r}`.replace('.', ',')}×`)));
    player.replaceChildren(
      h('button', { 'aria-label': 'Parágrafo anterior', onclick: () => speaker.skip(-1) }, icon('prev')),
      h('button', { class: 'primary', onclick: toggleListen }, icon(speaker.playing ? 'pause' : 'play'), speaker.playing ? 'Pausar' : 'Continuar'),
      h('button', { 'aria-label': 'Próximo parágrafo', onclick: () => speaker.skip(1) }, icon('next')),
      rate, voice,
      h('button', { 'aria-label': 'Parar de ouvir', onclick: stopListen }, icon('close')));
  }

  /* ---------- painéis ---------- */

  let panel = null;
  const side = h('aside', { hidden: true, tabindex: '-1' });
  const leave = () => { if (innerWidth < WIDE) openPanel(null); };

  function renderContents() {
    const heads = blocks.filter((b) => HEAD.test(b.kind));
    const link = (label, run, cls, extra) => h('li', { class: cls }, h('button', { onclick: () => { run(); leave(); } }, h('span', {}, label), extra && h('small', {}, extra)));
    const out = [];
    if (heads.length > 1) out.push(h('ol', { class: 'toc' }, heads.map((b) => link(titleOf(b), () => goTo(b.i), b.kind, shortFolio(doc, b.page)))));
    else {
      out.push(h('p', { class: 'hint' }, 'Este PDF não tem títulos reconhecíveis. Vá direto para uma página:'),
        h('ol', { class: 'pages' }, Array.from({ length: doc.pages }, (_, k) => link(shortFolio(doc, k + 1), () => goToPage(k + 1)))));
    }
    return out;
  }

  const folded = [];
  let query = '';
  const paintHits = () => {
    if (isBook()) book.paint();
    else paintText('busca', hits.slice(0, 1000).map((x) => blocks[x[0]].kind !== 'fig' && rangeOf(...x)).filter(Boolean));
  };
  function renderSearch() {
    const results = h('div', { 'aria-live': 'polite' });
    const input = h('input', { type: 'search', placeholder: 'Palavra ou frase', 'aria-label': 'Buscar no texto' });
    input.value = query;
    const run = () => {
      query = input.value;
      const q = fold(query.trim());
      hits = [];
      if (q.length > 1) {
        for (const b of blocks) {
          const text = (folded[b.i] ??= fold(b.text));
          for (let at = text.indexOf(q); at >= 0; at = text.indexOf(q, at + q.length)) hits.push([b.i, at, at + q.length]);
        }
      }
      paintHits();
      results.replaceChildren(
        q.length > 1 ? h('p', { class: 'hint' }, !hits.length ? 'Nada encontrado. Tente uma palavra mais curta.' : hits.length === 1 ? '1 resultado' : `${hits.length} resultados${hits.length > 200 ? ', mostrando os 200 primeiros' : ''}`) : '',
        h('ul', { class: 'hits' }, hits.slice(0, 200).map(([i, s, e]) => {
          const t = blocks[i].text;
          return h('li', {}, h('button', { onclick: () => { goTo(i, blocks[i].kind === 'fig' ? {} : { range: [s, e] }); if (innerWidth < WIDE) openPanel(null, true); } },
            h('span', {}, `${s > 35 ? '…' : ''}${t.slice(Math.max(0, s - 35), s)}`, h('b', {}, t.slice(s, e)), `${t.slice(e, e + 50)}${e + 50 < t.length ? '…' : ''}`),
            h('small', {}, `${geo.pageOf(i, s)}`)));
        })));
    };
    let t;
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 180); });
    run();
    return [input, results];
  }

  function renderNotes() {
    const drawn = [...new Set(inks.map((k) => k.page))].sort((a, b) => a - b);
    if (!notes.length && !drawn.length) return h('p', { class: 'hint' }, 'No livro, pegue um marca-texto e passe sobre as linhas. No modo texto, selecione um trecho. Tudo o que você marcar aparece aqui.');
    return [
      notes.length ? h('ul', { class: 'notes' }, sorted().map((n) => h('li', { data: { c: n.color } },
        h('button', { onclick: () => {
          leave();
          goTo(n.parts[0].b, { range: [n.parts[0].s, n.parts[0].e] });
          setTimeout(() => editNote(n), isBook() ? 950 : 120);
        } },
          h('q', {}, n.text.length > 220 ? `${n.text.slice(0, 220)}…` : n.text),
          n.note && h('p', {}, n.note), h('small', {}, named(doc, n.page)))))) : '',
      drawn.length ? h('h3', {}, 'Páginas com desenhos') : '',
      drawn.length ? h('ul', { class: 'pages' }, drawn.map((no) => h('li', {}, h('button', { onclick: () => { if (!isBook()) set('view', 'livro'); book.goTo(no); leave(); } }, h('span', {}, shortFolio(doc, no)))))) : '',
      notes.length ? h('button', { class: 'wide', onclick: exportNotes }, 'Baixar anotações') : ''];
  }

  /* ---------- luz e descanso ---------- */

  const PANELS = {
    sumario: ['Sumário', 'list', renderContents],
    busca: ['Buscar', 'search', renderSearch, '/'],
    notas: ['Anotações', 'pen', renderNotes],
    marcadores: ['Marcadores', 'mark', renderMarks],
    luz: ['Luz', 'lamp', () => lampPanel(lamp, rest)],
    aparencia: ['Aparência', 'gear', settingsPanel],
  };
  // Sumário, marcadores e anotações são três abas de um painel só, do lado dos botões que o abrem.
  const NAV = ['sumario', 'marcadores', 'notas'], inNav = (name) => NAV.includes(name);
  const tabs = {};
  let markView = null, lastNav = 'sumario';
  function renderMarks() {
    markView = markList({ marks, pages: marksHere, sort: settings.markSort, onSort: (k) => set('markSort', k), go: (m) => { arriving = m.page; goToPage(m.page); leave(); track(); } });
    return markView.el;
  }
  const amounts = () => ({ marcadores: marks.list.length, notas: notes.length });
  function navTabs() {
    return h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Navegação do livro', onkeydown: (e) => {
      const to = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!to) return;
      e.preventDefault();
      e.stopPropagation(); // a seta aqui troca de aba, não vira a página
      openPanel(NAV[(NAV.indexOf(panel) + to + NAV.length) % NAV.length]);
    } }, NAV.map((k) => h('button', { role: 'tab', id: `aba-${k}`, 'aria-selected': `${k === panel}`, 'aria-controls': 'aba-conteudo', tabindex: k === panel ? '0' : '-1', data: { tab: k }, onclick: () => { if (k !== panel) openPanel(k); } }, PANELS[k][0], amounts()[k] !== undefined && h('small', {}, `${amounts()[k] || ''}`))));
  }
  const showAmounts = () => { for (const [k, n] of Object.entries(amounts())) { const el = side.querySelector(`[data-tab=${k}] small`); if (el) el.textContent = n || ''; } };
  function renderPanel() {
    const [title, , render] = PANELS[panel], nav = inNav(panel);
    markView = null;
    const content = [render()].flat();
    side.replaceChildren(h('header', {}, h('h2', {}, nav ? 'Neste livro' : title), h('button', { 'aria-label': 'Fechar painel', onclick: () => openPanel(null) }, icon('close')), nav && navTabs()),
      ...(nav ? [h('div', { class: 'tab', role: 'tabpanel', id: 'aba-conteudo', 'aria-labelledby': `aba-${panel}` }, content)] : content));
  }
  function openPanel(name, keepSearch) {
    const before = panel, anchor = current;
    panel = name === panel ? null : name;
    if (before === 'busca' && !keepSearch) { hits = []; paintText('busca', []); book.paint(); }
    hideFloat();
    if (panel === 'sumario' || panel === 'marcadores') lastNav = panel;
    for (const [k, b] of Object.entries(tabs)) b.setAttribute('aria-expanded', `${k === panel || (k === 'sumario' && panel === 'marcadores')}`);
    const swapped = inNav(before) && inNav(panel); // outra aba do mesmo painel: nada muda de lugar
    const place = () => {
      side.hidden = !panel;
      if (panel) side.classList.toggle('lead', inNav(panel));
      root.dataset.panel = panel || '';
    };
    // O livro desliza até o espaço que sobrou, em vez de pular.
    if (!swapped && isBook() && innerWidth >= BESIDE) book.settle(place); else place();
    // De um lado para o outro o painel já estava aberto: entra de novo, pela borda nova.
    if (before && panel && inNav(before) !== inNav(panel) && !matchMedia('(prefers-reduced-motion: reduce)').matches) side.animate([{ opacity: 0, translate: `${inNav(panel) ? -1 : 1}rem 0` }, { opacity: 1, translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    if (panel) {
      side.setAttribute('aria-label', inNav(panel) ? 'Neste livro' : PANELS[panel][0]);
      renderPanel();
      side.scrollTop = 0;
      if (panel === 'marcadores') side.querySelector('.marks [aria-current]')?.scrollIntoView({ block: 'nearest' });
      if (swapped) side.querySelector('[role=tab][aria-selected=true]').focus({ preventScroll: true });
      else (panel === 'busca' && side.querySelector('input[type=search]') || side).focus({ preventScroll: true });
    } else (inNav(before) && before !== 'notas' ? tabs.sumario : tabs[before])?.focus({ preventScroll: true });
    // A coluna de texto muda de largura: mantém o leitor no mesmo parágrafo.
    if (innerWidth >= BESIDE && !!before !== !!panel) hold(anchor);
  }

  /* ---------- montagem ---------- */

  const button = (name, ic, run, props = {}, ...more) => h('button', { 'aria-label': name, data: { tip: props.tip || name }, onclick: run, ...props, tip: undefined }, icon(ic), ...more);
  const badge = h('b', { class: 'badge' });
  function updateCount() { badge.textContent = notes.length || ''; badge.hidden = !notes.length; showAmounts(); }
  const lampTime = h('span', { class: 'time' });
  for (const [k, [title, ic]] of Object.entries(PANELS)) {
    if (k === 'marcadores') continue; // abre pela aba, ou pelo botão da fita
    tabs[k] = button(k === 'sumario' ? 'Sumário e marcadores' : title, ic, () => openPanel(k === 'sumario' ? (panel === 'marcadores' || panel === 'sumario' ? null : lastNav) : k), { 'aria-expanded': 'false' }, k === 'notas' ? badge : k === 'luz' ? lampTime : '');
  }
  const chapterLine = h('span', { class: 'chapter', hidden: true });
  const rail = h('input', { type: 'range', min: '1', max: `${doc.pages}`, step: '1', 'aria-label': 'Progresso da leitura', disabled: doc.pages < 2 });
  const railTip = h('span', { class: 'rail-tip', hidden: true, 'aria-hidden': 'true' }), railInfo = h('span', { class: 'rail-info' }), ticks = h('span', { class: 'ticks', 'aria-hidden': 'true' });
  const railBox = h('div', { class: 'scrub' }, ticks, rail, railTip);
  // Arrastar só mostra o destino; a página muda ao soltar.
  rail.addEventListener('input', () => {
    scrubbing = true;
    stir();
    const page = +rail.value, at = chapters.find((c) => c.page === page) || chapters.findLast((c) => c.page < page);
    moveRail(page);
    railTip.replaceChildren(h('b', {}, named(doc, page)), at ? h('span', {}, at.title) : '');
    railTip.hidden = false;
  });
  rail.addEventListener('change', () => { scrubbing = false; railTip.hidden = true; goToPage(+rail.value); track(); });
  rail.addEventListener('pointerup', () => setTimeout(() => rail.blur())); // as setas voltam a virar a folha
  const markButton = button('Marcar esta página', 'mark', pressMark, { 'aria-pressed': 'false', class: 'ribbon-button' });
  const allMarks = () => { if (panel !== 'marcadores') openPanel('marcadores'); };
  const markMore = menuButton({ class: 'mark-more', 'aria-label': 'Mais sobre marcadores' }, icon('down'), () => markItems(marksHere()));
  const prevButton = button('Página anterior', 'back', () => turn(-1));
  const nextButton = button('Próxima página', 'back', () => turn(1), { class: 'flip' });
  const pageButton = h('button', { class: 'number', data: { tip: 'Ir para outra página' }, onclick: askPage });
  const undoButton = button('Desfazer', 'undo', undo, { disabled: true });
  const redoButton = button('Refazer', 'redo', redo, { disabled: true });
  const lensButton = button('Lente de aumento', 'lens', toggleLens, { 'aria-pressed': 'false', class: 'lens-button' });
  const zoomText = h('span', { 'aria-live': 'polite' }, '100%');
  const zoomLabel = menuButton({ class: 'percent', 'aria-label': 'Escolher ampliação', data: { tip: 'Ampliação' } }, zoomText,
    () => [
      ...Object.entries({ janela: 'Ajustar à janela', largura: 'Ajustar à largura', altura: 'Ajustar à altura' }).map(([k, label]) => ({ label, checked: book.fit === k, run: () => fitTo(k) })),
      ...[1.25, 1.5, 2, 3].map((z, k) => ({ label: `${z * 100}%`, line: !k, checked: !book.fit && Math.abs(book.zoom - z) < 0.01, run: () => book.setZoom(z) })),
      { label: 'Aparar margens brancas', line: true, toggle: true, checked: !!doc.trim, run: toggleTrim },
    ]);
  const fitTo = (k) => { set('fit', k); book.setFit(k); };
  // Vale só para este livro; o arquivo não muda e as anotações ficam no mesmo lugar.
  async function toggleTrim() {
    let box = null;
    if (!doc.trim) {
      box = await book.measure().catch(() => null);
      if (life.signal.aborted) return;
      if (!box) return toast('As margens deste PDF já são pequenas.');
    }
    doc.trim = box;
    save();
    fade(() => book.setTrim(box));
  }
  const layoutButton = menuButton({ class: 'book-only', 'aria-label': 'Apresentação da página', data: { tip: 'Apresentação da página' } }, icon(LAYOUTS[settings.layout][1]),
    () => Object.entries(LAYOUTS).map(([k, [label]]) => ({ label, checked: settings.layout === k, run: () => fade(() => set('layout', k)) })));
  Object.entries(TOOLS).forEach(([k, t]) => {
    toolButtons[k] = h('button', { class: 'tool', 'aria-label': t.name, 'aria-pressed': 'false', data: { tip: t.name }, onclick: () => { pick(k); if (tool === k) toolOptions(); } }, toolArt(k));
  });
  showNibs();
  const swap = h('button', { class: 'swap', onclick: () => swapView() });
  const swapView = () => set('view', isBook() ? settings.textView : 'livro');
  function renderSwap() { swap.replaceChildren(icon(isBook() ? 'type' : 'book'), h('span', {}, isBook() ? 'Ler em texto' : 'Página original')); }

  function askPage() {
    // Vale o número impresso. O campo é de texto porque ele pode ser “xii”.
    const input = h('input', { type: 'text', autocomplete: 'off', 'aria-label': 'Número da página', inputmode: doc.folios?.some((r) => /^\D+$/.test(r[1])) ? 'text' : 'numeric' });
    input.value = shortFolio(doc, pageNow()).replace(/^folha .*/, '');
    float.dataset.mode = 'page';
    float.replaceChildren(h('form', { class: 'editor go', onsubmit: (e) => { e.preventDefault(); const no = sheetOf(doc, input.value); hideFloat(); if (no) goToPage(no); } },
      h('label', {}, `Ir para a página (1 a ${lastFolio(doc)})`, h('div', { class: 'row' }, input, h('button', { class: 'primary' }, 'Ir'))),
      h('p', {}, timeLeft())));
    placeFloat(pageButton.getBoundingClientRect());
    input.select();
  }

  const root = h('div', { class: 'reader', data: { panel: '', view: settings.view } },
    h('header', { class: 'top' },
      h('nav', { class: 'pill', 'aria-label': 'Navegação' },
        h('a', { href: '#/', class: 'icon', 'aria-label': 'Voltar à biblioteca', data: { tip: 'Biblioteca' } }, icon('back')), tabs.sumario, tabs.busca),
      h('h1', { class: 'pill title' }, h('span', {}, doc.title), doc.private ? h('small', { class: 'unkept' }, 'Sessão privada: nada fica guardado') : chapterLine),
      h('nav', { class: 'pill', 'aria-label': 'Ferramentas de leitura' },
        h('div', { class: 'mark-pair' }, markButton, markMore), tabs.notas, speechSupported && button('Ouvir', 'sound', toggleListen), tabs.luz, tabs.aparencia)),
    h('main', {}, book.el, sheet),
    side, player,
    h('footer', { class: 'dock pill' },
      h('div', { class: 'group turn' }, prevButton, pageButton, nextButton),
      h('div', { class: 'group tools book-only', role: 'group', 'aria-label': 'Canetas' }, Object.values(toolButtons)),
      h('div', { class: 'group book-only steps' }, undoButton, redoButton),
      h('div', { class: 'group zoom book-only' }, button('Reduzir', 'minus', () => book.setZoom(book.zoom / 1.25)), zoomLabel, button('Ampliar', 'plus', () => book.setZoom(book.zoom * 1.25)), lensButton),
      h('div', { class: 'group text-only' },
        h('button', { class: 'less', 'aria-label': 'Diminuir a letra', data: { tip: 'Letra menor' }, onclick: () => nudgeSize(-2) }, 'A'),
        h('button', { class: 'more', 'aria-label': 'Aumentar a letra', data: { tip: 'Letra maior' }, onclick: () => nudgeSize(2) }, 'A')),
      h('div', { class: 'group mode' }, layoutButton, swap)),
    h('div', { class: 'progress' }, railBox, railInfo),
    h('div', { class: 'ruler', 'aria-hidden': 'true' }));
  root.append(noteBox);
  app.replaceChildren(root);
  root.toggleAttribute('data-figlight', settings.lightFigures);
  const lamp = new Lamp({ sheet, onFrame: () => { if (isBook()) book.paint(); }, onRest: () => { if (isDark()) relight(); } });
  const rest = new RestReminder({ host: root, signal: life.signal, onTime: (text) => { lampTime.textContent = text; }, listening: () => !!speaker?.playing });
  showTicks();
  if (cover) book.dress(cover).catch(() => {}); // sem capa legível, fica a cor neutra
  updateCount();
  renderSwap();
  for (const s of sections) s.classList.toggle('tied', marks.has(+s.dataset.page));
  on(markButton, 'pointerdown', () => { markOpen = markButton.getAttribute('aria-expanded') === 'true'; });

  /* ---------- imersão ---------- */

  const chrome = new Chrome({
    root, player, signal: life.signal,
    top: root.querySelector('.top'), dock: root.querySelector('.dock'), rail: root.querySelector('.progress'),
    armed: () => !!tool,
    // Nada some enquanto a pessoa usa um painel, uma caneta, a lente ou o próprio controle.
    busy: () => panel || tool || action || document.querySelector('.menu:popover-open') || book.lens || !float.hidden || scrubbing || root.querySelector(':is(.top, .dock, .progress, .player):hover, :is(.top, .dock, .progress, .player) :focus-visible'),
    // O texto não muda de tamanho nem de lugar na paginação; só o livro ocupa o espaço que sobrou.
    move: (change) => { hideFloat(); if (isBook()) book.settle(change); else change(); },
  });
  const stir = () => chrome.stir();

  /* ---------- eventos ---------- */

  on(window, 'scroll', () => { if (settings.view === 'scroll') queueTrack(); if (float.dataset.mode === 'menu' && !float.hidden) selectionMenu(); }, { passive: true });
  let anchorTimer, resizing = null;
  on(window, 'resize', () => {
    resizing ??= current;
    clearTimeout(anchorTimer);
    anchorTimer = setTimeout(() => { hold(resizing); resizing = null; if (isBook()) book.refresh(); }, 120); // outro monitor, outra nitidez
  });
  on(document, 'pointerup', (e) => { if (!float.contains(e.target)) setTimeout(selectionMenu, 10); });
  on(document, 'keyup', (e) => { if (e.shiftKey || e.key === 'Shift') selectionMenu(); });
  on(document, 'pointerdown', (e) => { if (!float.contains(e.target) && !pageButton.contains(e.target)) hideFloat(); });
  on(document, 'pointermove', (e) => { if (settings.guide === 'ruler') document.documentElement.style.setProperty('--y', `${e.clientY}px`); }, { passive: true });
  on(float, 'pointerdown', (e) => { if (!e.target.closest('textarea, input')) e.preventDefault(); }); // mantém a seleção
  on(article, 'auxclick', middle);
  on(article, 'click', (e) => {
    const link = e.target.closest('a');
    if (link?.dataset.note) { e.preventDefault(); if (!wasOpen) openNote(link); return; }
    if (link?.dataset.page) { e.preventDefault(); goToPage(+link.dataset.page); }
    leaveBy(e);
    if (link) return;
    const mark = e.target.closest('mark');
    if (mark && getSelection().isCollapsed) editNote(notes.find((n) => n.id === mark.dataset.id));
  });
  on(document, 'keydown', (e) => {
    if (noteBox.matches(':popover-open')) {
      if (e.key === 'Escape') { e.preventDefault(); const back = noteFrom; noteBox.hidePopover(); back?.focus({ preventScroll: true }); }
      return; // as setas rolam a nota, não viram a página
    }
    if (e.key === ' ' && e.target.matches?.('.ref')) { e.preventDefault(); wasOpen = false; return openNote(e.target); }
    if (e.key === 'Enter' && e.target.matches?.('.ref')) wasOpen = false;
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'F11' && chrome.toggleFull()) return e.preventDefault();
    if (e.key === 'Escape') {
      if (!float.hidden) hideFloat(); else if (tool) pick(tool); else if (book.lens) toggleLens(); else if (panel) openPanel(null); else if (rest.open) rest.dismiss(); else chrome.escape();
      return;
    }
    if (e.target.closest('input:not([type=radio]), textarea, select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && (e.shiftKey ? future : history).length) { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const mark = !e.target.closest('a') && e.target.closest('mark');
    if (mark && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return editNote(notes.find((n) => n.id === mark.dataset.id)); }
    const key = e.key.toLowerCase();
    if (settings.view === 'scroll' && !e.target.closest('aside, input, .player') && (key === 'arrowright' || key === 'arrowleft')) { e.preventDefault(); return turn(key === 'arrowright' ? 1 : -1); }
    if ((isBook() || paged()) && !e.target.closest('aside, input, .player')) {
      const onButton = e.target.closest('button, a, summary');
      const dir = key === 'arrowright' || key === 'pagedown' || (key === ' ' && !onButton && !e.shiftKey) ? 1
        : key === 'arrowleft' || key === 'pageup' || (key === ' ' && !onButton) ? -1 : 0;
      if (dir) { e.preventDefault(); return turn(dir); }
      if (key === 'home' || key === 'end') { e.preventDefault(); return isBook() ? book.goTo(key === 'home' ? 1 : doc.pages) : goTo(key === 'home' ? 0 : blocks.length - 1); }
    }
    if (key === '0' && isBook()) return fitTo('janela');
    const grow = key === '+' || key === '=' ? 1 : key === '-' ? -1 : 0;
    if (grow) isBook() ? book.setZoom(book.zoom * 1.25 ** grow) : nudgeSize(2 * grow);
    else if (key === '/') { e.preventDefault(); if (panel !== 'busca') openPanel('busca'); }
    else if (key === 'f') { if (!e.repeat) chrome.toggle(); }
    else if (key === 't') swapView();
    else if (key === 'm') { if (!e.repeat) { e.preventDefault(); pressMark(); } }
    else if (key === 'o' && speechSupported) toggleListen();
    else if (isBook() && key === 'l') toggleLens();
    else if (isBook() && /^[1-5]$/.test(key)) {
      // 3 e 4 continuam sendo os marcadores amarelo e rosa.
      const [name, color] = [['pena'], ['lapis'], ['marca', 'y'], ['marca', 'p'], ['borracha']][key - 1];
      const same = !color || settings.ink.marca.color === color;
      if (color) set('ink', { ...settings.ink, marca: { ...settings.ink.marca, color } });
      if (tool !== name || same) pick(name);
      showNibs();
    }
    else if (key === 'n' && !isBook() && blocks[current]) {
      e.preventDefault();
      if (blocks[current].kind === 'fig') return toast('Figuras não recebem notas. Vá até um parágrafo e tente de novo.');
      const whole = { b: current, s: 0, e: blocks[current].text.length };
      editNote(notes.find((n) => n.parts.some((p) => p.b === current)) || addNote([whole], settings.pen || 'y'));
    }
  });

  let settled;
  let viewNow = settings.view;
  const relight = () => { article.querySelectorAll('.fig.flat[data-ready]').forEach(paintFigure); };
  const offSettings = onSettings((key) => {
    if (['theme', 'tint', 'view'].includes(key)) { if (key === 'view') root.dataset.view = settings.view; lamp.read(); }
    if (key === 'tint' && panel === 'luz') { const at = document.activeElement?.value; renderPanel(); side.querySelector(`.scenes [value='${CSS.escape(at || settings.scene)}']`)?.focus({ preventScroll: true }); }
    if (key === 'light' || key === 'warmth') return lamp.go(140);
    if (key === 'lightFigures' || key === 'scene') { root.toggleAttribute('data-figlight', settings.lightFigures); return lamp.go(key === 'scene' ? 420 : 1); }
    if (key === 'restOn' || key === 'restEvery') return;
    if (key === 'immersion') return chrome.choose();
    if (['calm', 'hideAfter', 'edges', 'fullMinimal', 'immersionSeen'].includes(key)) return chrome.refresh();
    if (key === 'layout') { hideFloat(); layoutButton.replaceChildren(icon(LAYOUTS[settings.layout][1])); if (isBook()) { book.layout(); track(); } if (panel === 'aparencia') renderPanel(); return; }
    if (key === 'tint') { showNibs(); article.querySelectorAll('.fig.flat[data-ready]').forEach(paintFigure); return book.repaintColors(); }
    if (key === 'view') {
      if (viewNow === settings.view) return;
      viewNow = settings.view;
      const at = { ...pin() };
      hideFloat();
      getSelection().removeAllRanges();
      if (tool) pick(tool);
      if (book.lens) toggleLens();
      flow.destroy();
      root.dataset.view = settings.view;
      renderSwap();
      if (isBook()) { scrollTo(0, 0); book.jump(blocks.length ? geo.pageOf(at.i, at.off) : doc.page || 1); }
      else if (!blocks.length) toast('Este PDF não tem texto para ampliar. Volte ao livro para ler.');
      flow.pin = at;
      if (!isBook()) goTo(at.i, { range: [at.off] });
      if (panel === 'aparencia') renderPanel();
      if (hits.length) { paintText('busca', []); paintHits(); }
      queueTrack();
      return;
    }
    if (!['size', 'leading', 'letter', 'width', 'font', 'type'].includes(key)) return;
    settled ??= current;
    clearTimeout(anchorTimer);
    hold(settled);
    anchorTimer = setTimeout(() => { settled = undefined; }, 400);
    // A letra nova pode ainda estar chegando: quando chega, as linhas mudam de lugar.
    const at = settled;
    if (key === 'font' || key === 'type') document.fonts.ready.then(() => { if (!life.signal.aborted) hold(at); });
  });

  // Roda do mouse e deslize do dedo também viram a página.
  let wheelAt = 0;
  on(root.querySelector('main'), 'wheel', (e) => {
    if (noteBox.matches(':popover-open')) noteBox.hidePopover();
    if (settings.view === 'scroll') return;
    e.preventDefault();
    if (isBook() && e.ctrlKey) return book.setZoom(book.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
    if (isBook() && book.zoom > 1) {
      const before = book.pan.join();
      book.pan = [book.pan[0] - e.deltaX, book.pan[1] - e.deltaY];
      book.place();
      // Chegou à borda e parou: a próxima rolada, depois de uma pausa, vira a página.
      if (book.pan.join() !== before) { wheelAt = e.timeStamp; return; }
    }
    // A inércia do touchpad manda eventos em série; só o primeiro conta.
    const quiet = e.timeStamp - wheelAt > 250;
    wheelAt = e.timeStamp;
    if (quiet) turn(Math.sign(e.deltaY || e.deltaX));
  }, { passive: false });
  let touch = null;
  on(sheet, 'touchstart', (e) => { touch = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  on(sheet, 'touchend', (e) => {
    if (!paged() || !touch || !getSelection().isCollapsed) return;
    const end = e.changedTouches[0], dx = end.clientX - touch.clientX;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(end.clientY - touch.clientY)) turn(dx < 0 ? 1 : -1);
  }, { passive: true });
  // Tab até uma marcação em outra tela: alinha a página em que ela está.
  on(article, 'focusin', (e) => {
    const block = e.target.closest('.b, .figure');
    if (!paged() || !block || !e.target.matches(':focus-visible')) return;
    const n = notes.find((x) => x.id === e.target.dataset.id);
    goTo(+block.dataset.i, { range: n && [n.parts[0].s] });
  });
  const reflow = new ResizeObserver(() => { if (paged()) flow.reflow(); });
  reflow.observe(sheet);
  if (speechSupported) on(speechSynthesis, 'voiceschanged', () => { if (!player.hidden) renderPlayer(); });
  on(document, 'visibilitychange', () => { if (document.hidden) save(); });

  /* ---------- início ---------- */

  doc.opened = Date.now();
  save();
  scrollTo(0, 0);
  const start = { ...pin() };
  const firstPage = Math.min(doc.pages, doc.page || (blocks.length ? geo.pageOf(start.i, start.off) : 1));
  book.page = firstPage;
  book.start(firstPage).then(() => { if (!life.signal.aborted && isBook()) track(); }).catch(() => {});
  if (!isBook()) {
    if (paged()) goTo(start.i, { range: [start.off] });
    if (start.i > 0) document.fonts.ready.then(() => { if (!life.signal.aborted && !isBook()) { goTo(start.i, { range: [start.off] }); queueTrack(); } });
    if (!paged()) track();
  }

  return () => {
    life.abort();
    offSettings();
    lamp.off();
    figures.disconnect();
    noteBox.remove();
    reflow.disconnect();
    flow.destroy();
    book.destroy();
    hideFloat();
    if (zoom.open) zoom.close();
    speaker?.stop?.();
    paintText('busca', []);
    save();
    source.then((s) => s.close()).catch(() => {});
    scrollTo(0, 0);
  };
}
