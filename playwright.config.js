import { defineConfig } from '@playwright/test';

// Os testes usam a versão publicada (dist, ou a pasta em WELLREAD_DIST), com os cabeçalhos de vercel.json.
const PORT = 4391; // a mesma nos testes, que conferem a origem de cada pedido
export default defineConfig({
  testDir: 'test/e2e', timeout: 40000, workers: 3, fullyParallel: true, reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}/`, viewport: { width: 1280, height: 860 }, locale: 'pt-BR' },
  projects: [{ name: 'chrome', use: { channel: 'chrome' } }, { name: 'firefox', use: { browserName: 'firefox' } }, { name: 'webkit', use: { browserName: 'webkit' } }],
  webServer: { command: `node test/e2e/serve.mjs ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: !!process.env.WELLREAD_DIST },
});
