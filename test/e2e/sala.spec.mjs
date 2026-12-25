// A sala imersiva: livros de verdade, controles, alternativa sem 3D e nada saindo do navegador.
import { test, expect, file, watch } from './kit.mjs';

const room = (more = {}) => `localStorage['clareia-estante'] ??= '${JSON.stringify({ rev: 2, view: 'room', room: more })}'; localStorage.clareia2 ??= '{"immersionSeen":true}'`;
const saved = (page) => page.evaluate(() => JSON.parse(localStorage['clareia-estante']));
async function fill(page, n) {
  await page.goto('/');
  await page.locator('#file').setInputFiles(Array.from({ length: n }, (_, k) => file(`Livro ${k + 1}.pdf`, { text: `conteudo ${k}`, pages: 2 })));
  await expect.poll(() => page.evaluate(() => new Promise((ok) => { const q = indexedDB.open('clareia'); q.onsuccess = () => { const g = q.result.transaction('docs').objectStore('docs').count(); g.onsuccess = () => { q.result.close(); ok(g.result); }; }; })), { timeout: 20000 }).toBe(n);
  await page.goto('/#/');
}
/** Há WebGL aqui? Sem ele, vale o teste da alternativa. */
const has3d = (page) => page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));

test('mostra a coleção, troca de livro pelo teclado e guarda o ambiente', async ({ page, context }) => {
  const net = watch(context);
  await context.addInitScript(room({ motion: false, quality: 'low' }));
  await fill(page, 3);
  test.skip(!(await has3d(page)), 'este navegador de teste não tem WebGL');
  const stage = page.locator('.theatre'), title = page.locator('.title-page h3');
  await expect(stage.locator('.scene.here')).toBeVisible();
  await expect(stage.getByRole('option')).toHaveCount(3);
  await stage.focus(); await page.keyboard.press('Home');
  const first = await title.textContent();
  await page.keyboard.press('ArrowRight');
  await expect(title).not.toHaveText(first);
  await expect(stage).toHaveAttribute('aria-activedescendant', /^sala-/);
  await page.getByRole('button', { name: 'Ambiente' }).click();
  await page.getByRole('radio', { name: 'Morning Light' }).check({ force: true });
  await expect(page.locator('main')).toHaveAttribute('data-theme', 'claro');
  await page.getByRole('button', { name: 'Xícara de café' }).click();
  expect((await saved(page)).room).toMatchObject({ place: 'morning', things: ['plant'] });
  await page.reload();
  await expect(page.locator('main')).toHaveAttribute('data-theme', 'claro');
  expect(net.leaks()).toEqual([]);
});
test('do livro na estante à página, e de volta', async ({ page, context }) => {
  await context.addInitScript(room({ quality: 'low' }));
  await fill(page, 2);
  test.skip(!(await has3d(page)), 'este navegador de teste não tem WebGL');
  await expect(page.locator('.theatre .scene')).toBeVisible();
  await page.locator('.title-page .primary').click();
  await expect(page.locator('.reader')).toBeAttached();
  await expect(page.locator('.passage')).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('.theatre .scene')).toHaveCount(1);
  await expect(page.locator('.title-page h3')).not.toBeEmpty();
});
test('os estilos de estante valem na hora e ficam guardados', async ({ page, context }) => {
  await context.addInitScript(room({ motion: false, quality: 'low' }));
  await fill(page, 2);
  test.skip(!(await has3d(page)), 'este navegador de teste não tem WebGL');
  await expect(page.locator('.scene.here')).toBeVisible();
  await page.getByRole('button', { name: 'Ambiente' }).click();
  await page.getByRole('radio', { name: 'Classic Bookshelf' }).check({ force: true });
  expect((await saved(page)).room.shelf).toBe('classic');
  await page.reload();
  await page.getByRole('button', { name: 'Ambiente' }).click();
  await expect(page.getByRole('radio', { name: 'Classic Bookshelf' })).toBeChecked();
});
test('a biblioteca se usa enquanto o 3D ainda não chegou, e sem ele quando não é pedido', async ({ page, context }) => {
  await context.addInitScript(room({ motion: false, quality: 'low' }));
  await fill(page, 3);
  await page.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  let go; const held = new Promise((ok) => { go = ok; }); let asked = 0;
  await context.route(/engine-.*\.js/, async (r) => { asked++; await held; await r.continue(); });
  await page.reload({ waitUntil: 'commit' });
  // A legenda, o desenho simples e o teclado já respondem.
  await expect(page.locator('.draft')).toBeVisible();
  const title = page.locator('.title-page h3');
  await page.locator('.theatre').focus(); await page.keyboard.press('Home');
  const first = await title.textContent();
  await page.keyboard.press('ArrowRight');
  await expect(title).not.toHaveText(first);
  await page.locator('.modes').getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.locator('.shelves [data-id]')).toHaveCount(3);
  go();
  const before = asked;
  await page.reload({ waitUntil: 'commit' }); // guardou a Grade: o motor não é pedido
  await expect(page.locator('.shelves [data-id]')).toHaveCount(3);
  await page.waitForTimeout(600);
  expect(asked).toBe(before);
});
test('ao recarregar, a estante aparece pronta pela foto guardada', async ({ page, context }) => {
  await context.addInitScript(room({ motion: false, quality: 'low' }));
  await context.addInitScript(() => { const P = CanvasRenderingContext2D.prototype, f = P.drawImage; P.drawImage = function (i, ...a) { if (this.canvas.classList.contains('draft')) window.fromPhoto = !document.querySelector('.scene.here'); return f.call(this, i, ...a); }; });
  await fill(page, 3);
  test.skip(!(await has3d(page)), 'este navegador de teste não tem WebGL');
  const photos = () => page.evaluate(() => new Promise((ok) => { indexedDB.open('clareia-capas').onsuccess = (e) => { const db = e.target.result; db.transaction('capas').objectStore('capas').getAllKeys().onsuccess = (r) => { db.close(); ok(r.target.result.filter((k) => /^cena/.test(k)).length); }; }; }));
  await page.reload();
  await expect.poll(photos, { timeout: 25000 }).toBeGreaterThan(0);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.fromPhoto), { timeout: 10000 }).toBe(true);
  await expect(page.locator('.scene.here')).toBeVisible({ timeout: 15000 });
});
test('sem WebGL, os livros aparecem na Galeria e a escolha da pessoa continua guardada', async ({ page, context }) => {
  await context.addInitScript(room());
  await context.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : get.call(this, kind, ...a); }; });
  await fill(page, 2);
  await expect(page.locator('.gallery .tome').first()).toBeVisible();
  await expect(page.locator('.gallery .legend h3')).not.toBeEmpty();
  await page.locator('.gallery .legend .primary').click();
  await expect(page.locator('.reader')).toBeAttached();
  await page.goBack();
  await expect(page.locator('.gallery .tome').first()).toBeVisible();
  expect((await saved(page)).view).toBe('room');
});
test('os outros modos continuam ao lado', async ({ page, context }) => {
  await context.addInitScript(room({ motion: false, quality: 'low' }));
  await fill(page, 2);
  for (const [name, seen] of [['Estante', '.shelves'], ['Grade', '.shelves'], ['Lista', '.shelves'], ['Galeria', '.gallery'], ['Lombadas', '.shelves']]) {
    await page.locator('.modes').getByRole('button', { name, exact: true }).click();
    await expect(page.locator(seen)).toBeVisible();
    await expect(page.locator('main')).not.toHaveAttribute('data-theme', /.+/);
  }
});
