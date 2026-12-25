// Título, subtítulo, autor, editora e ano de um livro, a partir do que o arquivo traz. Sem tela e sem palpites:
// o nome do arquivo só é repartido quando há prova de onde uma parte acaba e a outra começa.
import { cleanAuthor, fold } from './catalog.js';

const SITES = /\s*[([]?\s*(?:z-?lib(?:rary)?(?:\.\w+)?|libgen(?:\.\w+)?|b-ok(?:\.\w+)?|1lib\.\w+|pdfdrive(?:\.com)?)\s*[)\]]?\s*$/i;
const PROGRAM = /^(user|usu[aá]rio|admin.*|unknown|anonymous|an[oô]nimo|autor|author|desconhecido|microsoft.*|adobe.*|calibre.*|pc|windows.*|\W*)$/i;
const JUNK_TITLE = /^(untitled|sem t[ií]tulo|microsoft \w+ - |documento?\d*$|apresenta[cç][aã]o\d*$|book$|cover$|capa$|layout)|\.(docx?|indd|qxd|pdf|tex|dvi|pptx?|rtf|odt|fm|p65)\s*$/i;
const words = (s) => fold(s).match(/[\p{L}\p{N}]+/gu) || [];
const strong = (s) => words(s).filter((w) => w.length > 2);
/** As mesmas palavras, em qualquer ordem: “Bonso, Jon” e “Jon Bonso”. */
const sameName = (a, b) => { const x = words(a), y = words(b); return x.length > 0 && x.length === y.length && x.every((w) => y.includes(w)); };
/** Um nome contém o outro: “Bonso” e “Jon Bonso”. */
const kin = (a, b) => { const x = strong(a), y = strong(b), [few, many] = x.length < y.length ? [x, y] : [y, x]; return few.length > 0 && few.every((w) => many.includes(w)); };
const tidy = (s) => s.replace(/\s+/g, ' ').replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '');

/** Nome do arquivo sem extensão, sublinhados, marca de cópia e selo do site de onde veio. */
export function cleanFile(name) {
  let s = (name || '').replace(/\.pdf$/i, '').replace(/_+/g, ' ');
  for (let was; was !== s;) { was = s; s = s.replace(SITES, '').replace(/\s*(?:\(\d{1,2}\)|- c[oó]pia|- copy)\s*$/i, ''); }
  return tidy(s);
}
const yearIn = (s) => { const y = +(/(?:^|\D)((?:1[5-9]|20)\d\d)(?!\d)/.exec(s || '')?.[1] || 0); return y && y <= new Date().getFullYear() + 1 ? y : 0; };

/** O que o nome do arquivo conta. `known`: autor declarado no PDF, que permite achar onde o título termina. */
export function fromFile(name, known = '') {
  const parts = (name || '').replace(/\.pdf$/i, '').replace(/_+/g, ' ').split(/\s+--\s+/);
  if (parts.length >= 4 && parts.slice(2).some((p) => /anna.?s archive|^[\da-f]{32}$/i.test(p))) {
    return { title: tidy(parts[0]), author: cleanAuthor(parts[1]), year: yearIn(parts[2]), publisher: /\p{L}{3}/u.test(parts[3]) && !/^(isbn|[\da-f]{32})/i.test(parts[3]) ? tidy(parts[3]) : '' };
  }
  const base = cleanFile(name), stamped = SITES.test((name || '').replace(/\.pdf$/i, '').replace(/_+/g, ' ')), out = { title: base, author: '', year: 0, publisher: '' };
  // “Título - Autor (Nome do autor)”: a repetição é a prova.
  const twice = /^(.+)\s[-–—]\s+([^()]+?)\s*\(([^()]+)\)$/.exec(base);
  if (twice && kin(twice[2], twice[3])) return { ...out, title: tidy(twice[1]), author: cleanAuthor(twice[3].length >= twice[2].length ? twice[3] : twice[2]) };
  const paren = /^(.+?)\s*\(([^()]+)\)$/.exec(base);
  if (paren && ((known && kin(paren[2], known)) || (stamped && /\p{L}/u.test(paren[2]) && !/edi[cç][aã]o|edition|vol/i.test(paren[2])))) return { ...out, title: tidy(paren[1]), author: cleanAuthor(paren[2]) };
  if (paren && /^\d{4}$/.test(paren[2].trim()) && yearIn(paren[2])) return { ...fromFile(paren[1], known), year: yearIn(paren[2]) };
  if (known) {
    const cuts = [...base.matchAll(/\s[-–—]\s+|\s+(?:by|por)\s+/gi)];
    const last = cuts.at(-1), first = cuts[0];
    if (last && sameName(base.slice(last.index + last[0].length), known)) return { ...out, title: tidy(base.slice(0, last.index)), author: known };
    if (first && /[-–—]/.test(first[0]) && sameName(base.slice(0, first.index), known)) return { ...out, title: tidy(base.slice(first.index + first[0].length)), author: known };
  }
  return out;
}

/** “Título: um subtítulo longo”. Com menos de três palavras depois dos dois-pontos, é parte do nome: “Grande sertão: veredas”. */
export function splitTitle(full) {
  const m = /^(.{3,}?)\s*(?::\s+|\s[–—]\s+)(.+)$/.exec(full);
  if (!m || words(m[2]).length < 3 || /^(cap[ií]tulo|chapter|parte?|vol(ume)?|livro|book)\b/i.test(m[1])) return { title: full, subtitle: '' };
  return { title: tidy(m[1]), subtitle: tidy(m[2]) };
}

const authorOf = (name) => { const a = cleanAuthor(Array.isArray(name) ? name.join('; ') : name); return PROGRAM.test(a) || a.length > 120 || JUNK_TITLE.test(a) ? '' : a; };

/**
 * `info`: o que o PDF declara ({ title, author, publisher, date }). `heads`: títulos das primeiras páginas. `text`: o começo do livro.
 * O título declarado só vale quando o arquivo ou a primeira página o confirmam: muitos PDFs guardam o de outro documento.
 */
export function describe({ fileName, info = {}, heads = [], text = '' }) {
  const known = authorOf(info.author), file = fromFile(fileName, known), said = tidy(info.title || '');
  const good = said.length > 2 && said.length < 250 && strong(said).some((w) => /\p{L}{3}/u.test(w)) && !JUNK_TITLE.test(said);
  const agrees = (a, b) => { const x = strong(a), y = strong(b), hits = x.filter((w) => y.includes(w)).length; return x.length > 0 && hits >= Math.ceil(Math.min(x.length, Math.max(1, y.length)) * 0.6); };
  const spoken = /\p{L}{3}/u.test(file.title);
  let title = file.title;
  if (good && ((spoken && agrees(said, file.title)) || heads.some((b) => agrees(said, b)))) title = said;
  else if (!spoken) title = heads.find((b) => b.length > 5 && b.length < 120) || (good ? said : title);
  if (known && title === said) title = fromFile(title, known).title;
  const published = /(?:©|\(c\)|copyright)\D{0,24}((?:19|20)\d\d)/i.exec(text)?.[1], house = /\b(?:Published by|Publicado (?:por|pela)|Editora:)\s+(\p{Lu}[\p{L}\p{N}’'& -]{2,40})/u.exec(text)?.[1];
  return {
    ...splitTitle(title || 'Sem nome'), author: known || authorOf(file.author),
    publisher: tidy([info.publisher].flat().find((p) => p && !PROGRAM.test(p)) || file.publisher || house || '').slice(0, 80),
    year: file.year || yearIn(published) || yearIn([info.date].flat()[0]) || 0,
  };
}

/** O título que as versões anteriores davam: serve para saber se a pessoa já o corrigiu. */
export function oldTitle(fileName, blocks) {
  const name = (fileName || '').replace(/\.pdf$/i, '').replace(/_+/g, ' ').trim(), head = blocks.slice(0, 12).find((b) => /^h/.test(b.kind) && b.text.length > 5 && b.text.length < 120);
  return (!(name.match(/\p{L}{3,}/gu) || []).length && head?.text) || name || 'Sem nome';
}
