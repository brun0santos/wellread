// O que um arquivo feito por outra pessoa pode tentar: backups forjados, links e PDFs com senha.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { test, expect, file, makePdf, lockedPdf, add, home, open, stored, SECRET } from './kit.mjs';
import { zip, jsonEntry } from '../../src/zip.js';
import { crc32, fingerprint } from '../../src/bytes.js';

const books = (page) => page.locator('.shelves [data-id]');
const openPrivacy = async (page) => { await page.getByRole('button', { name: 'Configurações' }).click(); await page.getByRole('button', { name: 'Privacy & Storage' }).click(); await expect(page.locator('dialog.privacy')).toBeVisible(); };
const restore = async (page, path) => { await openPrivacy(page); await page.locator('dialog.privacy input[type=file]').setInputFiles(path); };
const pdfEntry = (name, bytes) => ({ name, blob: new Blob([bytes]), crc: crc32(bytes) });

test('backup forjado: nem texto falso, nem estilo, nem preferências que travem', async ({ page }, info) => {
  const pdf = makePdf(), other = makePdf({ text: 'outro livro' }), id = await fingerprint(new Blob([pdf])), wrong = 'a'.repeat(24);
  const card = { pages: 1, lang: 'pt-BR', private: true, cloth: 50, password: 'x', trim: { x: 0, y: 0, w: 0, h: 0 } };
  const path = info.outputPath('forjado.zip');
  const index = {
    app: 'wellread', format: 1, docs: [{ ...card, id, title: 'Verdadeiro' }, { ...card, id: wrong, title: 'Trocado' }], files: { [id]: { path: 'livros/a.pdf', name: 'a.pdf' }, [wrong]: { path: 'livros/b.pdf', name: 'b.pdf' } },
    notes: [{ id: 'mal', doc: id, kind: 'ink', page: 1, tool: 'pena', color: 'nenhuma', alpha: 0.5, points: [[1e9, 1e9]] }, { id: 'bom', doc: id, color: 'g', note: 'minha nota', text: SECRET, page: 1, parts: [{ b: 0, s: 0, e: SECRET.length }], created: 1 }],
    prefs: { clareia2: JSON.stringify({ view: 'scroll', immersionSeen: true, tint: "x']", layout: 'zzz', ink: null, immersion: 'nada', scene: "'" }), 'clareia-estante': JSON.stringify({ rev: 2, sort: 'zzz', group: 'constructor', shelves: 7, view: 'nada', size: null, bound: 3 }) },
  };
  const forged = { id, format: 6, blocks: [{ i: 0, kind: 'p', page: 1, text: `${SECRET} pagina 1, texto falso`, spans: [], links: [[0, 5, 'https://mal.example']] }, { i: 1, kind: 'fig', page: 1, text: '', box: { x: 0, y: 0, w: '1;position:fixed;inset:0;z-index:99', h: 1 } }] };
  writeFileSync(path, Buffer.from(await zip([jsonEntry('wellread.json', index), pdfEntry('livros/a.pdf', pdf), pdfEntry('livros/b.pdf', other), jsonEntry(`textos/${id}.json`, forged)]).arrayBuffer()));
  await page.goto('/');
  await restore(page, path);
  await expect(page.locator('#toast')).toContainText('Trocado');
  await page.waitForTimeout(2500); // recarrega para aplicar as preferências
  await expect(books(page)).toHaveCount(1);
  const s = await stored(page);
  expect(s.docs.map((d) => d.title)).toEqual(['Verdadeiro']); expect(s.opfs).toHaveLength(1);
  for (const k of ['private', 'password', 'cloth', 'trim']) expect(s.docs[0]).not.toHaveProperty(k);
  expect(s.notes.map((n) => n.id)).toEqual(['bom']);
  await open(page);
  await expect(page.locator('.reader article')).toContainText('com texto suficiente');
  await expect(page.locator('.reader article')).not.toContainText('texto falso');
  await expect(page.locator('.reader mark')).toHaveText(SECRET);
  expect(await page.locator('.reader [style*="fixed"], .reader a.out').count()).toBe(0);
  await expect(page.locator('.unkept')).toHaveCount(0);
});

test('senha de PDF: só na memória, a não ser que a pessoa peça', async ({ page }) => {
  const pass = 'senha-do-livro', box = page.locator('dialog.ask'), give = async () => { await expect(box).toBeVisible(); await box.locator('input[type=password]').fill(pass); };
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'fechado.pdf', mimeType: 'application/pdf', buffer: lockedPdf(pass) });
  await give();
  await box.locator('button.primary').click();
  await expect(books(page)).toHaveCount(1);
  await open(page);
  await expect(page.locator('.reader')).toBeAttached({ timeout: 12000 });
  await page.waitForTimeout(800);
  await expect(box).toHaveCount(0); // a mesma visita não pergunta de novo
  await home(page);
  expect(JSON.stringify(await stored(page))).not.toContain(pass);
  await page.reload();
  await expect(books(page)).toHaveCount(1);
  await page.waitForTimeout(2500);
  await expect(box).toHaveCount(0); // os cuidados em segundo plano também não perguntam
  await open(page);
  await give();
  await box.locator('input[type=checkbox]').check();
  await box.locator('button.primary').click();
  await expect.poll(async () => (await stored(page)).docs[0].password).toBe(pass);
  await page.reload();
  await expect(page.locator('.reader')).toBeAttached();
  await page.waitForTimeout(1200);
  await expect(box).toHaveCount(0);
  // E dá para voltar atrás.
  await home(page);
  await books(page).first().hover();
  await books(page).first().click({ button: 'right' });
  await page.getByRole('button', { name: 'Esquecer a senha' }).or(page.getByRole('menuitem', { name: 'Esquecer a senha' })).click();
  await expect.poll(async () => JSON.stringify(await stored(page)).includes(pass)).toBe(false);
});

test('o botão do meio também pergunta antes de abrir um link', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('clareia2', JSON.stringify({ view: 'scroll', immersionSeen: true })));
  await page.goto('/');
  await add(page, file('link.pdf', { page: '/Annots [90 0 R]', more: [[90, '<< /Type /Annot /Subtype /Link /Rect [50 695 560 715] /A << /S /URI /URI (https://mal.example/x) >> >>']] }));
  await page.locator('.reader a.out').first().click({ button: 'middle' });
  await expect(page.locator('dialog.ask')).toContainText('mal.example');
  await page.waitForTimeout(500);
  expect(context.pages().filter((p) => p.url() !== 'about:blank')).toHaveLength(1); // o WebKit abre o perfil com uma página em branco
});

test('sem internet, “Tentar de novo” não joga fora a cópia do aplicativo', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'só o Chromium simula a queda da rede também para o service worker');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(1);
  await page.reload();
  await context.setOffline(true);
  await page.evaluate(() => { const s = document.createElement('div'); s.className = 'splash'; document.body.append(s); }); // como se a abertura tivesse travado
  const again = page.waitForEvent('load', { timeout: 20000 });
  await page.getByRole('button', { name: 'Tentar de novo' }).click({ timeout: 12000 });
  await again;
  await expect(page.locator('.welcome')).toBeVisible();
  expect(await page.evaluate(async () => [(await caches.keys()).length, (await navigator.serviceWorker.getRegistrations()).length])).toEqual([1, 1]);
});

test('o motor de scripts do pdf.js não é publicado', () => {
  const dir = process.env.WELLREAD_DIST || 'dist';
  expect(readdirSync(dir, { recursive: true }).filter((f) => /quickjs/i.test(f))).toEqual([]);
  expect(readFileSync(`${dir}/sw.js`, 'utf8')).not.toMatch(/quickjs/i);
});
