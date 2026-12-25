import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect, file, add, home, open, stored, watch } from './kit.mjs';

const books = (page) => page.locator('.shelves [data-id]');
const ready = (page) => page.evaluate(async () => { await navigator.serviceWorker.ready; while (!navigator.serviceWorker.controller) await new Promise((ok) => setTimeout(ok, 50)); });

test('funciona sem internet: abre, importa e desenha', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'o modo offline do WebKit no Playwright não passa pelo service worker');
  await page.goto('/');
  await ready(page);
  await add(page, file('Um.pdf'));
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.reader')).toBeAttached();
  await home(page);
  await add(page, file('Dois.pdf', { text: 'segundo livro, sem rede' }));
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.reader canvas')].some((c) => c.width > 100))).toBe(true);
  await home(page);
  await expect(books(page)).toHaveCount(2);
  const s = await stored(page);
  expect(s.caches.every((u) => /^http:\/\/localhost:4391\/($|index|theme|manifest|assets\/|brand\/|pdfjs\/)/.test(u))).toBe(true);
  expect(s.caches.some((u) => u.includes('/pdfjs/cmaps/'))).toBe(true);
});

test('atualizar o aplicativo não mexe na biblioteca', async ({ page, context }) => {
  await page.goto('/');
  await ready(page);
  await add(page, file('Um.pdf'));
  await home(page);
  const a = await stored(page);
  await context.addCookies([{ name: 'nova', value: '1', url: 'http://localhost:4391/' }]);
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  await expect(page.locator('#toast')).toContainText('versão nova', { timeout: 20000 });
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Atualizar' }).click()]);
  await expect(books(page)).toHaveCount(1);
  const b = await stored(page);
  for (const k of ['docs', 'files', 'texts', 'notes', 'history', 'opfs']) expect(b[k], k).toEqual(a[k]);
  expect(await page.evaluate(() => caches.keys())).toHaveLength(1);
});

test('arquivo do aplicativo trocado no cache: ele se conserta e a biblioteca fica', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await add(page, file('Um.pdf'));
  await home(page);
  const a = await stored(page);
  await page.evaluate(async () => {
    const c = await caches.open((await caches.keys())[0]), r = (await c.keys()).find((k) => /assets\/index-.*\.js/.test(k.url));
    await c.put(r, new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }));
  });
  await page.reload();
  await expect(books(page)).toHaveCount(1);
  const b = await stored(page);
  for (const k of ['docs', 'files', 'texts', 'notes', 'opfs']) expect(b[k], k).toEqual(a[k]);
});
test('banco ocupado por outra aba: a abertura avisa em vez de ficar parada', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('.splash')).toHaveCount(0);
  const other = await context.newPage();
  await other.goto('/theme.js');
  await other.evaluate(() => new Promise((ok) => { indexedDB.open('clareia').onsuccess = (e) => { const s = e.target.result.transaction('docs', 'readwrite').objectStore('docs'); (function spin() { s.get('x').onsuccess = spin; })(); ok(); }; }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'demorando para abrir' })).toBeVisible({ timeout: 12000 });
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  await other.close(); // livre o banco, a biblioteca abre sozinha
  await expect(page.locator('.masthead')).toBeVisible();
});

test('a biblioteca sobrevive a fechar e abrir o navegador', async ({ playwright, browserName, channel }) => {
  const dir = mkdtempSync(join(tmpdir(), 'wellread-'));
  const launch = () => playwright[browserName].launchPersistentContext(dir, { channel, locale: 'pt-BR' });
  let c = await launch(), p = c.pages()[0] || await c.newPage();
  await p.goto('http://localhost:4391/');
  await add(p, file('Um.pdf'));
  await home(p);
  await c.close();
  c = await launch(); p = c.pages()[0] || await c.newPage();
  const net = watch(c);
  await p.goto('http://localhost:4391/');
  await expect(books(p)).toHaveCount(1);
  await open(p);
  await expect(p.locator('.reader')).toBeAttached();
  expect(net.leaks()).toEqual([]);
  await c.close();
});
