import { INKS } from './ink.js';
import { CLOTHS } from './cloth.js';
import { markId } from './catalog.js';

// O que vem de fora (PDFs, nomes de arquivo, backups) é dado, nunca instrução. Aqui ele é conferido antes de entrar.

/** Texto de metadado: sem caracteres de controle nem inversores de direção, que servem para disfarçar nomes. */
export const plainText = (s, max = 300) => `${s ?? ''}`.replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const plainFields = (o, keys = ['title', 'subtitle', 'author', 'publisher', 'fileName']) => ({ ...o, ...Object.fromEntries(keys.filter((k) => typeof o[k] === 'string').map((k) => [k, plainText(o[k])])) });

/** Só endereços da web e de e-mail; o resto (javascript:, file:, data:) vira texto comum. */
export function safeLink(address) {
  try { const url = new URL(address); return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url : null; } catch { return null; }
}

/** Um PDF traz “%PDF-” no primeiro kilobyte. A extensão e o tipo informado não provam nada. */
export async function looksLikePdf(file) {
  if (!file.size) return false;
  return new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer()).includes('%PDF-');
}

/* ---------- backups ----------
   Um backup pode ter sido feito por outra pessoa. Cada registro é montado de novo, só com os campos conhecidos e no formato
   esperado: o que não está nas listas abaixo não entra. Campo novo gravado pelo aplicativo precisa ser acrescentado aqui. */

const BOOK = /^[\da-f]{24}$/; // o que `fingerprint` produz
const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const when = (v) => (num(v, 0, 1e14) ? v : null);
const words = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const MARKERS = ['y', 'g', 'p', 'b'], COLOUR = /^#[\da-f]{6}$/i;
/** Copia de `from` os campos que passam na conferência. */
const pick = (from, rules) => Object.fromEntries(Object.entries(rules).filter(([k, ok]) => Object.hasOwn(from, k) && ok(from[k])).map(([k]) => [k, from[k]]));

const DOC = {
  pages: (v) => whole(v, 1, 1e6), meta: (v) => whole(v, 0, 1e4), year: (v) => whole(v, 0, 9999), ratio: (v) => num(v, 0.5, 2),
  pos: (v) => whole(v, 0, 1e7), off: (v) => whole(v, 0, 1e7), pct: (v) => num(v, 0, 100), left: (v) => num(v, 0, 1e7),
  opened: (v) => num(v, 0, 1e14), added: (v) => num(v, 0, 1e14), fav: (v) => typeof v === 'boolean', locked: (v) => v === true,
  cloth: (v) => whole(v, 0, CLOTHS.length - 1),
};
const TEXTS = ['title', 'subtitle', 'author', 'publisher', 'fileName', 'shelf', 'chapter'];
/** Um livro vindo de um backup, ou null. Senhas nunca são aceitas nem exportadas. */
export function cleanDoc(d) {
  if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !BOOK.test(d.id) || typeof d.title !== 'string' || !DOC.pages(d.pages)) return null;
  const out = { id: d.id, ...pick(d, DOC), ...plainFields(pick(d, Object.fromEntries(TEXTS.map((k) => [k, (v) => typeof v === 'string']))), TEXTS) };
  out.title ||= 'Sem nome';
  out.lang = typeof d.lang === 'string' && /^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(d.lang) ? d.lang : 'pt-BR';
  if (whole(d.page, 1, out.pages)) out.page = d.page;
  // Trechos [folha, número impresso], em ordem: ver folios.js.
  if (d.folios === null || (Array.isArray(d.folios) && d.folios.length <= out.pages && d.folios.every((r, k, all) => Array.isArray(r) && r.length === 2 && whole(r[0], k ? all[k - 1][0] + 1 : 1, out.pages) && (whole(r[1], 1, 1e5) || (typeof r[1] === 'string' && /^[\w.:-]{0,20}$/.test(r[1])))))) out.folios = d.folios && d.folios.map(([a, b]) => [a, b]);
  if (Array.isArray(d.marks)) out.marks = d.marks.filter((p) => whole(p, 1, out.pages));
  if (Array.isArray(d.edited)) out.edited = d.edited.filter((k) => ['title', 'subtitle', 'author', 'publisher', 'year'].includes(k));
  if (d.dye && whole(d.dye.v, 0, 1e4) && ['main', 'second', 'ink'].every((k) => typeof d.dye[k] === 'string' && COLOUR.test(d.dye[k]))) out.dye = pick(d.dye, { v: Boolean, main: Boolean, second: Boolean, ink: Boolean });
  const t = d.trim;
  if (t && num(t.x, 0, 1) && num(t.y, 0, 1) && num(t.w, 0.05, 1) && num(t.h, 0.05, 1)) out.trim = { x: t.x, y: t.y, w: t.w, h: t.h };
  out.opened ??= Date.now(); out.added ??= out.opened; out.pos ??= 0; out.pct ??= 0;
  return out;
}

/** Nota, traço ou marcador de um livro que existe; ou null. */
export function cleanNote(n, docs) {
  if (!n || typeof n !== 'object' || typeof n.id !== 'string' || !/^[\w:-]{1,120}$/.test(n.id) || !docs.has(n.doc)) return null;
  const base = { id: n.id, doc: n.doc };
  if (n.kind === 'mark') {
    if (!whole(n.page, 1, 1e6)) return null;
    return { ...base, id: markId(n.doc, n.page), kind: 'mark', page: n.page, label: plainText(words(n.label, 60)), name: plainText(words(n.name, 200)), chapter: plainText(words(n.chapter, 300)), created: when(n.created), updated: when(n.updated) };
  }
  if (n.id.startsWith('fita:')) return null; // este começo é só dos marcadores
  if (n.kind === 'ink') {
    // “y” e “p” são os marca-textos de antes de haver cor.
    if (!whole(n.page, 1, 1e6) || !['pena', 'lapis', 'marca', 'y', 'p'].includes(n.tool) || !Array.isArray(n.points) || !n.points.length || n.points.length > 1e5) return null;
    if (!n.points.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;
    if (n.color !== undefined && !(n.tool === 'marca' ? MARKERS.includes(n.color) : ['pena', 'lapis'].includes(n.tool) && Object.hasOwn(INKS, n.color))) return null;
    if (n.tool === 'marca' && n.color === undefined) return null;
    // Um traço pode passar um pouco da margem, nunca se estender sem fim: o tamanho dele é o tamanho da tela de desenho.
    const near = (v) => Math.min(1.5, Math.max(-0.5, v));
    return { ...base, kind: 'ink', page: n.page, tool: n.tool, ...pick(n, { color: (v) => v !== undefined, size: (v) => num(v, 0.1, 5), alpha: (v) => num(v, 0.05, 1) }), points: n.points.map(([x, y]) => [near(x), near(y)]), created: when(n.created) };
  }
  if (n.kind !== undefined || !Array.isArray(n.parts) || !n.parts.length || n.parts.length > 1e4) return null;
  if (!n.parts.every((p) => p && whole(p.b, 0, 1e6) && whole(p.s, 0, 1e7) && whole(p.e, p.s, 1e7))) return null;
  return { ...base, color: MARKERS.includes(n.color) ? n.color : 'y', ...pick(n, { alpha: (v) => num(v, 0.05, 1), page: (v) => whole(v, 1, 1e6) }), note: words(n.note, 1e6), text: words(n.text, 1e6), parts: n.parts.map(({ b, s, e }) => ({ b, s, e })), created: when(n.created) };
}

/** Um dia de leitura de um livro que existe, ou null. */
export const cleanDay = (n, docs) => (n && typeof n === 'object' && docs.has(n.doc) && typeof n.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(n.day) ? { id: `${n.doc}:${n.day}`, doc: n.doc, day: n.day, at: when(n.at) } : null);

const KINDS = ['p', 'num', 'h1', 'h2', 'h3', 'quote', 'li', 'code', 'cap', 'note', 'small', 'tip', 'fig'];
/**
 * O texto de um livro, ou null. Nada garante que ele seja mesmo o do PDF, então ele nunca é mostrado: `format: 0` faz o livro
 * ter o texto extraído de novo ao ser aberto. O que veio no backup só serve para reencontrar as notas (remap.js).
 */
export function cleanText(t, id) {
  if (!t || t.id !== id || !Array.isArray(t.blocks) || !t.blocks.every((b) => b && typeof b === 'object' && typeof b.text === 'string' && whole(b.page, 1, 1e6))) return null;
  return { id, format: 0, blocks: t.blocks.map((b, i) => ({
    i, kind: KINDS.includes(b.kind) ? b.kind : 'p', page: b.page, text: b.text,
    lines: (Array.isArray(b.lines) ? b.lines : []).filter((l) => Array.isArray(l) && l.length === 6 && l.every(Number.isFinite) && whole(l[0], 0, b.text.length) && whole(l[1], 1, 1e6)),
  })) };
}
