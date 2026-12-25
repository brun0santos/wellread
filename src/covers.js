// As capas moram num armazém só delas: a biblioteca lê as fichas dos livros sem carregar imagem nenhuma,
// e cada capa vem quando seu livro chega perto da tela. Um banco à parte não mexe no banco principal.
import { keepsBlobs } from './db.js';
import { own } from './place.js';

const SMALL = 240; // largura da miniatura, em px
const KEEP = 500; // endereços de imagem mantidos na memória

const open = new Promise((resolve, reject) => {
  const req = indexedDB.open(own('clareia-capas'), 1); // nome antigo mantido, como em db.js
  req.onupgradeneeded = () => req.result.createObjectStore('capas', { keyPath: 'id' }); // { id, full, small } ou { id, none }
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
open.catch(() => {}); // quem usa trata; sem armazém, os livros ficam com capa de tecido
const run = async (mode, work) => {
  const db = await open;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('capas', mode), req = work(tx.objectStore('capas'));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new DOMException('O navegador recusou a gravação', 'UnknownError'));
  });
};

/* ---------- foto da estante ----------
   A última imagem da sala pronta, para a página abrir já com ela enquanto o 3D é montado. `sign` diz de que estante, tamanho e luz ela é. */
const SLOTS = ['cena|abre', 'cena|volta']; // como a página abre; e o último livro escolhido, para a volta da leitura
export async function photo(first, sign) {
  const r = await run('readonly', (s) => s.get(SLOTS[first ? 0 : 1]));
  return r?.sign === sign ? createImageBitmap(image(r.photo)) : null;
}
export async function savePhoto(first, sign, blob) {
  const photo = (await keepsBlobs()) ? blob : await blob.arrayBuffer();
  await run('readwrite', (s) => s.put({ id: SLOTS[first ? 0 : 1], sign, photo }));
}

export const remove = (id) => { for (const big of [true, false]) drop(`${id}|${big}`); return run('readwrite', (s) => { for (const slot of SLOTS) s.delete(slot); return s.delete(id); }); }; // a foto da estante mostra o livro: sai junto

export const ids = async () => (await run('readonly', (s) => s.getAllKeys())).filter((id) => !SLOTS.includes(id));
const image = (x) => (!x || x instanceof Blob ? x : new Blob([x], { type: 'image/jpeg' })); // guardada como bytes quando o navegador não aceita arquivos
export const raw = async (id) => { const r = await run('readonly', (s) => s.get(id)); return r && { ...r, full: image(r.full), small: image(r.small) }; };
export const eraseAll = () => { for (const key of [...urls.keys()]) drop(key); return run('readwrite', (s) => s.clear()); };

/** Guarda a capa e sua miniatura. Devolve a proporção, ou 0 quando não há imagem. */
export async function save(id, blob) {
  if (!blob) { await run('readwrite', (s) => s.put({ id, none: true })); return 0; }
  const picture = await createImageBitmap(blob), k = Math.min(1, SMALL / picture.width);
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(picture.width * k), height: Math.max(1, Math.round(picture.height * k)) });
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const small = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.86));
  const ratio = picture.height / picture.width;
  picture.close();
  let pair = [blob, small || blob];
  if (!(await keepsBlobs())) pair = await Promise.all(pair.map((x) => x.arrayBuffer()));
  await run('readwrite', (s) => s.put({ id, full: pair[0], small: pair[1] }));
  return Math.min(2, Math.max(0.5, ratio));
}

/* ---------- endereços: os usados há mais tempo saem primeiro ---------- */
const urls = new Map();
function drop(key) { const url = urls.get(key); if (url) { URL.revokeObjectURL(url); urls.delete(key); } }
function keep(key, blob) {
  drop(key);
  urls.set(key, URL.createObjectURL(blob));
  if (urls.size > KEEP) drop(urls.keys().next().value);
  return urls.get(key);
}
/** Endereço já em mãos, ou null. */
export function ready(id, big) {
  const key = `${id}|${big}`, url = urls.get(key);
  if (url) { urls.delete(key); urls.set(key, url); }
  return url || null;
}

let wanted = [], timer = 0;
/** Busca a capa. Pedidos do mesmo instante viram uma leitura só; os de quem já saiu da tela são esquecidos. */
export const load = (id, big, alive = () => true) => new Promise((ok) => {
  wanted.push({ id, big, alive, ok });
  timer ||= setTimeout(flush, 0);
});
async function flush() {
  const list = wanted.filter((w) => w.alive());
  wanted = []; timer = 0;
  if (!list.length) return;
  const found = new Map();
  try { await run('readonly', (s) => { for (const { id } of list) if (!found.has(id)) { found.set(id, null); s.get(id).onsuccess = (e) => found.set(id, e.target.result); } }); } catch { /* sem armazém: segue sem imagem */ }
  for (const w of list) {
    const rec = found.get(w.id);
    if (rec?.full) w.ok(ready(w.id, w.big) || keep(`${w.id}|${w.big}`, image(w.big ? rec.full : rec.small)));
    else if (rec?.none) w.ok(null);
    else lost.push(w);
  }
  if (!mending) mend();
}

/* ---------- capas que faltam são refeitas do PDF, uma por vez ---------- */
const lost = [];
let mending = false, source = null, told = null;
/** `fn(id)` devolve a imagem, null se o PDF não desenha ou undefined se não há arquivo; `done(id, ratio)` avisa quando fica pronta. */
export const makeFrom = (fn, done) => { source = fn; told = done; };
async function mend() {
  mending = true;
  while (lost.length) {
    const w = lost.pop(); // a mais recente é a que a pessoa está vendo
    if (!w.alive()) continue;
    let url = ready(w.id, w.big);
    if (!url) {
      try {
        const blob = source && await source(w.id);
        if (blob !== undefined) { const ratio = await save(w.id, blob); if (blob) { url = keep(`${w.id}|${w.big}`, blob); told?.(w.id, ratio); } }
      } catch (e) { console.warn(e); }
    }
    w.ok(url);
  }
  mending = false;
}
