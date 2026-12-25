// Onde ficam os PDFs. Três lugares possíveis, sempre neste aparelho:
//   opfs  espaço privado do navegador (o normal)
//   idb   dentro do IndexedDB, quando o navegador não tem OPFS
//   link  o arquivo original da pessoa, sem cópia
// A ficha de cada arquivo mora no armazém `files`; gravar o arquivo vem antes da ficha e apagar vem depois.
// Assim uma operação interrompida deixa, no pior caso, um arquivo sem ficha, que `tidyUp` recolhe.
import * as db from './db.js';
import * as covers from './covers.js';
import { own } from './place.js';

const FOLDER = own('wellread-livros');
const nameOf = (id) => `${id}.pdf`;

/* ---------- ajudante ---------- */

let worker = null, asked = 0;
const waiting = new Map();
function job(name, data) {
  if (!worker) {
    worker = new Worker(new URL('./vault.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, value, error } }) => {
      const w = waiting.get(id);
      waiting.delete(id);
      if (error) w.no(new DOMException(error.message, error.name)); else w.ok(value);
    };
    worker.onerror = (e) => { worker = null; for (const w of waiting.values()) w.no(new Error(e.message || 'ajudante indisponível')); waiting.clear(); };
  }
  return new Promise((ok, no) => { const id = ++asked; waiting.set(id, { ok, no }); worker.postMessage({ ...data, id, job: name }); });
}
/** Identidade do conteúdo: o mesmo PDF tem o mesmo id, com qualquer nome. */
export const fingerprint = (file) => job('id', { file });
export const checksum = (file) => job('crc', { file });

/* ---------- OPFS ---------- */

let folder; // promessa da pasta, ou de null quando o navegador não oferece
const shelf = () => (folder ??= (async () => {
  if (!navigator.storage?.getDirectory || typeof FileSystemFileHandle === 'undefined') return null;
  try { return await (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create: true }); }
  catch (e) { console.warn('OPFS indisponível; os livros ficam no IndexedDB.', e?.name); return null; }
})());
export const usesOpfs = async () => !!(await shelf());
async function listed() {
  const dir = await shelf(), names = new Set();
  if (dir) for await (const name of dir.keys()) names.add(name);
  return names;
}

// Importar e recolher não podem acontecer juntos, nem em abas diferentes.
const LOCK = own('wellread-arquivos');
export async function working(fn) {
  if (!navigator.locks) return fn();
  let out; // a falha sai por aqui, e não pela trava: alguns navegadores a dariam por não tratada
  await navigator.locks.request(LOCK, { mode: 'shared' }, async () => { try { out = { value: await fn() }; } catch (error) { out = { error }; } });
  if ('error' in out) throw out.error;
  return out.value;
}

/* ---------- guardar, ler, apagar ---------- */

/** Guarda uma cópia e devolve a ficha dela. A ficha só entra no banco por quem chamou. */
export async function save(id, file, name = file.name || '') {
  const card = { id, name, size: file.size, type: 'application/pdf' };
  if (await shelf()) {
    try { await job('write', { folder: FOLDER, name: nameOf(id), file }); return { ...card, where: 'opfs' }; }
    catch (e) { if (e?.name === 'QuotaExceededError') throw e; console.warn('O livro vai para o IndexedDB.', e?.name); }
  }
  return { ...card, where: 'idb', ...((await db.keepsBlobs()) ? { file: file.slice(0, file.size, 'application/pdf') } : { bytes: await file.arrayBuffer() }) };
}
export const linkCard = (id, file, handle) => ({ id, name: file.name, size: file.size, modified: file.lastModified, where: 'link', handle });

/** O que há do livro: { file, name, where, changed? }, { ask: handle } quando falta autorização, ou null. Nunca pede nada à pessoa. */
export async function read(id) {
  const card = await db.get('files', id);
  if (!card) return null;
  const name = card.name || card.file?.name || '';
  if (card.file || card.bytes) return { file: card.file || new Blob([card.bytes], { type: 'application/pdf' }), name, where: 'idb' };
  try {
    if (card.where === 'link') {
      if ((await card.handle.queryPermission({ mode: 'read' })) !== 'granted') return { ask: card.handle, name, where: 'link' };
      const file = await card.handle.getFile();
      return { file, name, where: 'link', changed: file.size !== card.size || file.lastModified !== card.modified };
    }
    const file = await (await (await shelf()).getFileHandle(nameOf(id))).getFile();
    return file.size === card.size ? { file, name, where: 'opfs' } : null;
  } catch (e) { console.warn('Arquivo indisponível', e?.name); return null; }
}

/** Ids dos livros cujo arquivo pode ser aberto. */
export async function present() {
  const [cards, names] = await Promise.all([db.fileCards(), listed()]);
  return new Set(cards.filter((c) => c.where !== 'opfs' || names.has(nameOf(c.id))).map((c) => c.id));
}

/** Apaga tudo o que existe de um livro neste navegador. */
export async function removeBook(id) {
  await db.removeDocument(id);
  await dropFile(id);
  await covers.remove(id).catch(() => {});
}
/** Apaga só a cópia em OPFS. */
export const dropFile = async (id) => (await shelf())?.removeEntry(nameOf(id)).catch((e) => { if (e.name !== 'NotFoundError') console.warn(e); });

/* ---------- conferência ---------- */

/** Recolhe sobras de operações interrompidas. Não roda se outra aba estiver importando. Devolve quantas sobras saíram. */
export async function tidyUp() {
  const work = async (lock) => {
    if (lock === null) return 0;
    let n = 0;
    const [cards, names, docs] = await Promise.all([db.fileCards(), listed(), db.keys('docs')]);
    const books = new Set(docs), stored = new Set(cards.filter((c) => c.where === 'opfs' && books.has(c.id)).map((c) => nameOf(c.id)));
    const dir = await shelf();
    for (const name of names) if (!stored.has(name)) { await dir.removeEntry(name).then(() => n++, () => {}); }
    for (const c of cards) if (!books.has(c.id)) { await db.del('files', c.id); n++; }
    for (const id of await covers.ids().catch(() => [])) if (!books.has(id)) { await covers.remove(id); n++; }
    return n;
  };
  return navigator.locks ? navigator.locks.request(LOCK, { ifAvailable: true }, work) : work();
}

/** Leva para o OPFS os PDFs que versões anteriores guardaram no IndexedDB, um por vez. O original só sai do banco
    depois de a cópia ser relida e conferida; se algo falhar, o livro fica onde estava e continua abrindo. */
export async function moveOld(pause) {
  if (!(await usesOpfs())) return 0;
  let n = 0;
  for (const { id, blob } of await db.fileCards()) {
    if (!blob) continue;
    await pause();
    const go = await working(async () => {
      const card = await db.get('files', id);
      if (!card?.file) return true;
      let next;
      try { next = await save(id, card.file, card.name || card.file.name || ''); }
      catch (e) { console.warn('Sem espaço para mover', e?.name); return false; }
      if (next.where !== 'opfs') return false;
      if (await db.change('files', id, (c) => { delete c.file; Object.assign(c, next); })) n++; else await dropFile(id);
      return true;
    });
    if (!go) break;
  }
  return n;
}

/* ---------- espaço ---------- */

export async function space() {
  const [cards, estimate, kept] = await Promise.all([db.fileCards(), navigator.storage?.estimate?.().catch(() => null), navigator.storage?.persisted?.().catch(() => false)]);
  return {
    copies: cards.filter((c) => c.where !== 'link').length, links: cards.filter((c) => c.where === 'link').length,
    library: cards.reduce((sum, c) => sum + (c.where === 'link' ? 0 : c.size || 0), 0),
    used: estimate?.usage ?? null, quota: estimate?.quota ?? null, kept: !!kept, opfs: await usesOpfs(),
  };
}
/** Recusa cedo um arquivo que não vai caber. A estimativa é do navegador e pode errar; sem ela, tenta. */
export async function fits(size) {
  const e = await navigator.storage?.estimate?.().catch(() => null);
  return !e?.quota || size < e.quota - e.usage;
}

/** Apaga a biblioteca inteira. */
export async function eraseAll() {
  await db.eraseAll();
  await covers.eraseAll().catch(() => {});
  const dir = await shelf();
  for (const name of await listed()) await dir.removeEntry(name).catch(() => {});
}
