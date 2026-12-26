import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cloudflareHeaders } from '../scripts/headers.mjs';

const { headers: rules } = JSON.parse(readFileSync('vercel.json', 'utf8'));
test('os cabeçalhos de vercel.json saem inteiros no formato da Cloudflare', () => {
  const out = cloudflareHeaders(rules), blocks = out.trim().split('\n\n').map((b) => b.split('\n'));
  assert.deepEqual(blocks.map((b) => b[0]), ['/*', '/', '/sw.js']);
  assert.equal(blocks.flatMap((b) => b.slice(1)).length, rules.flatMap((r) => r.headers).length);
  assert.ok(blocks[0].some((l) => /^ {2}Content-Security-Policy: default-src 'none'/.test(l)));
  assert.doesNotMatch(out, /immutable/); // a Cloudflare põe os cabeçalhos também no 404: um arquivo que ainda não chegou sumiria por um ano
  assert.match(out, /\n\/\n {2}Cache-Control: .*no-transform/); // sem isto ela pode pôr o script de medição dela na página
  assert.ok(out.split('\n').every((l) => l.length < 2000)); // limite de lá
  assert.throws(() => cloudflareHeaders([{ source: '/(a|b)', headers: [] }]));
});
test('só arquivos: nenhum código, banco ou registro na configuração da Cloudflare', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  assert.deepEqual(Object.keys(config).sort(), ['$schema', 'assets', 'compatibility_date', 'dependencies_instrumentation', 'name', 'preview_urls', 'routes', 'send_metrics', 'workers_dev']);
  assert.equal(config.assets.not_found_handling, 'none');
});
