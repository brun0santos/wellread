import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getDocument, OPS, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readPage, buildBlocks, guessLang } from '../src/extract.js';
import { remapper } from '../src/remap.js';

async function load(name) {
  const data = new Uint8Array(readFileSync(new URL(`./pdfs/${name}.pdf`, import.meta.url)));
  const task = getDocument({ data, verbosity: 0, fontExtraProperties: true, standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' });
  const pdf = await task.promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) pages.push(await readPage(await pdf.getPage(i), { OPS, Util }, pdf));
  await task.destroy();
  const blocks = buildBlocks(pages);
  if (process.env.DUMP) for (const b of blocks) console.log(b.page, b.kind, JSON.stringify(b.text), b.spans?.length ? b.spans : '');
  return blocks;
}

test('duas colunas: ordem, títulos, parágrafos e cabeçalho', async () => {
  const blocks = await load('colunas');
  assert.deepEqual(blocks.filter((b) => /^h/.test(b.kind)).map((b) => b.text), [
    'Conforto visual na leitura de documentos digitais', '1. Introdução', '2. Método', '3. Resultados', '4. Conclusão',
  ]);
  const p = blocks.filter((b) => b.kind === 'p');
  assert.equal(p.length, 44);
  p.forEach((b) => assert.match(b.text, /^(A leitura|Pesquisadores|O comprimento|As lâminas).*(frequência|seguinte|maioria|lê)\.$/));
  assert.equal(new Set(p.map((b) => b.text)).size, 4, 'hifenização desfeita por igual');
  assert.equal(blocks.filter((b) => b.kind === 'li').length, 3);
  assert.ok(!blocks.some((b) => /Revista Brasileira/.test(b.text)));
  assert.equal(guessLang(blocks), 'pt-BR');
});

test('relatório: tabela e imagem viram figuras, negrito é mantido', async () => {
  const blocks = await load('relatorio');
  const figs = blocks.filter((b) => b.kind === 'fig');
  assert.equal(figs.length, 2);
  assert.ok(figs[0].table);
  assert.match(figs[0].text, /18 pt\s+201\s+2/);
  const first = blocks[1];
  assert.deepEqual(first.spans.map(([s, e, k]) => [first.text.slice(s, e).trim(), k]), [['resumo importante', 1], ['observação', 2]]);
  assert.equal(blocks[blocks.indexOf(figs[1]) + 1].text, 'Depois da figura o texto continua normalmente.');
});

test('título de capítulo no topo não é confundido com cabeçalho repetido', () => {
  const line = (str, y, size) => ({ str, x: 50, y, w: str.length * size * 0.5, size, bold: false, italic: false });
  const pages = [1, 2, 3, 4].map((n) => ({
    width: 600, height: 800, images: [],
    items: [line('Meu livro', 20, 9), line(`Capítulo ${n}`, 60, 18), line('Era uma vez um texto comum que segue por aqui.', 120, 11), line(`${n}`, 780, 9)],
  }));
  assert.deepEqual(buildBlocks(pages).slice(0, 4).map((b) => b.text), ['Capítulo 1', 'Era uma vez um texto comum que segue por aqui.', 'Capítulo 2', 'Era uma vez um texto comum que segue por aqui.']);
});

test('cada linha do texto sabe onde fica na página', async () => {
  const blocks = await load('colunas');
  for (const b of blocks.filter((x) => x.lines)) {
    b.lines.forEach(([s, page, x0, x1, top, bottom], k) => {
      assert.ok(s === 0 || s > b.lines[k - 1][0]);
      assert.ok(s < b.text.length && page >= b.page && x1 > x0 && bottom > top);
      assert.ok(s === 0 || b.text[s] !== ' ', 'linha começa em uma letra');
    });
  }
});

test('parágrafo que continua na outra página guarda as duas posições', () => {
  const line = (str, y) => ({ str, x: 50, y, w: 400, size: 11, bold: false, italic: false });
  const page = (items) => ({ width: 600, height: 800, images: [], items });
  const [b] = buildBlocks([page([line('Esta frase começa em uma página e só', 400)]), page([line('termina na seguinte.', 100)])]);
  assert.equal(b.text, 'Esta frase começa em uma página e só termina na seguinte.');
  assert.deepEqual(b.lines.map((l) => [b.text.slice(l[0]).split(' ')[0], l[1]]), [['Esta', 1], ['termina', 2]]);
});

const of = (blocks, kind) => blocks.filter((b) => b.kind === kind);
test('livro técnico: código, diagrama, citação, nota, legenda, lista e links', async () => {
  const blocks = await load('tecnico');
  const [code, long] = of(blocks, 'code');
  assert.match(code.text, /^class No:\n    def __init__\(self, valor\):\n        self\.valor = valor      # conteúdo\n        self\.prox = None\n\ndef percorre/);
  assert.match(code.text, /\n            print\(no\.valor\)\n        no = no\.prox$/);
  assert.match(long.text, /^linha_0 .*\n    linha_1 .*\n        linha_2 /);
  assert.deepEqual(of(blocks, 'num').map((b) => b.text), ['Capítulo 1', 'Capítulo 2']);
  assert.deepEqual(of(blocks, 'h1').map((b) => b.text), ['Fundamentos de estruturas de dados', 'Árvores e buscas']);
  assert.deepEqual(of(blocks, 'li').map((b) => [b.text, b.level || 0]), [['• Primeiro item, curto', 0], ['• Subitem com recuo maior', 1], ['• Segundo item da mesma lista', 0]]);
  assert.match(of(blocks, 'quote').map((b) => b.text).join('|'), /^Programas devem[^|]*necessária\.$/);
  assert.match(of(blocks, 'note').map((b) => b.text).join('|'), /^1\. Esta é uma nota[^|]*$/);
  assert.equal(of(blocks, 'cap').length, 2);
  const figs = of(blocks, 'fig');
  assert.deepEqual(figs.map((b) => [!!b.drawing, b.table]), [[true, false], [false, true]]);
  assert.match(figs[0].text, /Nó A.*Nó C/);
  const p = blocks[2], marks = (bit) => p.spans.filter((s) => s[2] & bit).map(([s, e]) => p.text.slice(s, e));
  assert.deepEqual([marks(8), marks(16)], [['1', '2'], ['2']]);
  assert.ok(marks(4).includes('insere()'));
  assert.deepEqual([...new Set(p.links.map((l) => l[2]))], ['https://example.com/guia', 4]);
  blocks.filter((b) => b.lines).forEach((b) => b.lines.forEach(([s]) => assert.notEqual(b.text[s], ' ')));
});

test('texto datilografado do começo ao fim não vira código', () => {
  const items = Array.from({ length: 12 }, (_, k) => ({ str: 'uma linha comum de carta datilografada', x: 50, y: 100 + k * 14, w: 230, size: 10, mono: true }));
  assert.ok(!buildBlocks([{ width: 600, height: 800, images: [], items }]).some((b) => b.kind === 'code'));
});

test('equação em linha própria vira recorte e não muda a ordem do texto', () => {
  const line = (str, y, x = 50, more) => ({ str, x, y, w: str.length * 5, size: 11, ...more });
  const blocks = buildBlocks([{ width: 600, height: 800, images: [], items: [
    line('A energia de um corpo em repouso vem da relação conhecida de todos', 100), line('E = mc', 130, 250, { math: true }), line('onde a letra m indica a massa do corpo medida em quilogramas aqui.', 160)] }]);
  assert.deepEqual(blocks.map((b) => [b.kind, !!b.math]), [['p', false], ['fig', true], ['p', false]]);
});

test('página só com desenho aparece inteira em vez de sumir', () => {
  const line = { str: 'Texto comum da primeira página deste livro.', x: 50, y: 100, w: 230, size: 11 };
  const blocks = buildBlocks([{ width: 600, height: 800, images: [], items: [line] }, { width: 600, height: 800, images: [], items: [], paths: [{ x: 5, y: 5, w: 590, h: 790, fancy: true }] }, { width: 600, height: 800, images: [], items: [] }]);
  assert.deepEqual(blocks.map((b) => [b.page, b.kind, !!b.whole]), [[1, 'p', false], [2, 'fig', true]]);
});

test('notas e posição são reencontradas quando os blocos mudam de número', () => {
  const block = (i, page, text, kind = 'p') => ({ i, kind, page, text, spans: [], lines: [[0, page, 0, 100, 0, 10]] });
  const before = [block(0, 1, 'Capítulo 1 Começo'), block(1, 1, 'O gato dorme no sofá.'), block(2, 2, 'O gato dorme no tapete novo.')];
  const after = [block(0, 1, 'Capítulo 1', 'num'), block(1, 1, 'Começo', 'h1'), block(2, 1, 'O gato dorme no sofá.'), block(3, 2, 'Nota nova'), block(4, 2, 'O gato dorme no tapete novo.')];
  const map = remapper(before, after);
  assert.deepEqual(map.part({ b: 2, s: 2, e: 12 }), [{ b: 4, s: 2, e: 12 }], 'a frase repetida certa, na página certa');
  assert.deepEqual(map.part({ b: 0, s: 0, e: 17 }), [{ b: 0, s: 0, e: 10 }, { b: 1, s: 0, e: 6 }]);
  assert.deepEqual(map.point(2, 7), { i: 4, off: 7 });
});

/* Casos vistos em livros reais, refeitos com dados pequenos. */
const word = (str, x, y, more) => ({ str, x, y, w: str.length * 5, size: 11, ...more });
const sheet = (items, more) => ({ width: 600, height: 800, images: [], paths: [], links: [], items, ...more });

test('chamada de nota só se liga quando há uma única resposta', () => {
  const ref = (y) => word('3', 302, y - 5, { size: 6, w: 3 });
  const note = (y, str = '3 Texto da nota explicativa.') => word(str, 50, y, { size: 8 });
  const page = (...more) => buildBlocks([sheet([word('Uma frase qualquer que termina com uma chamada aqui.', 40, 100, { w: 262 }), ref(100), word('Outra linha comum do mesmo livro, bem mais comprida do que a nota.', 40, 160), ...more])]);
  const linked = page(note(700));
  assert.deepEqual(linked[0].refs.map(([s, e, i]) => [linked[0].text.slice(s, e), linked[i].kind, linked[i].text]), [['3', 'note', '3 Texto da nota explicativa.']]);
  assert.ok(!page(note(700, '4 Texto de outra nota.')).some((b) => b.refs), 'número sem nota');
  assert.ok(!page(note(660), note(700, '3 Outra nota com o mesmo número.')).some((b) => b.refs), 'duas notas iguais');
});

test('figura baixa com moldura fica, e a moldura vai junto', () => {
  const line = (x, y, w, h) => ({ x, y, w, h, fancy: false });
  const blocks = buildBlocks([sheet([word('Um parágrafo antes da figura.', 50, 100), word('Figura 1-1. Uma frase em pedaços.', 50, 160), word('Figura 1-1 mostra como a frase foi dividida pelo programa.', 50, 200)], {
    images: [{ x: 120, y: 125, w: 216, h: 10 }], paths: [line(50, 120, 360, 0), line(50, 140, 360, 0), line(50, 120, 0, 20), line(410, 120, 0, 20)] })]);
  assert.deepEqual(blocks.map((b) => b.kind), ['p', 'fig', 'cap', 'p']);
  assert.deepEqual(blocks[1].box, { x: 49, y: 119, w: 362, h: 22 });
});

test('fração no meio da frase fica como no original, sem virar cacos', () => {
  const blocks = buildBlocks([sheet([word('Um parágrafo comum antes da linha com fração no meio.', 50, 100), word('o valor de', 50, 130), word('N', 108, 125, { size: 6, w: 4 }), word('C', 108, 136, { size: 6, w: 4 }), word('cresce com o tempo.', 120, 130), word('Um parágrafo comum depois da linha com fração no meio.', 50, 160)], { paths: [{ x: 106, y: 127, w: 8, h: 0, fancy: false }] })]);
  assert.deepEqual(blocks.map((b) => [b.kind, !!b.math]), [['p', false], ['fig', true], ['p', false]]);
  assert.equal(blocks[1].text, 'o valor de N C cresce com o tempo.');
});

test('hífen de palavra composta fica; o de quebra de linha sai', () => {
  const [b] = buildBlocks([sheet([word('Uma tarefa domain-specific em outra lín-', 50, 100, { w: 400 }), word('gua pede um modelo domain-', 50, 114, { w: 400 }), word('specific para textos que são non-', 50, 128, { w: 400 }), word('English.', 50, 142)])]);
  assert.equal(b.text, 'Uma tarefa domain-specific em outra língua pede um modelo domain-specific para textos que são non-English.');
});

test('tabela com texto comprido nas células não é confundida com quadro de texto', () => {
  const line = (x, y, w, h) => ({ x, y, w, h, fancy: false });
  const cell = (x, y) => ({ str: 'uma linha comprida de texto', x, y, w: 180, size: 9 });
  const rows = [0, 1].flatMap((r) => [50, 250, 450].map((x) => line(x, 100 + r * 60, 0, 60)));
  const blocks = buildBlocks([sheet([word('Um parágrafo antes da tabela.', 50, 60), ...[115, 130, 145, 175, 190, 205].flatMap((y) => [cell(60, y), cell(260, y)]), word('Um parágrafo depois da tabela.', 50, 270)], {
    paths: [...rows, line(50, 100, 400, 0), line(50, 160, 400, 0), line(50, 220, 400, 0)] })]);
  assert.deepEqual(blocks.map((b) => [b.kind, !!b.table]), [['p', false], ['fig', true], ['p', false]]);
});
