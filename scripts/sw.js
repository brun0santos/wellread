// Modelo do service worker: vite.config.js preenche a versão e a lista ao gerar dist/sw.js.
// Guarda somente os arquivos do aplicativo. Livros, notas e capas moram no OPFS e no IndexedDB, que este arquivo não toca.
const FILES = __FILES__, CACHE = 'wellread-app-__VERSION__';

// Um servidor pode responder "200, página HTML" a um arquivo que não existe. Guardada no lugar de um script, ela trava a abertura.
const page = (r) => /text\/html/.test(r?.headers.get('content-type') || '');
/** A versão guardada antes desta abre? Se não abre, também não tem como oferecer o botão de atualizar. */
async function broken(name) {
  const old = await caches.open(name), html = await (await old.match('./'))?.text(), src = html?.match(/<script type="module"[^>]* src="([^"]+)"/)?.[1];
  const main = src && await old.match(src);
  return !main || page(main);
}
const olds = async () => (await caches.keys()).filter((name) => name.startsWith('wellread-app-') && name !== CACHE);
let rescue = false;

addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // De pouco em pouco; se um falhar, a versão nova não entra e a atual continua valendo.
  for (let k = 0; k < FILES.length; k += 20) await cache.addAll(FILES.slice(k, k + 20).map((f) => new Request(f, { cache: 'no-cache' })));
  for (const f of FILES) if (f !== './' && page(await cache.match(f))) { await caches.delete(CACHE); throw new Error(`arquivo trocado: ${f}`); }
  for (const name of await olds()) if (await broken(name).catch(() => false)) rescue = true;
  if (rescue) await skipWaiting();
})()));
addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await olds()) await caches.delete(name);
  await clients.claim();
  if (rescue) for (const c of await clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
// A versão nova espera a pessoa aceitar ou fechar as abas.
addEventListener('message', (e) => { if (e.data === 'trocar') skipWaiting(); });
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), key = e.request.mode === 'navigate' ? './' : e.request;
    const kept = await cache.match(key, { ignoreSearch: true });
    return kept && (key === './' || !page(kept)) ? kept : fetch(e.request); // nada novo é guardado aqui
  })());
});
