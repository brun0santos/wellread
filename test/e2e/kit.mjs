// Peças comuns dos testes: PDFs feitos na hora, vigia da rede e leitura do que ficou guardado.
import { test as base, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export { expect };
export const SECRET = 'palavra-secreta-do-livro';
export const pdfFile = (name) => ({ name, mimeType: 'application/pdf', buffer: readFileSync('test/pdfs/relatorio.pdf') });

/** Um PDF pequeno, escrito à mão. `page`: chaves extras da página; `root`: do catálogo; `pad`: bytes de enchimento, para testar tamanho. */
export function makePdf({ text = SECRET, page = '', root = '', info = '', more = [], pad = 0, pages = 1 } = {}) {
  const kids = Array.from({ length: pages }, (_, k) => `${10 + k * 2} 0 R`).join(' ');
  const objects = [[1, `<< /Type /Catalog /Pages 2 0 R ${root} >>`], [2, `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`], [3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'], [4, `<< ${info} >>`], ...more];
  for (let k = 0; k < pages; k++) {
    const draw = `BT /F1 14 Tf 60 700 Td (${text} pagina ${k + 1}, com texto suficiente para formar um paragrafo de verdade.) Tj ET`;
    objects.push([10 + k * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${11 + k * 2} 0 R ${k ? '' : page} >>`], [11 + k * 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`]);
  }
  const parts = [Buffer.from('%PDF-1.7\n')], at = new Map();
  let size = parts[0].length;
  const put = (b) => { parts.push(b); size += b.length; };
  objects.sort((a, b) => a[0] - b[0]);
  for (const [n, body] of objects) { at.set(n, size); put(Buffer.from(`${n} 0 obj\n${body}\nendobj\n`, 'latin1')); }
  const top = Math.max(...at.keys()) + 1;
  if (pad) { at.set(top, size); put(Buffer.from(`${top} 0 obj\n<< /Length ${pad} >>\nstream\n`)); put(Buffer.alloc(pad, 7)); put(Buffer.from('\nendstream\nendobj\n')); }
  const start = size, last = top + (pad ? 1 : 0);
  put(Buffer.from(`xref\n0 ${last}\n0000000000 65535 f \n${Array.from({ length: last - 1 }, (_, i) => (at.has(i + 1) ? `${`${at.get(i + 1)}`.padStart(10, '0')} 00000 n \n` : '0000000000 65535 f \n')).join('')}trailer\n<< /Size ${last} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${start}\n%%EOF`));
  return Buffer.concat(parts);
}
export const file = (name, opts) => ({ name, mimeType: 'application/pdf', buffer: makePdf(opts) });

/** Um PDF de uma página que só abre com `pass` (RC4 de 40 bits, a proteção mais antiga do formato). */
export function lockedPdf(pass, text = SECRET) {
  const md5 = (...b) => createHash('md5').update(Buffer.concat(b)).digest();
  const rc4 = (key, data) => { const s = Uint8Array.from({ length: 256 }, (_, i) => i); for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; } let i = 0, j = 0; return Buffer.from(data.map((v) => { i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; return v ^ s[(s[i] + s[j]) & 255]; })); };
  const PAD = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex'), padded = Buffer.concat([Buffer.from(pass), PAD]).subarray(0, 32), id = Buffer.alloc(16, 7);
  const O = rc4(md5(padded).subarray(0, 5), padded), key = md5(padded, O, Buffer.from([252, 255, 255, 255]), id).subarray(0, 5), U = rc4(key, PAD);
  const draw = rc4(md5(key, Buffer.from([5, 0, 0, 0, 0])).subarray(0, 10), Buffer.from(`BT /F1 14 Tf 60 700 Td (${text}, com texto suficiente para formar um paragrafo.) Tj ET`));
  const parts = [Buffer.from('%PDF-1.4\n')], at = [];
  const put = (n, ...body) => { at[n] = parts.reduce((k, b) => k + b.length, 0); parts.push(Buffer.from(`${n} 0 obj\n`), ...body, Buffer.from('\nendobj\n')); };
  put(1, Buffer.from('<< /Type /Catalog /Pages 2 0 R >>')); put(2, Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  put(3, Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>')); put(4, Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'));
  put(5, Buffer.from(`<< /Length ${draw.length} >>\nstream\n`), draw, Buffer.from('\nendstream')); put(6, Buffer.from(`<< /Filter /Standard /V 1 /R 2 /P -4 /O <${O.toString('hex')}> /U <${U.toString('hex')}> >>`));
  const start = parts.reduce((k, b) => k + b.length, 0);
  parts.push(Buffer.from(`xref\n0 7\n0000000000 65535 f \n${at.slice(1).map((n) => `${`${n}`.padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 7 /Root 1 0 R /Encrypt 6 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>] >>\nstartxref\n${start}\n%%EOF`));
  return Buffer.concat(parts);
}

/** Vigia todas as páginas e workers do contexto. `leaks()`: pedidos que não são um GET sem corpo aos arquivos do aplicativo. */
export function watch(context, words = [SECRET]) {
  const seen = [];
  context.on('request', (r) => seen.push({ method: r.method(), url: r.url(), body: r.postData() || '', heads: JSON.stringify(r.headers()) }));
  return {
    seen,
    leaks: () => seen.filter((r) => !/^(blob|data):/.test(r.url) && (r.method !== 'GET' || r.body || !r.url.startsWith('http://localhost:4391/') || new URL(r.url).search || words.some((w) => (decodeURIComponent(r.url) + r.heads).includes(w)))),
  };
}
/** Outro navegador, vazio. O WebKit só oferece OPFS com perfil em disco. */
export const fresh = async ({ playwright, browser, browserName }) => (browserName === 'webkit' ? playwright.webkit.launchPersistentContext(mkdtempSync(join(tmpdir(), 'wellread-')), { locale: 'pt-BR', viewport: { width: 1280, height: 860 } }) : browser.newContext());
export const test = base.extend({
  context: async ({ context, playwright, browser, browserName }, use) => {
    if (browserName !== 'webkit') return use(context);
    const own = await fresh({ playwright, browser, browserName });
    await use(own);
    await own.close();
  },
  page: async ({ context }, use) => { await use(await context.newPage()); },
  // Erros de página e recusas da política de segurança reprovam qualquer teste.
  problems: [async ({ page }, use) => {
    const list = [];
    page.on('pageerror', (e) => list.push(e.message));
    page.on('console', (m) => { if (/Content.Security.Policy/i.test(m.text())) list.push(m.text()); });
    await use(list);
    expect(list).toEqual([]);
  }, { auto: true }],
});

/** Importa pela interface e espera a leitura. O primeiro livro de uma biblioteca vazia vai para a estante, e daí é aberto. */
export async function add(page, files, input = '#file') {
  await expect(page.locator('.welcome, .shelves, .theatre, .reader').first()).toBeAttached();
  const empty = input === '#file' && await page.locator('.welcome').count();
  await page.locator(input).setInputFiles(files);
  const placed = page.locator('main.library:not(.bare) .shelves [data-id]');
  if (empty) { await expect(placed.first()).toBeVisible({ timeout: 12000 }); await expect(page.locator('html.arriving')).toHaveCount(0); await open(page); }
  await expect(page.locator('.reader')).toBeAttached({ timeout: 12000 });
}
export async function home(page) { await page.evaluate(() => { location.hash = '#/'; }); await expect(page.locator('main.library')).toBeVisible(); }

/** Tudo o que há no disco do navegador para esta origem. */
export const stored = (page) => page.evaluate(async () => {
  const out = { opfs: [], keys: { ...localStorage }, caches: [] };
  for (const name of ['clareia', 'clareia-capas']) {
    const db = await new Promise((ok, no) => { const q = indexedDB.open(name); q.onsuccess = () => ok(q.result); q.onerror = no; });
    for (const s of db.objectStoreNames) out[s] = (await new Promise((ok) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => ok(q.result); })).map((x) => JSON.parse(JSON.stringify(x, (k, v) => (v instanceof Blob ? `blob:${v.size}` : v))));
    db.close();
  }
  try { const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('wellread-livros'); for await (const [name, h] of dir) out.opfs.push([name, (await h.getFile()).size]); } catch { /* sem OPFS */ }
  for (const c of await caches.keys()) out.caches.push(...(await (await caches.open(c)).keys()).map((r) => r.url));
  return out;
});
/** Abre o primeiro livro pelo endereço, como faz o botão de leitura. */
export const open = (page) => page.evaluate(() => { location.hash = `#/ler/${document.querySelector('.shelves [data-id]').dataset.id}`; });
