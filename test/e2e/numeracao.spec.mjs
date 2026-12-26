// O número mostrado é o impresso na página, não a posição da folha no arquivo.
import { test, expect, add, home, stored, makePdf } from './kit.mjs';

const label = (page) => page.locator('button.number');
/** 30 folhas: seis de abertura, em romanos, e a página 1 na folha 7. */
const numbered = () => ({ name: 'Numerado.pdf', mimeType: 'application/pdf', buffer: makePdf({ pages: 30, root: '/PageLabels << /Nums [0 << /S /r >> 6 << /S /D >>] >>' }) });

test('rodapé, ir para a página e biblioteca usam o número impresso', async ({ page }) => {
  await page.goto('/');
  await add(page, numbered());
  await expect(label(page)).toContainText(/\bi\b/);
  const go = async (n) => { await label(page).click(); await page.locator('.go input').fill(n); await page.keyboard.press('Enter'); };
  await go('10');
  await expect(label(page)).toContainText('10');
  await expect.poll(async () => (await stored(page)).docs[0].page).toBe(16);
  await go('iv');
  await expect(label(page)).toContainText('iv');
  await go('10');
  await expect(label(page)).toContainText('10');
  await home(page);
  await expect(page.locator('body')).toContainText(/[Pp]ágina 10\b/);
});

test('um livro guardado por uma versão antiga ganha a numeração ao abrir', async ({ page }) => {
  await page.goto('/');
  await add(page, numbered());
  await expect.poll(async () => (await stored(page)).docs.length).toBe(1);
  await page.evaluate(async () => {
    for (const { name } of await indexedDB.databases()) await new Promise((ok, no) => {
      const ask = indexedDB.open(name);
      ask.onerror = no;
      ask.onsuccess = () => {
        const db = ask.result;
        if (!db.objectStoreNames.contains('docs')) { db.close(); return ok(); }
        const tx = db.transaction('docs', 'readwrite'), all = tx.objectStore('docs').getAll();
        all.onsuccess = () => { for (const d of all.result) { delete d.folios; d.page = 16; d.pos = undefined; tx.objectStore('docs').put(d); } };
        tx.oncomplete = () => { db.close(); ok(); };
      };
    });
  });
  await page.reload();
  await expect.poll(async () => JSON.stringify((await stored(page)).docs[0].folios)).toContain('[7,1]');
  await expect(label(page)).not.toContainText('folha');
});
