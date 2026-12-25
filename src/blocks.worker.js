// Montar parágrafos, títulos e tabelas de um livro inteiro leva tempo: acontece fora da tela.
import { buildBlocks, guessLang } from './extract.js';

onmessage = ({ data: { id, pages } }) => {
  try {
    const blocks = buildBlocks(pages);
    postMessage({ id, blocks, lang: guessLang(blocks) });
  } catch (e) { postMessage({ id, error: String(e?.stack || e) }); }
};
