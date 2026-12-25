import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { crc32 as zlibCrc } from 'node:zlib';
import { Sha256, crc32, fingerprint } from '../src/bytes.js';
import { zip, unzip, jsonEntry } from '../src/zip.js';
import { plainText, safeLink, looksLikePdf, cleanDoc, cleanNote, cleanDay, cleanText } from '../src/safe.js';
import { tidy, oneOf, keyOf, flag, between, group } from '../src/prefs.js';

const noise = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 7919 + (i >> 3) * 31) & 255);
test('SHA-256 aos pedaços é igual ao oficial, em qualquer corte', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100003]) {
    const b = noise(n), want = createHash('sha256').update(b).digest('hex');
    for (const cut of [1, 7, 64, 100, n || 1]) { if (n / cut > 5000) continue; const s = new Sha256(); for (let i = 0; i < n; i += cut) s.update(b.subarray(i, i + cut)); assert.equal(s.hex(), want, `${n}/${cut}`); }
  }
});
test('a identidade do livro é a mesma das versões anteriores', async () => {
  const b = noise(9 * 1024 * 1024 + 5), old = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b)).slice(0, 12)].map((x) => x.toString(16).padStart(2, '0')).join('');
  assert.equal(await fingerprint(new Blob([b])), old);
});
test('CRC-32 confere', () => { const b = noise(5000); assert.equal(crc32(b), zlibCrc(b)); assert.equal(crc32(b.subarray(900), crc32(b.subarray(0, 900))), zlibCrc(b)); });
test('ZIP: escreve e lê, com acentos e arquivo vazio', async () => {
  const b = noise(3000), z = await unzip(zip([jsonEntry('a.json', { título: 'ação' }), { name: 'livros/É.pdf', blob: new Blob([b]), crc: crc32(b) }, { name: 'vazio', blob: new Blob([]), crc: 0 }]));
  assert.deepEqual([...z.keys()], ['a.json', 'livros/É.pdf', 'vazio']);
  assert.deepEqual(JSON.parse(await (await z.get('a.json').open()).text()), { título: 'ação' });
  assert.deepEqual(new Uint8Array(await (await z.get('livros/É.pdf').open()).arrayBuffer()), b);
});
test('ZIP estragado é recusado', async () => {
  const whole = zip([jsonEntry('a.json', { a: 1 })]);
  for (const x of [new Blob([]), new Blob([noise(500)]), whole.slice(0, whole.size - 30), whole.slice(20)]) await assert.rejects(async () => { for (const e of (await unzip(x)).values()) await e.open(); });
});
test('metadados sem controle nem disfarce', () => { assert.equal(plainText('a\u0000b\u202Efdp.exe\n c'), 'a b fdp.exe c'); assert.equal(plainText('x'.repeat(999)).length, 300); });
test('só links comuns', () => {
  for (const x of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'blob:http://x', 'vbscript:x', '', null, 3]) assert.equal(safeLink(x), null);
  for (const x of ['https://a.com/b', 'http://a.com', 'mailto:a@b.c']) assert.ok(safeLink(x));
});
test('PDF pelo conteúdo, não pelo nome', async () => { assert.equal(await looksLikePdf(new Blob(['%PDF-1.7'])), true); assert.equal(await looksLikePdf(new Blob(['<html>'])), false); assert.equal(await looksLikePdf(new Blob([])), false); });
const ID = 'abcdef0123456789abcdef01', ids = new Set([ID]), book = { id: ID, title: 'T', pages: 9 };
test('livro de backup: só entram campos conhecidos e no formato certo', () => {
  const bad = { password: 'x', cover: 'javascript:1', ratio: '1;background:url(//x)', page: 40, dye: { v: 3, main: 'url(//x)"', second: '#000000', ink: '#000000' }, private: true, cloth: 50, trim: { x: 0, y: 0, w: 0, h: 'a' }, qualquer: 1 };
  const c = cleanDoc({ ...book, ...bad });
  for (const k of Object.keys(bad)) assert.ok(!(k in c), k);
  for (const x of [null, {}, { ...book, id: '../x' }, { ...book, id: '__proto__' }, { ...book, id: 'privada123' }, { ...book, pages: 0 }, { ...book, pages: 1.5 }, { ...book, title: 3 }]) assert.equal(cleanDoc(x), null);
});
test('livro de backup: nada do que o aplicativo grava se perde', () => {
  const full = { ...book, lang: 'pt-BR', subtitle: 's', author: 'a', publisher: 'p', fileName: 'f.pdf', shelf: 'x', chapter: 'c', meta: 1, year: 1899, ratio: 1.4, dye: { v: 3, main: '#e7e1d3', second: '#aba79d', ink: '#2a2119' }, cloth: 9, trim: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, fav: true, locked: true, pos: 3, off: 2, pct: 40, page: 4, left: 13, opened: 2, added: 1, edited: ['title'], marks: [1, 2] };
  assert.deepEqual(cleanDoc(full), full);
});
test('notas de backup', () => {
  const note = { id: 'n1', doc: ID, color: 'g', alpha: 0.35, note: 'uma\nduas', text: 't', page: 2, parts: [{ b: 0, s: 1, e: 4 }], created: 5 };
  const ink = { id: 'n2', doc: ID, kind: 'ink', page: 1, tool: 'pena', color: 'azul', size: 1.7, alpha: 0.65, points: [[0.1, 0.2], [0.3, 0.4]], created: 5 };
  const mark = { id: `fita:${ID}:3`, doc: ID, kind: 'mark', page: 3, label: 'iii', name: 'n', chapter: 'c', created: 1, updated: 2 };
  for (const n of [note, ink, mark, { ...ink, tool: 'marca', color: 'p' }]) assert.deepEqual(cleanNote(n, ids), n);
  assert.ok(cleanNote({ id: 'n3', doc: ID, kind: 'ink', page: 1, tool: 'y', points: [[0, 0]] }, ids)); // traço de antes de haver cor
  for (const x of [{ ...note, doc: 'outro' }, { ...note, parts: [] }, { ...note, parts: [{ b: -1, s: 0, e: 1 }] }, { ...note, parts: [null] }, { ...ink, points: undefined }, { ...ink, points: ['a'] }, { ...ink, color: 'zz' }, { ...ink, color: '__proto__' }, { ...ink, tool: 'constructor' }, { ...mark, page: 'x' }]) assert.equal(cleanNote(x, ids), null);
  assert.equal(cleanNote({ ...note, color: '"x' }, ids).color, 'y');
  assert.deepEqual(cleanNote({ ...ink, points: [[1e9, -1e9]] }, ids).points, [[1.5, -0.5]]);
  assert.deepEqual(cleanDay({ id: 'x', doc: ID, day: '2026-12-25', at: 1, z: 1 }, ids), { id: `${ID}:2026-12-25`, doc: ID, day: '2026-12-25', at: 1 });
  assert.equal(cleanDay({ doc: ID, day: '25/12' }, ids), null);
});
test('texto de backup nunca vale como o do livro', () => {
  const t = cleanText({ id: ID, format: 6, blocks: [{ i: 7, kind: 'fig" onclick', page: 1, text: 'a', box: { w: '1;position:fixed', h: 1 }, links: [[0, 1, 'https://mal.example']], lines: [[0, 1, 1, 2, 3, 4], ['x']] }] }, ID);
  assert.deepEqual(t, { id: ID, format: 0, blocks: [{ i: 0, kind: 'p', page: 1, text: 'a', lines: [[0, 1, 1, 2, 3, 4]] }] });
  for (const x of [null, { id: 'b', blocks: [] }, { id: ID, blocks: [{ kind: 'p' }] }, { id: ID, blocks: [null] }]) assert.equal(cleanText(x, ID), null);
});
test('ZIP: nomes repetidos, bytes compartilhados, tamanho falso e conteúdo trocado são recusados', async () => {
  const b = noise(4000), make = () => zip([{ name: 'a', blob: new Blob([b]), crc: crc32(b) }, { name: 'b', blob: new Blob([b]), crc: crc32(b) }]).arrayBuffer();
  const edit = async (fn) => { const raw = await make(), v = new DataView(raw), dir = v.getUint32(raw.byteLength - 6, true); fn(v, dir, new Uint8Array(raw)); return unzip(new Blob([raw])); };
  assert.equal((await edit(() => {})).size, 2);
  await assert.rejects(edit((v, dir) => v.setUint32(dir + 47 + 42, 0, true)), 'mesmos bytes');
  await assert.rejects(edit((v, dir, u) => { u[dir + 47 + 46] = 97; }), 'mesmo nome');
  await assert.rejects(edit((v, dir) => v.setUint32(dir + 47 + 24, 4500, true)), 'invade o índice');
  const swapped = await edit((v, dir, u) => { u[100] ^= 1; });
  await assert.rejects(swapped.get('a').bytes(1e6)); assert.deepEqual(await swapped.get('b').bytes(1e6), b); await assert.rejects(swapped.get('b').bytes(10));
  const long = await edit((v) => v.setUint16(4031 + 28, 5000, true)); // cabeçalho local que empurra os dados para fora
  await assert.rejects(long.get('b').open());
});
test('preferências: o que não é reconhecido fica no padrão', () => {
  const base = { a: 'x', n: 5, on: true, in: { k: 1 } }, rules = { a: keyOf({ x: 1, y: 1 }), n: between(1, 10), on: flag, in: group({ k: 1 }, { k: oneOf(1, 2) }) };
  assert.deepEqual(tidy(base, { a: 'y', n: 99, on: false, in: { k: 2, z: 1 }, outro: 1 }, rules), { a: 'y', n: 10, on: false, in: { k: 2 } });
  assert.deepEqual(tidy(base, JSON.parse('{"a":"constructor","n":"9","on":1,"in":null,"__proto__":{"mal":1}}'), rules), base);
  assert.equal(tidy(base, JSON.parse('{"__proto__":{"mal":1}}'), rules).mal, undefined);
  for (const x of [null, 3, 'a', []]) assert.deepEqual(tidy(base, x, rules), base);
});
