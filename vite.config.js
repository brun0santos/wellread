import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cloudflareHeaders } from './scripts/headers.mjs';

// Os cabeçalhos de segurança têm uma fonte só: vercel.json. A página publicada repete a política numa <meta>,
// para valer também em outra hospedagem, e `npm start` usa os mesmos cabeçalhos da produção.
const rules = JSON.parse(readFileSync('vercel.json', 'utf8')).headers;
const headers = Object.fromEntries(rules[0].headers.map(({ key, value }) => [key, value]));
const policy = headers['Content-Security-Policy'].replace(/; frame-ancestors [^;]+/, ''); // não vale em <meta>

const secure = () => ({
  name: 'wellread:politica', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
});
/** Escreve dist/_headers, os mesmos cabeçalhos no formato da Cloudflare. */
const hosting = () => {
  let out;
  return {
    name: 'wellread:cloudflare', apply: 'build',
    configResolved(c) { out = resolve(c.root, c.build.outDir); },
    closeBundle() { writeFileSync(join(out, '_headers'), cloudflareHeaders(rules)); },
  };
};
/** Escreve dist/sw.js com a lista dos arquivos do aplicativo, sem os livros da demonstração, que só vêm quando alguém entra nela; a versão muda quando qualquer um deles muda. */
const offline = () => {
  let out;
  return {
    name: 'wellread:offline', apply: 'build',
    configResolved(c) { out = resolve(c.root, c.build.outDir); },
    closeBundle() {
      // `_headers` é lido pela hospedagem e nunca servido: na lista, impediria a instalação.
      const files = readdirSync(out, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => !['sw.js', '_headers'].includes(f) && !f.startsWith('demo/') && !/\.woff$|LICENSE/.test(f) && statSync(join(out, f)).isFile()).sort();
      const sum = createHash('sha256'), model = readFileSync('scripts/sw.js', 'utf8');
      sum.update(model);
      for (const f of files) sum.update(f).update(readFileSync(join(out, f)));
      const list = ['./', ...files.filter((f) => f !== 'index.html')];
      writeFileSync(join(out, 'sw.js'), model.replace('__FILES__', () => JSON.stringify(list)).replace('__VERSION__', sum.digest('hex').slice(0, 12)));
    },
  };
};

// 'mpa': um arquivo que não existe responde 404, e não a página inicial. Os endereços do aplicativo ficam depois do #.
// `base`: o aplicativo mora na raiz do domínio.
export default { base: '/', appType: 'mpa', plugins: [secure(), offline(), hosting()], build: { assetsInlineLimit: 0 }, worker: { format: 'es' }, preview: { headers } };
