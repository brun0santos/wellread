// A primeira visita: a tela inicial, o primeiro livro e a biblioteca de demonstração.
import { readFileSync } from 'node:fs';
import { test, expect, file, add, home, stored, watch } from './kit.mjs';

const shelf = (page) => page.locator('main.library:not(.bare) .shelves [data-id]');
const demo = async (page) => { await page.getByRole('button', { name: 'Explorar biblioteca de demonstração' }).click(); await expect(shelf(page).first()).toBeVisible({ timeout: 20000 }); };
/** Bancos, preferências e pastas da demonstração. */
const traces = (page) => page.evaluate(async () => {
  const dirs = [];
  try { for await (const n of (await navigator.storage.getDirectory()).keys()) dirs.push(n); } catch { /* sem OPFS */ }
  return { dbs: (await indexedDB.databases()).map((d) => d.name).filter((n) => n.startsWith('wellread-demo')), keys: Object.keys(localStorage).filter((k) => k.startsWith('wellread-demo')), dirs: dirs.filter((n) => n.startsWith('wellread-demo')) };
});

test('tela inicial: as ações respondem ao mouse e ao teclado, e cabem em telas pequenas', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Toda biblioteca começa com um livro.' })).toBeVisible();
  await expect(page.locator('.pillars li')).toHaveCount(3);
  for (const go of [() => page.locator('.first-book').click(), () => page.locator('.first-book').press('Enter'), () => page.getByRole('button', { name: 'Adicionar primeiro livro' }).press('Enter')]) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), go()]);
    expect(chooser.isMultiple()).toBe(true);
  }
  for (const [width, height] of [[1440, 900], [768, 1024], [360, 640], [844, 390]]) {
    await page.setViewportSize({ width, height });
    const { wide, hidden } = await page.evaluate(() => { const m = document.querySelector('main'); return { wide: m.scrollWidth - m.clientWidth, hidden: [...m.querySelectorAll('.start button, .ways button')].filter((b) => { b.scrollIntoView(); const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight + 1; }).map((b) => b.textContent) }; });
    expect([width, wide, hidden]).toEqual([width, 0, []]);
  }
});

test('arrastar um arquivo entreabre o livro, e soltar o coloca na estante', async ({ page }) => {
  await page.goto('/');
  const drag = (type, bytes) => page.evaluate(([t, b]) => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(b)], 'Solto.pdf', { type: 'application/pdf' }));
    document.querySelector('.welcome').dispatchEvent(new DragEvent(t, { dataTransfer: data, bubbles: true, cancelable: true }));
  }, [type, bytes]);
  const { buffer } = file('Solto.pdf');
  await expect(page.locator('.welcome')).toBeVisible();
  await drag('dragover', [1]);
  await expect(page.locator('.welcome')).toHaveClass(/near/);
  await expect(page.locator('#drop')).toBeHidden();
  await expect(page.getByText('Solte para colocar na estante.')).toBeVisible();
  await drag('dragleave', [1]);
  await expect(page.locator('.welcome')).not.toHaveClass(/near/);
  await drag('drop', [...buffer]);
  await expect(shelf(page)).toHaveCount(1);
});

for (const reducedMotion of ['no-preference', 'reduce']) test(`o primeiro livro inaugura a estante; os outros abrem direto (${reducedMotion})`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion });
  await page.goto('/');
  await page.locator('#file').setInputFiles(file('Primeiro.pdf'));
  await expect(shelf(page)).toHaveCount(1);
  await expect(page.locator('.reader')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => !!document.activeElement.closest('[data-id]'))).toBe(true);
  await page.locator('#file').setInputFiles(file('Segundo.pdf', { text: 'outro livro' }));
  await expect(page.locator('.reader')).toBeAttached({ timeout: 12000 });
});

test('um arquivo que não abre devolve a tela inicial inteira', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'falso.pdf', mimeType: 'application/pdf', buffer: Buffer.from('nada') });
  await expect(page.locator('#toast')).toContainText('danificado');
  await expect(page.getByRole('button', { name: 'Adicionar primeiro livro' })).toBeEnabled();
  await expect(page.locator('.doing')).toHaveCount(0);
});

test('demonstração: seis livros, sem tocar na biblioteca da pessoa, e some ao sair', async ({ page, context }) => {
  test.setTimeout(60000);
  const net = watch(context);
  await page.goto('/');
  await expect(page.locator('.welcome')).toBeVisible();
  await page.waitForTimeout(1000);
  expect(net.seen.filter((r) => r.url.includes('/demo/'))).toEqual([]); // nada é baixado antes de a pessoa pedir
  const before = await stored(page);
  await demo(page);
  await expect(shelf(page)).toHaveCount(6, { timeout: 30000 });
  await expect(page.getByText('Biblioteca de demonstração')).toBeVisible();
  // Um arquivo da pessoa não entra: ele sumiria na saída.
  await page.locator('#file').setInputFiles(file('Meu.pdf'));
  await expect(page.locator('#toast')).toContainText('só a demonstração');
  await expect(shelf(page)).toHaveCount(6);
  await page.getByRole('button', { name: 'O que explorar' }).click();
  await page.getByText('Abrir um livro com anotações').click();
  await expect(page.locator('.reader')).toBeAttached();
  await home(page);
  await page.reload();
  await expect(shelf(page)).toHaveCount(6);
  await page.getByRole('button', { name: 'Sair da demonstração' }).click();
  await expect(page.locator('.welcome')).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  const { docs, notes, opfs } = await stored(page);
  expect([docs, notes, opfs]).toEqual([before.docs, before.notes, before.opfs]);
  expect((await traces(page)).keys).toEqual([]);
  const odd = net.seen.filter((r) => !/^(blob|data):/.test(r.url) && !(r.url.startsWith('http://localhost:4391/') && ['GET', 'HEAD'].includes(r.method) && !r.body));
  expect(odd).toEqual([]);
});

test('demonstração: quem já tem livros os encontra iguais, e apagar tudo leva os restos dela', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/');
  await add(page, file('Meu.pdf'));
  await home(page);
  await page.waitForTimeout(600);
  const { docs, texts, files } = await stored(page);
  await page.goto('/?demo');
  await expect(shelf(page)).toHaveCount(6, { timeout: 30000 });
  await page.goto('/'); // fechou sem sair
  await expect(shelf(page)).toHaveCount(1);
  const now = await stored(page);
  expect([now.docs, now.texts, now.files]).toEqual([docs, texts, files]);
  expect((await traces(page)).dbs).not.toEqual([]);
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: 'Privacy & Storage' }).click();
  await page.locator('dialog.privacy .danger').click();
  await page.locator('dialog.ask button.primary').click();
  await expect(page.locator('.welcome')).toBeVisible();
  await expect.poll(() => traces(page)).toEqual({ dbs: [], keys: [], dirs: [] });
});

test('demonstração sem os arquivos: explica e deixa voltar', async ({ page }) => {
  await page.route('**/demo/*.pdf', (r) => r.abort());
  await page.goto('/?demo');
  await expect(page.getByRole('heading', { name: 'A demonstração não pôde ser carregada' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar para a minha biblioteca' }).click();
  await expect(page.locator('.welcome')).toBeVisible();
});

test('os livros da demonstração não entram na cópia para uso sem internet', () => {
  expect(readFileSync(`${process.env.WELLREAD_DIST || 'dist'}/sw.js`, 'utf8')).not.toContain('demo/');
});
