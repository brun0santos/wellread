import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, fromFile, cleanFile, splitTitle, oldTitle } from '../src/names.js';

const of = (fileName, info, more) => { const { title, author } = describe({ fileName, info, ...more }); return [title, author]; };

test('autor repetido no nome do arquivo sai do título', () => {
  assert.deepEqual(of('AWS Certified Solutions Architect Associate - Jon Bonso (Jon Bonso).pdf'), ['AWS Certified Solutions Architect Associate', 'Jon Bonso']);
  assert.deepEqual(of('Clean Code - Martin (Robert C. Martin) (z-lib.org).pdf'), ['Clean Code', 'Robert C. Martin']);
  assert.deepEqual(of('Vidas secas (Graciliano Ramos) (Z-Library).pdf'), ['Vidas secas', 'Graciliano Ramos']);
  assert.deepEqual(of('Chip Huyen - AI Engineering.pdf', { author: 'Huyen, Chip' }), ['AI Engineering', 'Huyen, Chip']);
  assert.deepEqual(of('AI_Engineering_by_Chip_Huyen (1).pdf', { author: 'Chip Huyen;' }), ['AI Engineering', 'Chip Huyen']);
});
test('sem prova, o nome fica inteiro', () => {
  for (const name of ['Física - Mecânica', 'Cálculo (volume 1)', 'Lei 8.112 - comentada', 'Relatório final (revisado)', 'Romeu e Julieta - ato II']) assert.deepEqual(of(`${name}.pdf`), [name, '']);
  assert.deepEqual(of('Física - Mecânica.pdf', { author: 'Ana Lima' }), ['Física - Mecânica', 'Ana Lima']);
});
test('o título declarado só vale se o arquivo ou a primeira página confirmam', () => {
  assert.deepEqual(of('designing-data-intensive-applications.pdf', { title: 'Designing Data-Intensive Applications', author: 'Martin Kleppmann' }), ['Designing Data-Intensive Applications', 'Martin Kleppmann']);
  assert.equal(of('Dom Casmurro.pdf', { title: 'Modelo de tese ABNT' })[0], 'Dom Casmurro');
  assert.equal(of('Dom Casmurro.pdf', { title: 'Microsoft Word - casmurro_final.docx' })[0], 'Dom Casmurro');
  assert.equal(of('2301.04567v2.pdf', { title: 'Attention Is All You Need' }, { heads: ['Attention Is All You Need'] })[0], 'Attention Is All You Need');
  assert.equal(of('scan0001.pdf', { title: 'untitled' }, { heads: [] })[0], 'scan0001');
  assert.equal(of('123.pdf', {}, { heads: ['Introdução às redes'] })[0], 'Introdução às redes');
});
test('subtítulo só quando é mesmo uma frase', () => {
  assert.deepEqual(splitTitle('Rápido e devagar: duas formas de pensar'), { title: 'Rápido e devagar', subtitle: 'duas formas de pensar' });
  for (const t of ['Grande sertão: veredas', 'Cálculo: volume 1', 'Capítulo 3: o fim de tudo isso']) assert.equal(splitTitle(t).title, t);
});
test('editora e ano: do nome, do XMP ou da página de direitos; data de criação não é publicação', () => {
  const a = fromFile("Clean Code -- Robert C. Martin -- 1st, 2008 -- Prentice Hall -- 9780132350884 -- 0123456789abcdef0123456789abcdef -- Anna’s Archive.pdf");
  assert.deepEqual(a, { title: 'Clean Code', author: 'Robert C. Martin', year: 2008, publisher: 'Prentice Hall' });
  const b = describe({ fileName: 'AI Engineering.pdf', text: 'Copyright © 2025 Developer Experience Advisory LLC. Published by O’Reilly Media, Inc., 1005 Gravenstein' });
  assert.deepEqual([b.year, b.publisher], [2025, 'O’Reilly Media']);
  assert.equal(describe({ fileName: 'Notas.pdf' }).year, 0);
  assert.deepEqual([describe({ fileName: 'Ensaios (1998).pdf' }).title, describe({ fileName: 'Ensaios (1998).pdf' }).year], ['Ensaios', 1998]);
});
test('nome limpo, nunca vazio', () => {
  assert.equal(cleanFile('meu_livro (2).pdf'), 'meu livro');
  assert.equal(describe({ fileName: '.pdf' }).title, 'Sem nome');
  assert.equal(oldTitle('a_b livro.pdf', []), 'a b livro');
});
