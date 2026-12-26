import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght-italic.css';
import '@fontsource-variable/literata/wght.css';
import '@fontsource-variable/literata/wght-italic.css';
import '@fontsource-variable/lexend/wght.css';
import '@fontsource/opendyslexic/400.css';
import '@fontsource/opendyslexic/700.css';
import '@fontsource/opendyslexic/400-italic.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/library.css';
import './styles/welcome.css';
import './styles/gallery.css';
import './styles/spines.css';
import './styles/room.css';
import './styles/reader.css';
import './styles/marks.css';
import * as db from './db.js';
import * as covers from './covers.js';
import { dyeOf } from './spines.js';
import * as vault from './vault.js';
import { plainFields, looksLikePdf } from './safe.js';
import { stayOffline } from './offline.js';
import { h, toast, ask } from './ui.js';
import { headings, outline, chapterOf, wordsBefore, minutesLeft, stateOf, STATES, cleanAuthor } from './catalog.js';
import { renderLibrary, currentShelf, inRoom } from './library.js';
import { apply } from './settings.js';
import { NAME } from './brand.js';
import { describe, oldTitle } from './names.js';
import { FORMAT } from './format.js';
import { DEMO, enterDemo, dropPrefs, goHome } from './place.js';
import { plant, phantom } from './decor.js';
import { remapper } from './remap.js';

// O leitor e o pdf.js não são necessários para mostrar a biblioteca: vêm em segundo plano, logo depois dela.
const pdfKit = () => import('./pdf.js'), readerKit = () => import('./reader.js');
const openPdf = async (...a) => (await pdfKit()).openPdf(...a), extract = async (...a) => (await pdfKit()).extract(...a), draw = async (...a) => (await pdfKit()).draw(...a);
// Sem a numeração impressa o livro continua utilizável, contando folhas.
const foliosOf = async (pdf) => (await pdfKit()).foliosOf(pdf).catch((e) => { console.warn(e); return null; });

const app = document.getElementById('app');
const fileInput = document.getElementById('file');
let closeView = () => {};
let library = null; // a biblioteca aberta, ou null durante a leitura

apply();

/* ---------- senhas de PDF ----------
   Ficam só na memória, até a página ser fechada. Só vão para a ficha do livro se a pessoa marcar “Lembrar”. */

const secrets = new Map(), secretOf = (doc) => doc.password ?? secrets.get(doc.id);
/** Depois de abrir um livro: lembra a senha nesta visita e, se ela acabou de ser pedida, guarda ou apaga a cópia da ficha. */
async function unlocked(doc, { password, keep }) {
  if (password === undefined) return;
  if (!doc.private) secrets.set(doc.id, password);
  if (keep === undefined || doc.private) return;
  const note = (d) => { d.locked = true; if (keep) d.password = password; else delete d.password; };
  note(doc);
  await db.change('docs', doc.id, note);
}
async function openBook(doc, file) {
  const got = await openPdf(file, secretOf(doc), { remember: true });
  await unlocked(doc, got);
  return got;
}

/* ---------- abrir arquivos ---------- */

const META = 2; // sobe quando a leitura dos dados do livro melhora
/** O que o PDF declara de si. A data de criação do arquivo não entra: não é a de publicação. */
async function declared(pdf) {
  const { info, metadata } = (await pdf.getMetadata().catch(() => null)) || {}, xmp = (k) => metadata?.get?.(k) || '';
  return { title: info?.Title || xmp('dc:title'), author: info?.Author || xmp('dc:creator'), publisher: xmp('dc:publisher'), date: xmp('prism:publicationdate') };
}
const detailsOf = async (pdf, fileName, blocks) => plainFields({
  ...describe({ fileName, info: await declared(pdf), heads: blocks.slice(0, 12).filter((b) => /^h/.test(b.kind)).map((b) => b.text), text: blocks.slice(0, 120).map((b) => b.text).join('\n').slice(0, 20000) }),
  fileName, meta: META,
});
const idle = () => new Promise((ok) => (window.requestIdleCallback ? requestIdleCallback(ok, { timeout: 1500 }) : setTimeout(ok, 60)));

/** Livros guardados por versões antigas ganham os dados novos, um por vez e com a tela parada.
    O que a pessoa escreveu fica: o título só muda se ainda for o que o programa tinha dado, e o autor só entra onde faltava. */
async function fillDetails(docs) {
  const list = docs.filter((d) => d.meta !== META || (d.chapter === undefined && stateOf(d) === STATES[0])).sort((a, b) => b.opened - a.opened);
  let drawn = performance.now(), fresh = false;
  for (const d of list) {
    await idle();
    if (!library) return;
    const more = { meta: META };
    try {
      const [got, text] = await Promise.all([vault.read(d.id), db.get('texts', d.id)]), blocks = text?.blocks || [];
      if (!got?.file) continue; // vinculado e sem autorização: fica para quando a pessoa abrir
      const { file } = got;
      if (d.locked && secretOf(d) === undefined) continue; // só quem lê sabe a senha
      const { pdf, close } = await openPdf(file, secretOf(d), { quiet: true });
      try {
        const found = await detailsOf(pdf, d.fileName || got.name, blocks), kept = [...(d.edited || [])];
        const own = !kept.includes('title') && d.title === oldTitle(got.name, blocks);
        Object.assign(more, { fileName: found.fileName, folios: await foliosOf(pdf) });
        if (own) Object.assign(more, { title: found.title, subtitle: found.subtitle });
        // Autor em branco num PDF que o declara: foi a pessoa quem apagou.
        if (d.author === '' && describe({ fileName: '', info: await declared(pdf) }).author) kept.push('author');
        for (const k of ['author', 'publisher', 'year']) if (!d[k] && !kept.includes(k)) more[k] = found[k];
        if (d.chapter === undefined && stateOf(d) === STATES[0]) {
          const chapters = await outline(pdf).catch(() => []);
          more.chapter = chapterOf(chapters.length ? chapters : headings(blocks), d.page || 1)?.title || '';
          more.left = minutesLeft(wordsBefore(blocks), d.pos || 0);
        }
      } finally { close(); }
    } catch (e) { console.warn(e); if (d.chapter === undefined) more.chapter = ''; }
    // O livro pode ter sido aberto, editado ou removido enquanto isto rodava: vale o que está guardado.
    if (!library) return;
    await db.change('docs', d.id, (now) => { for (const [k, v] of Object.entries(more)) if (now.title === d.title || !['title', 'subtitle'].includes(k)) if (!now.edited?.includes(k)) now[k] = v; });
    fresh = true;
    if (performance.now() - drawn > 1500) { await refresh(); drawn = performance.now(); fresh = false; }
  }
  if (fresh) await refresh();
}

// Uma primeira página que não desenha não impede de guardar o livro: ele ganha capa de tecido.
async function coverOf(pdf) {
  try {
    const canvas = h('canvas');
    await draw(pdf, 1, canvas, 420 / (devicePixelRatio || 1));
    return await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.86));
  } catch (e) { console.warn(e); return null; }
}
covers.makeFrom(async (id) => {
  const [doc, stored] = await Promise.all([db.get('docs', id), vault.read(id)]);
  if (!doc || !stored?.file || doc.password || doc.locked) return undefined;
  const { pdf, close } = await openPdf(stored.file, undefined, { quiet: true });
  try { return await coverOf(pdf); } finally { close(); }
}, async (id, ratio) => { if (await db.change('docs', id, (d) => { d.ratio = ratio; })) library?.changed(id, { ratio }); });

// Versões antigas guardavam a capa dentro da ficha do livro. Elas saem uma por vez, com a tela parada;
// a capa só deixa a ficha depois de estar salva no lugar novo.
const fromDataUrl = (url) => new Blob([Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0))], { type: /^data:([^;,]+)/.exec(url)?.[1] || 'image/jpeg' });
let slimming = false;
async function slim(docs) {
  if (slimming) return;
  slimming = true;
  try {
    for (const d of docs) {
      if (d.cover === undefined) continue;
      await idle();
      let ratio;
      try { ratio = await covers.save(d.id, d.cover ? fromDataUrl(d.cover) : null); }
      catch (e) { console.warn(e); continue; } // não deu para mudar: a capa fica onde estava
      const kept = await db.change('docs', d.id, (x) => { delete x.cover; if (ratio) x.ratio = ratio; });
      if (!kept) await covers.remove(d.id);
      delete d.cover;
      if (ratio) d.ratio = ratio;
    }
  } finally { slimming = false; }
}

const still = matchMedia('(prefers-reduced-motion: reduce)');
const stopButton = (onStop) => onStop && h('button', { onclick: (e) => { e.target.disabled = true; onStop(); } }, 'Cancelar');
/** Enquanto um PDF é preparado: um livro na prateleira que se enche aos poucos. */
function progress(onStop) {
  const bar = h('progress', { max: '1', value: '0', 'aria-label': 'Preparo do livro' }), label = h('p', { role: 'status' }, 'Abrindo o arquivo'), book = phantom();
  const cover = h('div', { class: 'working' }, h('div', {}, h('div', { class: 'first-shelf' }, book), label, bar, stopButton(onStop)));
  document.body.append(cover);
  return { set: (text, value) => { label.textContent = text; bar.value = value; book.style.setProperty('--done', value); }, close: () => cover.remove() };
}
/** O mesmo na biblioteca vazia: quem se enche é o livro que já estava na tela, e as palavras dão lugar ao andamento. */
function firstBook(onStop) {
  const box = document.querySelector('.welcome'), book = box?.querySelector('.phantom');
  if (!book) return progress(onStop);
  const bar = h('progress', { max: '1', value: '0', 'aria-label': 'Preparo do livro' }), label = h('p', { role: 'status' }, 'Abrindo o arquivo');
  const doing = h('div', { class: 'doing' }, label, bar, stopButton(onStop));
  box.classList.remove('enter'); box.classList.add('busy'); box.append(doing);
  for (const el of box.querySelectorAll('.words, .pillars, .first-book')) el.inert = true;
  return {
    set: (text, value) => { label.textContent = text; bar.value = value; book.style.setProperty('--done', value); },
    close: () => { box.classList.remove('busy'); book.style.removeProperty('--done'); doing.remove(); for (const el of box.querySelectorAll('[inert]')) el.inert = false; },
  };
}
/** Da tela inicial para a biblioteca: o livro translúcido ganha a capa e vai para o lugar dele na estante. */
async function arrive(id) {
  const book = document.querySelector('.welcome .phantom');
  if (!book || inRoom() || still.matches || !document.startViewTransition || document.hidden) { await home(); return welcomed(id); }
  const src = id && await Promise.race([covers.load(id, true), new Promise((ok) => setTimeout(ok, 600))]).catch(() => null);
  if (src) {
    const img = h('img', { src, alt: '' });
    await Promise.race([img.decode().catch(() => {}), new Promise((ok) => setTimeout(ok, 400))]);
    book.querySelector('.front').append(img);
    book.classList.add('real');
    await new Promise((ok) => setTimeout(ok, 520));
  }
  const front = book.querySelector('.front');
  if (id) front.style.viewTransitionName = `livro-${id}`;
  document.documentElement.classList.add('arriving');
  let there;
  const t = document.startViewTransition(async () => {
    await home();
    there = id && app.querySelector(`.shelves [data-id="${id}"]`);
    there = there?.querySelector('.volume') || there;
    if (!there) return;
    there.style.viewTransitionName = `livro-${id}`;
    for (let k = 0; k < 20 && !there.querySelector('img')?.complete; k++) await new Promise((ok) => setTimeout(ok, 16)); // a capa vem do banco
  });
  t.ready.catch(() => {});
  await t.finished.catch(() => {});
  document.documentElement.classList.remove('arriving');
  if (there) there.style.viewTransitionName = '';
  welcomed(id);
}
/** Quem usa teclado ou leitor de tela continua no livro que acabou de chegar. */
function welcomed(id) {
  const el = id && app.querySelector(`.shelves [data-id="${id}"]`);
  (el?.matches('a, button, [tabindex]') ? el : el?.querySelector('a, button'))?.focus({ preventScroll: true });
}

// Documentos preparados por uma versão antiga são refeitos; notas e posição
// são reencontradas pelo texto.
async function upgrade(doc, file, old, notes) {
  const wait = progress();
  try {
    const { pdf, close } = await openBook(doc, file);
    try {
      const { blocks } = await extract(pdf, (n, total) => wait.set(`Atualizando a página ${n} de ${total}`, n / total));
      const text = { id: doc.id, blocks, format: FORMAT };
      const same = old.length === blocks.length && old.every((b, k) => b.text === blocks[k].text); // o mesmo texto: tudo fica onde estava
      const map = same ? { part: (p) => [p], point: (i, off = 0) => ({ i: Math.max(0, i), off }) } : remapper(old, blocks), marks = notes.filter((n) => n.parts);
      const moved = marks.map((n) => ({ ...n, parts: n.parts.flatMap(map.part) })).filter((n) => n.parts.length);
      const at = map.point(Math.min(doc.pos || 0, old.length - 1), doc.off || 0);
      const next = { ...doc, pages: pdf.numPages, folios: await foliosOf(pdf), page: Math.min(doc.page || 1, pdf.numPages), pos: at.i, off: at.off };
      await db.replaceText(next, text, moved);
      Object.assign(doc, next);
      for (const n of moved) Object.assign(marks.find((m) => m.id === n.id), n);
      return text;
    } finally { close(); }
  } finally { wait.close(); }
}

// O texto guardado se perdeu, mas o PDF está aqui: prepara de novo.
async function prepare(doc, file) {
  const wait = progress();
  try {
    const { pdf, close } = await openBook(doc, file);
    try {
      const { blocks } = await extract(pdf, (n, total) => wait.set(`Preparando a página ${n} de ${total}`, n / total));
      const text = { id: doc.id, blocks, format: FORMAT };
      await db.put('texts', text);
      return text;
    } finally { close(); }
  } finally { wait.close(); }
}

const damaged = () => new DOMException('Não é um PDF', 'InvalidPDFException');
/** Guarda um PDF na biblioteca. Com `handle`, só o vínculo com o arquivo original entra; sem ele, uma cópia. */
async function importFile(file, status, { shelf = '', handle, signal } = {}) {
  if (!(await looksLikePdf(file))) throw damaged();
  // O mesmo arquivo sempre gera o mesmo id, com qualquer nome: um repetido não entra duas vezes.
  const id = await vault.fingerprint(file);
  signal?.throwIfAborted();
  const keepFile = async () => {
    if (handle) return vault.linkCard(id, file, handle);
    if (!(await vault.fits(file.size))) throw new DOMException('Sem espaço', 'QuotaExceededError');
    return vault.save(id, file);
  };
  if (await db.get('docs', id)) {
    // Já está na estante. Se o PDF se perdeu, ou só havia um vínculo e agora se quer uma cópia, ele entra aqui, com notas e página no lugar.
    const got = await vault.read(id);
    if (!got || (got.where === 'link' && !handle)) await vault.working(async () => db.put('files', await keepFile()));
    return id;
  }
  const { pdf, password, keep, close } = await openPdf(file, undefined, { remember: true });
  if (password !== undefined) secrets.set(id, password);
  try {
    const { blocks, lang } = await extract(pdf, (n, total) => status(`Preparando a página ${n} de ${total}`, n / total), signal);
    const details = await detailsOf(pdf, file.name, blocks), folios = await foliosOf(pdf), cover = await coverOf(pdf), colours = cover ? await dyeOf(cover) : {};
    signal?.throwIfAborted();
    // Primeiro o arquivo, depois as fichas, todas juntas. Interrompido no meio, sobra um arquivo solto, que vault.tidyUp recolhe.
    await vault.working(async () => {
      const card = await keepFile();
      try {
        const ratio = await covers.save(id, cover).catch((e) => {
          if (e?.name === 'QuotaExceededError') throw e;
          return 0; // sem capa guardada, o livro entra com capa de tecido
        });
        await db.addDocument({
          id, lang, pages: pdf.numPages, ...(password !== undefined && { locked: true }), ...(keep && { password }),
          shelf, ...details, folios, ...colours, ratio: ratio || undefined,
          added: Date.now(), opened: Date.now(), pos: 0, pct: 0,
        }, card, { id, blocks, format: FORMAT });
      } catch (e) { await vault.removeBook(id).catch(() => {}); throw e; }
    });
  } finally { close(); }
  if (!DEMO) navigator.storage?.persist?.().catch(() => {});
  return id;
}

/* ---------- sessão privada: só na memória ---------- */

let session = null;
async function openPrivate(file) {
  if (DEMO) return notHere();
  if (opening) return;
  opening = true;
  const stop = new AbortController(), wait = progress(() => stop.abort());
  try {
    if (!(await looksLikePdf(file))) throw damaged();
    const { pdf, password, close } = await openPdf(file);
    try {
      const { blocks, lang } = await extract(pdf, (n, total) => wait.set(`Preparando a página ${n} de ${total}`, n / total), stop.signal);
      const doc = { id: db.privateId(), private: true, lang, password, pages: pdf.numPages, folios: await foliosOf(pdf), ...(await detailsOf(pdf, file.name, blocks)), pos: 0, pct: 0, opened: Date.now() };
      await db.put('docs', doc);
      session = { doc, file, blocks };
    } finally { close(); }
    location.hash = '#/privada'; // o endereço não identifica o livro
  } catch (e) { failed(e, file); } finally { wait.close(); opening = false; }
}
/** Solta tudo o que a sessão usava. O PDF, com o ajudante do pdf.js, é fechado pelo leitor. */
function endSession() {
  session = null;
  db.forget();
  pdfKit().then((kit) => kit.restHelper());
}
function failed(e, file) {
  if (e?.name === 'AbortError') return;
  console.error(e?.name);
  toast(e?.name === 'QuotaExceededError' ? FULL : e?.name === 'InvalidPDFException' ? `“${file.name}” está danificado ou não é um PDF.` : `Não foi possível abrir “${file.name}”.`);
}

const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** Recebe [{ file, shelf }]. Um só arquivo abre direto; vários são guardados enquanto a pessoa usa a biblioteca. */
let opening = false;
async function openFiles(entries, fromFolder = false) {
  if (DEMO) return notHere();
  const list = entries.filter((x) => isPdf(x.file));
  if (!list.length) return toast(fromFolder ? 'Não há PDFs nessa pasta.' : 'Este arquivo não é um PDF. Escolha um arquivo que termine em .pdf.');
  if (list.length > 1 || queue.running) return queue.add(list);
  if (opening) return;
  opening = true;
  const first = !(await db.keys('docs')).length, stop = new AbortController(), wait = (first ? firstBook : progress)(() => stop.abort()), { file, shelf, handle } = list[0];
  try {
    const id = await importFile(file, wait.set, { shelf, handle, signal: stop.signal });
    // O primeiro livro inaugura a estante; os outros abrem direto na leitura.
    if (first && library) { await arrive(id); toast('Seu primeiro livro está na estante.'); } else location.hash = `#/ler/${id}`;
  } catch (e) {
    failed(e, file);
    refresh();
  } finally { wait.close(); opening = false; }
}
const FULL = 'Falta espaço no navegador. Remova alguns livros da estante e tente de novo.';

/* ---------- vários arquivos: em segundo plano ---------- */

const queue = {
  running: false, list: [], total: 0,
  add(list) {
    this.list.push(...list);
    this.total += list.length;
    if (location.hash.startsWith('#/ler/')) location.hash = '#/';
    if (!this.running) this.run().catch(console.error);
  },
  async run() {
    this.running = true;
    const bar = h('progress', { max: '1', value: '0', 'aria-label': 'Livros guardados' }), label = h('b', { role: 'status' }), name = h('span');
    const box = h('div', { class: 'importing' }, h('div', {}, label, name, bar), h('button', { onclick: () => { stopped = true; box.querySelector('button').disabled = true; } }, 'Parar'));
    const known = new Set(await db.keys('docs')), failed = [];
    let done = 0, added = 0, old = 0, stopped = false, full = false, drawn = 0;
    document.body.append(box);
    const leaving = (e) => e.preventDefault(); // fechar a aba no meio deixaria livros de fora
    addEventListener('beforeunload', leaving);
    while (this.list.length && !stopped && !full) {
      const { file, shelf, handle } = this.list.shift();
      label.textContent = `Guardando ${done + 1} de ${this.total}`;
      name.textContent = file.name;
      try {
        const id = await importFile(file, (_, value) => { bar.value = (done + value) / this.total; }, { shelf, handle });
        if (known.has(id)) old++; else { known.add(id); added++; }
      } catch (e) {
        console.error(e?.name);
        failed.push(file.name);
        full = e?.name === 'QuotaExceededError';
      }
      done++;
      // Os livros aparecem na estante à medida que chegam, sem redesenhar a cada um.
      if (performance.now() - drawn > 1500) { await refresh(); drawn = performance.now(); }
    }
    removeEventListener('beforeunload', leaving);
    box.remove();
    const left = this.list.length;
    Object.assign(this, { running: false, list: [], total: 0 });
    await refresh();
    if (full) return toast(FULL);
    toast([`${added} ${added === 1 ? 'livro adicionado' : 'livros adicionados'}`, old && `${old} já ${old === 1 ? 'estava' : 'estavam'} na estante`, left && `${left} não ${left === 1 ? 'foi guardado' : 'foram guardados'}`,
      failed.length && `não abriram: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ` e mais ${failed.length - 3}` : ''}`].filter(Boolean).join('; '));
  },
};

// O navegador pode apagar arquivos quando falta espaço. O livro continua na estante e pede o PDF de volta.
let awaited = null;
async function recover(doc, linked) {
  const yes = await ask({
    title: linked ? `O arquivo de “${doc.title}” não está mais onde estava` : `O arquivo de “${doc.title}” não está mais neste navegador`,
    text: `Suas anotações e a página em que você parou continuam guardadas. ${linked ? 'O original foi movido, renomeado ou apagado. Escolha o mesmo PDF e uma cópia dele fica guardada aqui.' : 'Escolha o mesmo PDF para voltar a ler.'}`,
    ok: 'Escolher o arquivo',
  });
  if (yes) { awaited = doc; choose(); }
}
/** O navegador esquece a autorização de ler um arquivo vinculado e só a renova com um clique. */
async function askAccess(doc, handle) {
  const yes = await ask({ title: 'O navegador precisa da sua autorização', text: `“${doc.title}” está vinculado a um arquivo do seu computador. O navegador vai perguntar se o ${NAME} pode ler esse arquivo de novo.`, ok: 'Continuar' });
  if (!yes) return;
  const answer = await handle.requestPermission({ mode: 'read' }).catch(() => 'denied');
  if (answer === 'granted') location.hash = `#/ler/${doc.id}`; else toast('Sem a autorização, o livro não pode ser aberto. Suas anotações continuam guardadas.');
}

/* ---------- três modos de abrir ---------- */

/** Vincular: o PDF continua onde está; aqui fica só o caminho até ele. */
const canLink = 'showOpenFilePicker' in window;
async function linkFiles() {
  let handles;
  try { handles = await showOpenFilePicker({ multiple: true, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); }
  catch (e) { if (e?.name !== 'AbortError') toast('O navegador não permitiu vincular o arquivo. Use “Guardar na biblioteca”.'); return; }
  openFiles(await Promise.all(handles.map(async (handle) => ({ file: await handle.getFile(), handle, shelf: currentShelf() }))));
}
const privateInput = h('input', { type: 'file', id: 'private', accept: 'application/pdf,.pdf', hidden: true, onchange: () => { const f = privateInput.files[0]; privateInput.value = ''; if (f) openPrivate(f); } });
document.body.append(privateInput);

const loose = (files) => [...files].map((file) => ({ file, shelf: currentShelf() }));
const choose = () => fileInput.click();
fileInput.addEventListener('cancel', () => { awaited = null; });
fileInput.addEventListener('change', async () => {
  const files = [...fileInput.files], doc = awaited;
  awaited = null;
  fileInput.value = '';
  if (doc && files.length === 1 && (await vault.fingerprint(files[0])) !== doc.id) return toast(`Este não é o mesmo arquivo de “${doc.title}”. Nada foi alterado.`, 'Escolher outro', () => { awaited = doc; choose(); });
  openFiles(loose(files));
});

// Numa pasta, cada subpasta vira uma prateleira.
const folderInput = h('input', { type: 'file', id: 'folder', webkitdirectory: true, multiple: true, hidden: true });
document.body.append(folderInput);
const chooseFolder = () => folderInput.click();
folderInput.addEventListener('change', () => {
  openFiles([...folderInput.files].map((file) => ({ file, shelf: file.webkitRelativePath.split('/').at(-2) || '' })), true);
  folderInput.value = '';
});

async function walk(entry, shelf = '') {
  if (entry.isFile) return [{ file: await new Promise((ok, no) => entry.file(ok, no)), shelf }];
  const reader = entry.createReader(), out = [];
  // readEntries devolve no máximo 100 por vez.
  for (;;) {
    const some = await new Promise((ok, no) => reader.readEntries(ok, no));
    if (!some.length) return out;
    for (const e of some) out.push(...(await walk(e, entry.name)));
  }
}

const drop = document.getElementById('drop');
/** Na biblioteca vazia quem responde é o livro da prateleira; no resto do aplicativo, um aviso cobre a tela. */
function hover(over) {
  const box = document.querySelector('.welcome:not(.busy)');
  box?.classList.toggle('near', over);
  drop.hidden = !over || !!box;
}
addEventListener('dragover', (e) => { if (!DEMO && e.dataTransfer?.types.includes('Files')) { e.preventDefault(); hover(true); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) hover(false); });
addEventListener('drop', (e) => { if (!e.dataTransfer?.files.length) return; 
  e.preventDefault();
  hover(false);
  const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.some((x) => x.isDirectory)) return openFiles(loose(e.dataTransfer.files));
  Promise.all(entries.map((x) => walk(x))).then((all) => openFiles(all.flat(), true))
    .catch((err) => { console.error(err); toast('Não foi possível ler essa pasta. Use o botão “Adicionar pasta”.'); });
});

/* ---------- início ---------- */

const tidyDocs = (docs) => { for (const d of docs) if (d.author) d.author = cleanAuthor(d.author); return docs; };
const lacking = (docs, there) => new Set(docs.filter((d) => !there.has(d.id)).map((d) => d.id));
async function shelfData() {
  const [docs, there] = await Promise.all([db.all('docs'), vault.present()]);
  return { docs: tidyDocs(docs), missing: lacking(docs, there) };
}
async function home(back = false) {
  document.title = NAME;
  // A biblioteca aparece com as fichas. Saber se cada PDF ainda está no lugar pode demorar mais e chega depois.
  const files = vault.present(), docs = tidyDocs(await db.all('docs')), soon = await Promise.race([files, new Promise((ok) => setTimeout(ok, 24))]);
  if (location.hash.startsWith('#/ler/')) return;
  closeView();
  const mine = library = renderLibrary(app, { docs, missing: soon ? lacking(docs, soon) : new Set(), back, addFiles: choose, addFolder: chooseFolder, addLink: canLink && linkFiles, addPrivate: () => privateInput.click(), tryDemo: enterDemo, leaveDemo, restock: async () => { (await demoKit()).restock(); location.reload(); }, reload: refresh });
  closeView = () => { library?.close(); library = null; };
  (async () => {
    const missing = lacking(docs, soon || await files);
    if (!soon && missing.size && library === mine) mine.lost(missing);
    await idle();
    if (library !== mine) return;
    readerKit().catch(() => {}); pdfKit().catch(() => {}); // abrir um livro não espera por eles
    fillDetails(docs.filter((d) => !missing.has(d.id))).catch(console.error);
    await slim(docs); await upkeep();
  })().catch(console.error);
}
/** Uma vez por visita: recolhe sobras de operações interrompidas e muda de lugar os PDFs de versões antigas. */
let kept = false;
async function upkeep() {
  if (kept) return;
  kept = true;
  await idle();
  await vault.tidyUp();
  await vault.moveOld(idle);
}
/** Relê os livros sem remontar a tela: posição, busca e seleção ficam como estavam. */
async function refresh() {
  if (!library) return;
  const data = await shelfData();
  if (library && !library.sync(data)) return data.docs.length ? arrive(data.docs[0].id) : home();
}

/* ---------- demonstração ---------- */

const demoKit = () => import('./demo.js');
const notHere = () => toast('Aqui é só a demonstração. Para guardar seus livros, volte à sua biblioteca.', 'Sair da demonstração', leaveDemo);
/** O que foi feito na demonstração some com ela. Nada disto alcança a biblioteca da pessoa: os armazéns são outros. */
async function leaveDemo() {
  closeView(); closeView = () => {}; library = null;
  leaving = true;
  await vault.eraseAll().catch(console.error);
  dropPrefs();
  goHome();
}
let leaving = false;
/** Enche a estante de demonstração. Volta quando já há livros para mostrar; os outros chegam depois, com ela na tela. */
async function stock() {
  const { waiting, bring, BOOKS } = await demoKit(), list = waiting();
  if (!list.length) return;
  const wait = progress(leaveDemo), early = Math.max(0, 3 - (BOOKS.length - list.length));
  const one = (b, status) => bring(b, (file, say) => importFile(file, say), status);
  try {
    for (const [k, b] of list.splice(0, early).entries()) await one(b, (text, value) => { if (!leaving) wait.set(`Arrumando a estante de demonstração`, (k + value) / early); });
  } finally { if (!leaving) wait.close(); }
  (async () => { for (const b of list) { await idle(); if (leaving) return; await one(b, () => {}); if (!leaving) await refresh(); } })()
    .catch((e) => { if (!leaving) { console.error(e?.message); toast('Alguns livros da demonstração não puderam ser baixados.', 'Tentar de novo', () => location.reload()); } });
}

/* ---------- rotas ---------- */

let turn = 0;
async function route() {
  const mine = ++turn, reader = !!document.querySelector('.reader');
  closeView();
  closeView = () => {};
  if (location.hash === '#/privada') {
    if (session) {
      const { openReader } = await readerKit();
      if (mine !== turn || !session) return;
      const { doc, file, blocks } = session, close = openReader(app, { doc, cover: null, blocks, file, notes: [], marks: [], password: doc.password });
      closeView = () => { close(); endSession(); toast('Sessão privada encerrada. Nada foi guardado.'); };
      return;
    }
    history.replaceState(null, '', '#/'); // página recarregada: a sessão já não existe
  }
  const id = location.hash.match(/^#\/ler\/(\w+)/)?.[1], at = +location.hash.match(/\/p\/(\d+)$/)?.[1] || 0;
  const doc = id && (await db.get('docs', id));
  if (mine !== turn) return;
  if (!doc) return home(reader);
  const kit = readerKit(); // vem junto com o texto e as notas
  kit.catch(() => {});
  const marks = await db.marksOf(id);
  delete doc.marks; // já viraram registros; a ficha gravada pelo leitor não pode trazê-los de volta
  let [text, stored, notes] = await Promise.all([db.get('texts', id), vault.read(id), db.notesOf(id)]);
  if (!stored?.file) {
    const linked = (await db.get('files', id))?.where === 'link';
    history.replaceState(null, '', '#/');
    await home(reader);
    return stored?.ask ? askAccess(doc, stored.ask) : recover(doc, linked);
  }
  if (stored.changed) {
    const { file } = stored, same = (await vault.fingerprint(file)) === id;
    if (!same && !(await looksLikePdf(file))) { history.replaceState(null, '', '#/'); await home(reader); return recover(doc, true); }
    // O original foi editado: o texto é refeito e as notas são reencontradas nele.
    if (!same && text) { text = await upgrade(doc, file, text.blocks, notes); toast('O arquivo original mudou. Suas anotações foram reposicionadas no texto novo.'); }
    await db.change('files', id, (c) => { c.size = file.size; c.modified = file.lastModified; });
  }
  if (!text) text = await prepare(doc, stored.file);
  if (text.format !== FORMAT) text = await upgrade(doc, stored.file, text.blocks, notes);
  if (mine !== turn) return;
  const cover = doc.cover || await Promise.race([covers.load(id, true), new Promise((ok) => setTimeout(ok, 400))]).catch(() => null); // só dá cor à encadernação
  if (mine !== turn) return;
  // O endereço com página vale só para entrar: recarregar volta para onde a leitura parou.
  if (at) history.replaceState(null, '', `#/ler/${id}`);
  const { openReader } = await kit;
  if (mine !== turn) return;
  closeView = openReader(app, { doc, cover, blocks: text.blocks, file: stored.file, notes, marks, at, password: secretOf(doc), onOpen: (got) => unlocked(doc, got) });
  db.readToday(id).catch(() => {});
}
const lead = () => route().catch((e) => { console.error(e?.name, e?.message); toast('Não foi possível abrir este livro.'); if (location.hash !== '#/') location.hash = '#/'; });
addEventListener('hashchange', lead);
addEventListener('wellread:blocked', () => toast('Feche as outras abas do Wellread para concluir a atualização.', '', null, 0));
addEventListener('wellread:outdated', () => toast('O Wellread foi atualizado em outra aba. Recarregue esta para continuar.', 'Recarregar', () => location.reload(), 0));
stayOffline();
const noDemo = (e) => {
  if (leaving) return;
  console.error(e?.message);
  app.replaceChildren(h('main', { class: 'blocked' }, h('h1', {}, 'A demonstração não pôde ser carregada'), h('p', {}, 'Os livros de exemplo são baixados na primeira visita, e isso precisa de internet. Sua biblioteca não foi alterada.'),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => location.reload() }, 'Tentar de novo'), h('button', { onclick: leaveDemo }, 'Voltar para a minha biblioteca'))));
  return true;
};
(async () => { if (DEMO && await stock().then(() => false, noDemo)) return; await route(); })().catch((e) => {
  console.error(e?.name, e?.message);
  app.replaceChildren(h('main', { class: 'blocked' }, h('h1', {}, 'O navegador bloqueou o armazenamento'),
    h('p', {}, `${NAME} guarda os PDFs dentro do navegador. Saia da janela anônima ou libere o armazenamento para este site e recarregue a página.`)));
});
