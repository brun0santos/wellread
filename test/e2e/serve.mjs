// Servidor estático para os testes: os arquivos publicados e os cabeçalhos de vercel.json, nada mais. Só atende este computador.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';

const root = resolve(process.env.WELLREAD_DIST || 'dist'), rules = JSON.parse(readFileSync('vercel.json', 'utf8')).headers.map((r) => [new RegExp(`^${r.source}$`), r.headers]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
createServer((req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = resolve(root, `.${path === '/' ? '/index.html' : path}`);
    if (!file.startsWith(root + sep)) throw new Error('fora da pasta');
    for (const [rule, list] of rules) if (rule.test(path)) for (const { key, value } of list) if (key !== 'Strict-Transport-Security') res.setHeader(key, value);
    let body = readFileSync(file);
    // Para o teste de atualização: a mesma versão, com outro número.
    if (path === '/sw.js' && /nova=1/.test(req.headers.cookie || '')) body = body.toString().replace(/wellread-app-(\w+)/, 'wellread-app-$1b');
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch { res.statusCode = 404; res.end(); }
}).listen(+process.argv[2] || 4391, '127.0.0.1');
