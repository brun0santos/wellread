import { test, expect, file, add, home, open, stored, watch, makePdf, SECRET, pdfFile } from './kit.mjs';

const books = (page) => page.locator('.shelves [data-id]');
const words = [SECRET, 'Nome-Sigiloso', 'Autora-Sigilosa'];

test('importar, ler, anotar e procurar não envia nada', async ({ page, context }) => {
  const net = watch(context, words);
  await page.goto('/');
  await add(page, file('Nome-Sigiloso.pdf', { pages: 3, info: '/Author (Autora-Sigilosa)' }));
  await page.keyboard.press('m');
  await page.waitForTimeout(600);
  await page.keyboard.press('ArrowRight');
  await page.locator('[aria-label^="Buscar"]').first().click();
  await page.keyboard.type('pagina 3');
  await page.waitForTimeout(500);
  await home(page);
  await expect(books(page)).toHaveCount(1);
  expect(net.leaks()).toEqual([]);
  const s = await stored(page);
  expect(s.docs).toHaveLength(1);
  expect(s.texts[0].blocks.map((b) => b.text).join()).toContain(SECRET);
  expect(s.notes.some((n) => n.kind === 'mark')).toBe(true);
  expect(s.history).toHaveLength(1);
  expect(s.caches.join()).not.toContain(s.docs[0].id);
});

test('o PDF fica no OPFS e continua lá depois de recarregar', async ({ page }) => {
  await page.goto('/');
  const f = file('Um.pdf');
  await add(page, f);
  await page.reload();
  await expect(page.locator('.reader')).toBeAttached();
  const s = await stored(page);
  expect(s.files[0].where).toBe('opfs');
  expect(s.files[0].file).toBeUndefined();
  expect(s.opfs).toEqual([[`${s.docs[0].id}.pdf`, f.buffer.length]]);
});

test('o mesmo PDF com outro nome não entra duas vezes', async ({ page }) => {
  await page.goto('/');
  await add(page, file('Um.pdf'));
  await home(page);
  await add(page, file('Outro nome.pdf'));
  await home(page);
  await expect(books(page)).toHaveCount(1);
  expect((await stored(page)).opfs).toHaveLength(1);
});

test('remover apaga arquivo, texto, capa, notas e histórico', async ({ page }) => {
  await page.goto('/');
  await add(page, file('Some.pdf'));
  await page.keyboard.press('m');
  await page.waitForTimeout(500);
  await home(page);
  await books(page).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remover' }).click();
  await page.locator('dialog.ask button.primary').click();
  await expect(page.locator('.welcome')).toBeVisible();
  const s = await stored(page);
  for (const k of ['docs', 'files', 'texts', 'notes', 'history', 'capas', 'opfs']) expect(s[k], k).toEqual([]);
});

test('sem OPFS, os livros ficam no IndexedDB', async ({ page }) => {
  await page.addInitScript(() => { StorageManager.prototype.getDirectory = undefined; });
  await page.goto('/');
  await add(page, file('Um.pdf'));
  await page.reload();
  await expect(page.locator('.reader')).toBeAttached();
  const s = await stored(page);
  expect(s.files[0].where).toBe('idb');
  expect(s.files[0].file).toMatch(/^blob:/);
});

test('janela anônima do Safari: sem OPFS e sem arquivos no banco, guarda os bytes', async ({ browser, browserName }) => {
  test.skip(browserName !== 'webkit');
  const c = await browser.newContext(), page = await c.newPage();
  await page.goto('http://localhost:4391/');
  await add(page, file('Um.pdf'));
  await page.reload();
  await expect(page.locator('.reader')).toBeAttached();
  await home(page);
  await expect(books(page)).toHaveCount(1);
  const s = await stored(page);
  expect(s.files[0].where).toBe('idb'); expect(s.capas).toHaveLength(1);
  await c.close();
});

test('PDF grande é importado e aberto aos pedaços', async ({ page }) => {
  await page.goto('/');
  const buffer = makePdf({ pages: 40, pad: 45 * 1024 * 1024 });
  // Entregue pela página: o Playwright limita o tamanho dos arquivos em memória.
  await page.evaluate(async ([start, end, pad]) => {
    const raw = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), whole = Blob.prototype.arrayBuffer;
    window.biggest = 0;
    Blob.prototype.arrayBuffer = function () { window.biggest = Math.max(window.biggest, this.size); return whole.call(this); };
    const d = new DataTransfer();
    d.items.add(new File([raw(start), new Uint8Array(pad).fill(7), raw(end)], 'Grande.pdf', { type: 'application/pdf' }));
    const i = document.querySelector('#file');
    i.files = d.files;
    i.dispatchEvent(new Event('change'));
  }, [buffer.subarray(0, buffer.indexOf(Buffer.alloc(64, 7))).toString('base64'), buffer.subarray(buffer.lastIndexOf(Buffer.alloc(64, 7)) + 64).toString('base64'), 45 * 1024 * 1024]);
  await expect(page.locator('main.library:not(.bare) .shelves [data-id]')).toHaveCount(1, { timeout: 40000 });
  await open(page);
  await expect(page.locator('.reader')).toBeAttached();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.biggest)).toBeLessThan(9 * 1024 * 1024);
  const s = await stored(page);
  expect(s.docs[0].pages).toBe(40);
  expect(s.opfs[0][1]).toBe(buffer.length);
});

test('sem espaço: avisa, não guarda pela metade e o resto continua', async ({ page }) => {
  await page.goto('/');
  await add(page, file('Um.pdf'));
  await home(page);
  await page.evaluate(() => { StorageManager.prototype.estimate = async () => ({ quota: 1000, usage: 990 }); });
  await page.locator('#file').setInputFiles(file('Dois.pdf', { text: 'outro livro' }));
  await expect(page.locator('#toast')).toContainText('Falta espaço');
  const s = await stored(page);
  expect(s.docs).toHaveLength(1); expect(s.opfs).toHaveLength(1); expect(s.capas).toHaveLength(1);
});

test('sobras de uma operação interrompida são recolhidas', async ({ page }) => {
  await page.goto('/');
  await add(page, file('Um.pdf'));
  const made = await page.evaluate(async () => {
    try {
      const h = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wellread-livros')).getFileHandle('abandonado.pdf', { create: true });
      return !!h;
    } catch { return false; }
  });
  expect(made).toBe(true);
  await page.goto('about:blank'); await page.goto('/');
  await expect(books(page)).toHaveCount(1);
  await expect.poll(async () => (await stored(page)).opfs.length).toBe(1);
});

test('arquivo que sumiu: o livro fica, com notas, e volta ao escolher o mesmo PDF', async ({ page }) => {
  await page.goto('/');
  const f = file('Um.pdf');
  await add(page, f);
  await page.keyboard.press('m');
  await page.waitForTimeout(500);
  await page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('wellread-livros'); for await (const n of d.keys()) await d.removeEntry(n); });
  await home(page);
  await open(page);
  await expect(page.locator('dialog.ask')).toContainText('não está mais neste navegador');
  const picker = page.waitForEvent('filechooser');
  await page.locator('dialog.ask button.primary').click();
  await (await picker).setFiles(f);
  await expect(page.locator('.reader')).toBeAttached();
  const s = await stored(page);
  expect(s.opfs).toHaveLength(1); expect(s.notes).toHaveLength(1);
});

test('favoritos: marcar, filtrar e manter', async ({ page }) => {
  await page.goto('/');
  await add(page, file('Um.pdf'));
  await home(page);
  await books(page).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Favoritar' }).click();
  await page.waitForTimeout(400);
  await page.reload();
  await page.locator('.choosers .chooser').first().click();
  await page.getByRole('menuitemradio', { name: 'Favoritos (1)' }).click();
  await expect(books(page)).toHaveCount(1);
});

test('PDF comum do projeto abre em todos os navegadores', async ({ page }) => {
  await page.goto('/');
  await add(page, pdfFile('Relatório.pdf'));
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.reader canvas')].some((c) => { if (!c.width) return false; const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data; for (let i = 0; d && i < d.length; i += 400) if (d[i + 3] && d[i] < 120) return true; return false; }))).toBe(true);
});

test('vincular: lê o original sem copiar, percebe mudança e sumiço', async ({ page, browserName }) => {
  test.skip(browserName !== 'chrome' && browserName !== 'chromium', 'só o Chrome e o Edge oferecem vínculo com arquivos');
  // Um arquivo do OPFS faz o papel do arquivo do computador: tem o mesmo tipo de alça.
  await page.addInitScript(() => {
    window.original = async (bytes) => { const h = await (await navigator.storage.getDirectory()).getFileHandle('Original.pdf', { create: true }), w = await h.createWritable(); await w.write(Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))); await w.close(); return h; };
    window.showOpenFilePicker = async () => [await (await navigator.storage.getDirectory()).getFileHandle('Original.pdf')];
    const real = FileSystemFileHandle.prototype.queryPermission;
    FileSystemFileHandle.prototype.queryPermission = function (o) { return sessionStorage.negado ? Promise.resolve('prompt') : real.call(this, o); };
    FileSystemFileHandle.prototype.requestPermission = async () => { sessionStorage.removeItem('negado'); return 'granted'; };
  });
  await page.goto('/');
  await page.evaluate((b) => window.original(b).then(() => 1), makePdf({ pages: 2 }).toString('base64'));
  await page.getByRole('button', { name: 'Outros modos de abrir' }).click();
  await page.getByRole('menuitem', { name: /Vincular arquivo local/ }).click();
  await expect(page.locator('main.library:not(.bare) .shelves [data-id]')).toHaveCount(1);
  await expect(page.locator('html.arriving')).toHaveCount(0);
  let s = await stored(page);
  expect(s.files[0].where).toBe('link'); expect(s.opfs).toEqual([]);
  // O navegador esqueceu a autorização: explica antes de pedir.
  await page.evaluate(() => { sessionStorage.negado = 1; });
  await open(page);
  await expect(page.locator('dialog.ask')).toContainText('autorização');
  await page.locator('dialog.ask button.primary').click();
  await expect(page.locator('.reader')).toBeAttached();
  await home(page);
  await page.evaluate((b) => window.original(b).then(() => 1), makePdf({ pages: 4 }).toString('base64'));
  await open(page);
  await expect(page.locator('#toast')).toContainText('mudou');
  await home(page);
  s = await stored(page);
  expect(s.docs).toHaveLength(1); expect(s.docs[0].pages).toBe(4);
  await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry('Original.pdf'); });
  await open(page);
  await expect(page.locator('dialog.ask')).toContainText('não está mais onde estava');
});
