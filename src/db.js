// Fichas, textos, notas e histórico, no IndexedDB. Os PDFs ficam em vault.js. Nada é enviado para fora.
import { markId } from './catalog.js';
import { own } from './place.js';

/* Cada degrau leva o banco de uma versão à seguinte. Nunca mude um degrau publicado: acrescente outro no fim. */
const STEPS = [
  (db) => {
    db.createObjectStore('docs', { keyPath: 'id' });   // título, progresso, prateleira, favorito
    db.createObjectStore('files', { keyPath: 'id' });  // onde está o PDF (vault.js); até a versão 1, o próprio PDF
    db.createObjectStore('texts', { keyPath: 'id' });  // blocos extraídos
    db.createObjectStore('notes', { keyPath: 'id' }).createIndex('doc', 'doc');
  },
  (db) => { db.createObjectStore('history', { keyPath: 'id' }).createIndex('doc', 'doc'); }, // um registro por livro e dia de leitura
];

const open = new Promise((resolve, reject) => {
  // O banco guarda o nome antigo do aplicativo. É só um endereço: trocá-lo faria a biblioteca parecer vazia.
  const req = indexedDB.open(own('clareia'), STEPS.length);
  req.onupgradeneeded = (e) => { for (const step of STEPS.slice(e.oldVersion)) step(req.result, req.transaction); };
  req.onblocked = () => dispatchEvent(new Event('wellread:blocked')); // outra aba ainda usa a versão antiga
  req.onsuccess = () => {
    // Uma versão mais nova quer atualizar o banco: esta aba sai do caminho.
    req.result.onversionchange = () => { req.result.close(); dispatchEvent(new Event('wellread:outdated')); };
    resolve(req.result);
  };
  req.onerror = () => reject(req.error);
});

/* ---------- sessão privada ----------
   Tudo o que pertence a um livro com id “privada…” fica neste mapa e nunca chega ao disco.
   A barreira mora aqui, por onde toda gravação passa, e não em cada tela. */
const PRIVATE = 'privada', veil = new Map();
export const isPrivate = (id) => `${id}`.startsWith(PRIVATE);
export const privateId = () => PRIVATE + crypto.randomUUID().replaceAll('-', '');
export const forget = () => veil.clear();
const owner = (store, value) => (store === 'notes' || store === 'history' ? value.doc : value.id);
const cell = (store, id) => `${store}|${id}`;
const hidden = (store, doc) => [...veil].filter(([k, v]) => k.startsWith(`${store}|`) && v.doc === doc).map(([, v]) => v);

async function run(stores, mode, work) {
  const db = await open;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const req = work(tx);
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new DOMException('O navegador recusou a gravação', 'UnknownError')); // o Safari às vezes não diz o motivo
  });
}

export const get = async (store, id) => (isPrivate(id) ? veil.get(cell(store, id)) : run([store], 'readonly', (t) => t.objectStore(store).get(id)));
export const all = (store) => run([store], 'readonly', (t) => t.objectStore(store).getAll());
export const put = async (store, value) => {
  if (isPrivate(owner(store, value))) { veil.set(cell(store, value.id), value); return undefined; }
  return run([store], 'readwrite', (t) => t.objectStore(store).put(value));
};
export const keys = (store) => run([store], 'readonly', (t) => t.objectStore(store).getAllKeys());
/** Altera um registro lendo e gravando na mesma transação. Devolve false se ele não existe mais. */
export async function change(store, id, edit) {
  if (isPrivate(id)) { const value = veil.get(cell(store, id)); if (value) edit(value); return !!value; }
  let found = false;
  await run([store], 'readwrite', (t) => {
    const s = t.objectStore(store);
    s.get(id).onsuccess = (e) => { const value = e.target.result; if (value) { found = true; edit(value); s.put(value); } };
  });
  return found;
}
/* Marcadores moram junto das notas, com `kind: 'mark'` e um id que começa por “fita”. */
const isMark = (key) => `${key}`.startsWith('fita:');
const keysOf = async (doc) => (isPrivate(doc) ? hidden('notes', doc).map((n) => n.id) : run(['notes'], 'readonly', (t) => t.objectStore('notes').index('doc').getAllKeys(doc)));
export const notesCount = async (doc) => (await keysOf(doc)).filter((k) => !isMark(k)).length;
export const marksCount = async (doc) => (await keysOf(doc)).filter(isMark).length + ((await get('docs', doc))?.marks?.length || 0);
/** Marcadores do livro. Versões antigas guardavam só números de página na ficha: viram registros aqui, uma vez,
    na mesma transação que os tira de lá. Como a data não era guardada, eles ficam sem data. */
export async function marksOf(doc) {
  if (isPrivate(doc)) return hidden('notes', doc).filter((n) => n.kind === 'mark');
  await run(['docs', 'notes'], 'readwrite', (t) => {
    const docs = t.objectStore('docs'), notes = t.objectStore('notes');
    docs.get(doc).onsuccess = (e) => {
      const d = e.target.result;
      if (!d?.marks) return;
      for (const page of new Set(d.marks)) {
        if (!Number.isInteger(page) || page < 1) continue;
        const id = markId(doc, page);
        notes.get(id).onsuccess = (x) => { if (!x.target.result) notes.put({ id, doc, kind: 'mark', page, label: '', name: '', chapter: '', created: null, updated: null }); };
      }
      delete d.marks;
      docs.put(d);
    };
  });
  return (await notesOf(doc)).filter((n) => n.kind === 'mark');
}
export const del = async (store, id) => (veil.delete(cell(store, id)) ? undefined : run([store], 'readwrite', (t) => t.objectStore(store).delete(id)));
export const notesOf = async (doc) => (isPrivate(doc) ? hidden('notes', doc) : run(['notes'], 'readonly', (t) => t.objectStore('notes').index('doc').getAll(doc)));

/** Fichas dos arquivos, sem carregar nenhum PDF. `blob`: ainda está dentro do banco. */
export async function fileCards() {
  const out = [];
  await run(['files'], 'readonly', (t) => {
    t.objectStore('files').openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (!c) return;
      const { file, where, size, id, name } = c.value;
      out.push({ id, name: name || file?.name || '', where: where || 'idb', size: size ?? file?.size ?? 0, blob: !!file });
      c.continue();
    };
  });
  return out;
}

/** A janela anônima do Safari não guarda arquivos no banco, só bytes. Descobre isso uma vez, com um arquivo de mentira. */
let blobs;
export const keepsBlobs = () => (blobs ??= run(['files'], 'readwrite', (t) => { const s = t.objectStore('files'); s.put({ id: 'prova', file: new Blob(['x']) }); s.delete('prova'); }).then(() => true, () => false));

/** `card`: a ficha feita por vault.js. Livro, arquivo e texto entram juntos ou não entram. */
export const addDocument = (doc, card, text) =>
  run(['docs', 'files', 'texts'], 'readwrite', (t) => {
    t.objectStore('docs').put(doc);
    t.objectStore('files').put(card);
    t.objectStore('texts').put(text);
  });

/** Um dia de leitura. */
export function readToday(doc) {
  const now = new Date(), day = `${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, '0')}-${`${now.getDate()}`.padStart(2, '0')}`;
  return put('history', { id: `${doc}:${day}`, doc, day, at: +now });
}
export const daysOf = async (doc) => run(['history'], 'readonly', (t) => t.objectStore('history').index('doc').count(doc));

/** Texto refeito: documento, blocos e notas mudam juntos ou não mudam. */
export const replaceText = (doc, text, notes) =>
  run(['docs', 'texts', 'notes'], 'readwrite', (t) => {
    t.objectStore('docs').put(doc);
    t.objectStore('texts').put(text);
    for (const n of notes) t.objectStore('notes').put(n);
  });

/** Apaga ficha, texto, notas, marcadores e histórico de um livro, de uma vez. O arquivo e a capa são de vault.js. */
export const removeDocument = (id) =>
  run(['docs', 'files', 'texts', 'notes', 'history'], 'readwrite', (t) => {
    for (const s of ['docs', 'files', 'texts']) t.objectStore(s).delete(id);
    for (const s of ['notes', 'history']) t.objectStore(s).index('doc').openKeyCursor(id).onsuccess = (e) => { const c = e.target.result; if (c) { t.objectStore(s).delete(c.primaryKey); c.continue(); } };
  });

/** Grava só o que ainda não existe, numa transação por livro: usado ao restaurar um backup. */
export const addMissing = (groups) =>
  run(Object.keys(groups), 'readwrite', (t) => {
    for (const [name, list] of Object.entries(groups)) {
      const s = t.objectStore(name);
      for (const x of list) s.getKey(x.id).onsuccess = (e) => { if (e.target.result === undefined) s.put(x); };
    }
  });

export const eraseAll = () => { const every = ['docs', 'files', 'texts', 'notes', 'history']; return run(every, 'readwrite', (t) => { for (const s of every) t.objectStore(s).clear(); }); };
