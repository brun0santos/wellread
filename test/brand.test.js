import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { NAME, DESCRIPTION, SLOGAN, MARK, REPOSITORY, LICENSE, projectLinks } from '../src/brand.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const sources = () => readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((f) => /\.(js|css)$/.test(f)).map((f) => [f, read(`src/${f}`)]);

test('sem repositório válido não há links', () => {
  for (const x of ['', 'https://github.com/', 'https://github.com/so-dono', 'http://github.com/a/b', 'https://example.com/a/b', 'javascript:alert(1)']) assert.equal(projectLinks(x), null, x);
});
test('cada destino é uma página do repositório', () => {
  const l = projectLinks('https://github.com/dono/projeto.git', 'LICENSE');
  assert.equal(l.home, 'https://github.com/dono/projeto');
  assert.equal(l.license, 'https://github.com/dono/projeto/blob/HEAD/LICENSE');
  for (const v of Object.values(l)) assert.ok(v.startsWith(l.home));
  assert.equal(projectLinks('https://github.com/dono/projeto/', '').license, undefined);
  for (const [k, f] of [['issue', 'bug_report.yml'], ['feature', 'feature_request.yml']]) { assert.ok(l[k].endsWith(f)); assert.ok(existsSync(new URL(`../.github/ISSUE_TEMPLATE/${f}`, import.meta.url))); }
  assert.ok(existsSync(new URL('../CONTRIBUTING.md', import.meta.url)));
});
test('configuração oficial coerente', () => {
  if (REPOSITORY) assert.ok(projectLinks(REPOSITORY));
  if (LICENSE) assert.ok(existsSync(new URL(`../${LICENSE}`, import.meta.url)));
});
test('página, manifesto e pacote dizem o mesmo que brand.js', () => {
  const page = read('index.html'), app = JSON.parse(read('public/manifest.webmanifest')), pack = JSON.parse(read('package.json'));
  assert.ok(page.includes(`<title>${NAME}</title>`) && page.includes(DESCRIPTION) && page.includes(SLOGAN) && page.includes(MARK.thick) && page.includes(MARK.thin));
  assert.deepEqual([app.name, app.description, pack.name, pack.description], [NAME, DESCRIPTION, NAME.toLowerCase(), DESCRIPTION]);
  for (const i of app.icons) assert.ok(existsSync(new URL(`../public/${i.src}`, import.meta.url)), i.src);
  assert.ok(read('public/brand/icon.svg').includes(MARK.thick), 'rode npm run brand');
});
test('os endereços de armazenamento não mudam: neles estão os livros e as preferências', () => {
  assert.match(read('src/db.js'), /indexedDB\.open\(own\('clareia'\), STEPS\.length\)/); assert.match(read('src/covers.js'), /indexedDB\.open\(own\('clareia-capas'\), 1\)/);
  assert.match(read('src/settings.js'), /KEY = 'clareia2'/); assert.match(read('src/library.js'), /KEY = 'clareia-estante'/); assert.match(read('public/theme.js'), /getItem\('clareia2'\)/);
});
test('a marca antiga não aparece em textos', () => {
  for (const [f, s] of sources()) for (const line of s.split('\n')) if (/Clareia/.test(line.replace(/\/\/.*$/, ''))) assert.fail(`${f}: ${line.trim()}`);
});
