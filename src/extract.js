// Transforma as páginas de um PDF em blocos de leitura (títulos, parágrafos,
// itens de lista, código, figuras). Um PDF só guarda letras em posições; a
// estrutura precisa ser deduzida da geometria. Na dúvida, o bloco fica como
// parágrafo; o que não dá para refazer em texto vira recorte da página.

export const BULLET = /^(?:[•●▪◦‣∙■□*]|-(?=\s)|\d{1,2}[.)](?=\s)|[a-z]\)(?=\s))\s*/;
const DIALOGUE = /^[–—]\s*\S/;
const ENDS_SENTENCE = /[.!?:;…]["”’»)\]]*$/;
const CAPTION = /^(?:figura|fig\.|tabela|quadro|gráfico|imagem|listagem|código|exemplo|figure|table|listing|chart|example)\s*[\dA-Z]+(?:[.-]\d+)*\s*(?:[:.–—-](?!\d)|$)/iu;
const CHAPTER_NO = /^(?:(?:cap[íi]tulo|chapter|parte|part|apêndice|appendix|unidade|unit)\s+(?:\d{1,3}|[IVXLC]+|[A-Z])|\d{1,3}|[IVXLC]{1,6})\.?$/iu;
const FOOTNOTE = /^(?:\d{1,3}|[*†‡§]{1,3})(?:[.)]?\s*[\p{L}"“”‘’'«(\[]|\s+\d+\s+\p{L})/u;
const MARKER = /^(\d{1,3}|[*†‡§]{1,3})(?=[.)\s\p{L}"“‘'«(\[])/u;
const HEAVY = /bold|black|heavy|demi|CMBX|CMSSBX/i;
const SLANTED = /italic|oblique|slanted|(?:-|Bold|Cond|Light|Medium|Regular|Black|Book|Roman|Disp|Capt|Subh)It(?![a-z])|CM(?:TI|SL|BXTI|SSI)/;
const MONO = /mono|courier|consol|menlo|monaco|inconsolata|typewriter|cmtt|sourcecode|firacode|fixedsys|(?:^|\+)(?:code|lucidacons)/i;
const MATH = /(?:^|\+)(?:CM(?:MI|SY|EX|BSY|MIB)|MS[AB]M|EU[FRS]M|MT(?:MI|SY|EX)|MathJax)|Math(?:$|-|[A-Z0-9])/;
// Estilo de cada letra: negrito, itálico, código, sobrescrito, subscrito, matemática; acima disso, o link.
const BOLD = 1, ITALIC = 2, CODE = 4, SUP = 8, SUB = 16, EQ = 32, LINK = 6;
const ENCLITIC = /^(?:me|te|se|lo|la|los|las|lhe|lhes|nos|vos|o|a|os|as)(?![\p{L}])/u;

const median = (list) => {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  return s[s.length >> 1];
};

/** Lê uma página do pdf.js e devolve só a geometria necessária. */
export async function readPage(page, { OPS, Util }, pdf) {
  const viewport = page.getViewport({ scale: 1 });
  const [content, ops, links] = await Promise.all([page.getTextContent(), page.getOperatorList(), readLinks(page, viewport, pdf)]);

  const fonts = new Map();
  const fontStyle = (name) => {
    if (!fonts.has(name)) {
      // O nome real só existe com fontExtraProperties: true no getDocument.
      let font = {};
      try { font = page.commonObjs.get(name) || {}; } catch { /* fonte não carregada */ }
      const real = font.name || '';
      fonts.set(name, {
        bold: !!(font.bold || font.black) || HEAVY.test(real),
        italic: !!font.italic || SLANTED.test(real) || /italic|oblique/i.test(real),
        mono: !!font.isMonospace || MONO.test(real),
        math: MATH.test(real),
      });
    }
    return fonts.get(name);
  };

  // Larguras reais de cada letra: dizem onde um link começa e termina na linha.
  const widths = new Map();
  let face = null;
  ops.fnArray.forEach((fn, i) => {
    if (fn === OPS.setFont) {
      const name = ops.argsArray[i][0];
      if (!widths.has(name)) widths.set(name, new Map());
      face = widths.get(name);
    } else if (fn === OPS.showText && face) for (const g of ops.argsArray[i][0]) if (g?.unicode) face.set(g.unicode, g.width);
  });

  const items = [];
  let turned = 0;
  for (const it of content.items) {
    if (!it.str || !it.str.trim()) continue;
    const m = Util.transform(viewport.transform, it.transform);
    if (Math.abs(m[1]) > Math.abs(m[0]) * 0.1) { turned += it.str.trim().length; continue; } // texto girado
    const size = Math.hypot(m[2], m[3]);
    if (size < 1) continue;
    items.push({ str: it.str, x: m[4], y: m[5], w: it.width, size, wide: widths.get(it.fontName), ...fontStyle(it.fontName) });
  }

  const images = [], paths = [];
  let ctm = viewport.transform;
  const stack = [];
  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || ctm;
    else if (fn === OPS.transform) ctm = Util.transform(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (args?.[0]) ctm = Util.transform(ctm, args[0]);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (fn === OPS.constructPath) { if (args[0] !== OPS.endPath && args[2]) paths.push(shape(args, ctm)); }
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) {
      const [a, b, c, d, e, f] = ctm;
      const xs = [e, e + a, e + c, e + a + c];
      const ys = [f, f + b, f + d, f + b + d];
      const x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys));
      images.push({
        x, y,
        w: Math.min(viewport.width, Math.max(...xs)) - x,
        h: Math.min(viewport.height, Math.max(...ys)) - y,
      });
    }
  });
  return { width: viewport.width, height: viewport.height, items, images, paths, links, turned };
}

// Traço ou preenchimento: onde fica e se é mais que uma linha ou caixa reta.
function shape([, data, box], m) {
  const [x0, y0, x1, y1] = [box[0], box[1], box[2], box[3]];
  const xs = [], ys = [];
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { xs.push(m[0] * x + m[2] * y + m[4]); ys.push(m[1] * x + m[3] * y + m[5]); }
  const x = Math.min(...xs), y = Math.min(...ys), d = data?.[0] || [];
  let fancy = false, px = 0, py = 0;
  for (let i = 0; i < d.length && !fancy;) {
    const op = d[i++];
    if (op === 0 || op === 1) {
      if (op === 1 && Math.abs(d[i] - px) > 0.5 && Math.abs(d[i + 1] - py) > 0.5) fancy = true;
      px = d[i++]; py = d[i++];
    } else if (op === 2 || op === 3) fancy = true;
  }
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, fancy };
}

const targets = new WeakMap();
async function pageOfDest(pdf, dest) {
  if (!targets.has(pdf)) targets.set(pdf, new Map());
  const seen = targets.get(pdf), key = JSON.stringify(dest);
  if (!seen.has(key)) {
    seen.set(key, (async () => {
      const to = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
      return Number.isInteger(to?.[0]) ? to[0] + 1 : to?.[0] ? (await pdf.getPageIndex(to[0])) + 1 : 0;
    })().catch(() => 0));
  }
  return seen.get(key);
}
// Links do próprio PDF: endereço da web ou número de página.
async function readLinks(page, viewport, pdf) {
  const out = [];
  for (const a of await page.getAnnotations().catch(() => [])) {
    if (a.subtype !== 'Link') continue;
    const to = /^(?:https?|mailto):/i.test(a.url || '') ? a.url : a.dest && pdf ? await pageOfDest(pdf, a.dest) : 0;
    if (!to) continue;
    const m = viewport.transform, at = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const [x0, y0] = at(a.rect[0], a.rect[1]), [x1, y1] = at(a.rect[2], a.rect[3]);
    out.push({ to, x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1) });
  }
  return out;
}

/* ---------- linhas ---------- */

// Agrupa itens que dividem a mesma linha de base (tolera sobrescritos).
function groupByBaseline(items) {
  const rows = [];
  for (const it of [...items].sort((a, b) => a.y - b.y)) {
    let row = null;
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 4); i--) {
      if (Math.abs(it.y - rows[i].y) < 0.5 * Math.max(it.size, rows[i].size)) { row = rows[i]; break; }
    }
    if (!row) rows.push((row = { y: it.y, size: it.size, items: [] }));
    else if (it.size > row.size) { row.size = it.size; row.y = it.y; }
    row.items.push(it);
  }
  // Expoente alto demais para a regra acima, mas colado na palavra: é da mesma linha.
  for (let i = 0; i < rows.length - 1; i++) {
    const r = rows[i], o = rows[i + 1];
    if (r.size > o.size * 0.82 || o.y - r.y > 0.75 * o.size) continue;
    if (!r.items.every((it) => o.items.some((x) => x.size === o.size && Math.abs(x.x + x.w - it.x) < 2))) continue;
    o.items.push(...r.items); rows.splice(i--, 1);
  }
  for (const r of rows) r.items.sort((a, b) => a.x - b.x);
  return rows;
}

const styleOf = (it) => (it.bold ? BOLD : 0) | (it.italic ? ITALIC : 0) | (it.mono ? CODE : 0) | (it.math ? EQ : 0) | (it.shift || 0);

// Letra menor e fora da linha de base é índice ou expoente. A referência é o
// tamanho que domina a linha, para uma capitular não rebaixar o resto.
function markShifts(row) {
  const sizes = new Map();
  for (const it of row.items) sizes.set(it.size, (sizes.get(it.size) || 0) + it.str.length);
  if (sizes.size < 2) return;
  const main = [...sizes].sort((a, b) => b[1] - a[1])[0][0], y = row.items.find((it) => it.size === main).y;
  for (const it of row.items) if (it.size < main * 0.82) it.shift = y - it.y > 0.12 * main ? SUP : it.y - y > 0.05 * main ? SUB : 0;
}

// Centro de cada letra do item. O que sobra da largura é espaço de justificação.
function centers(it) {
  const chars = [...it.str], w = chars.map((c) => (it.wide?.get(c) ?? (c === ' ' ? 250 : 500)) * it.size / 1000);
  const sum = w.reduce((a, b) => a + b, 0), gaps = chars.filter((c) => c === ' ').length, extra = it.w - sum;
  const even = !gaps || Math.abs(extra) > it.w * 0.5;
  const out = [];
  let x = it.x;
  chars.forEach((c, k) => {
    const step = even ? w[k] * (it.w / (sum || 1)) : w[k] + (c === ' ' ? extra / gaps : 0);
    for (let n = 0; n < c.length; n++) out.push(x + step / 2);
    x += step;
  });
  return out;
}

// Junta fragmentos vizinhos em segmentos contínuos de texto.
function toSegments(items, links = []) {
  const out = [];
  for (const row of groupByBaseline(items)) {
    let seg = null;
    markShifts(row);
    const near = links.filter((l) => l.y0 < row.y && l.y1 > row.y - row.size * 0.5);
    for (const it of row.items) {
      const gap = seg ? it.x - seg.x1 : 0;
      if (!seg || gap > 0.7 * row.size) {
        out.push((seg = { x0: it.x, x1: it.x, y: row.y, size: 0, text: '', styles: [] }));
      } else if (gap > 0.14 * it.size && !/\s$/.test(seg.text) && !/^\s/.test(it.str)) {
        seg.text += ' ';
        seg.styles.push(styleOf(it) & ~(SUP | SUB) | (linkAt(near, it.x + 1) << LINK));
      }
      const base = styleOf(it), n = it.str.length, mid = near.length ? centers(it) : null;
      seg.text += it.str;
      for (let i = 0; i < n; i++) seg.styles.push(base | (mid ? linkAt(near, mid[i]) << LINK : 0));
      seg.x1 = Math.max(seg.x1, it.x + it.w);
      seg.size = Math.max(seg.size, it.size);
    }
  }
  for (const s of out) { s.top = s.y - s.size * 0.8; s.bottom = s.y + s.size * 0.2; s.mono = s.styles.every((k, i) => k & CODE || s.text[i] === ' '); }
  return out;
}
const linkAt = (links, x) => links.find((l) => x >= l.x0 && x <= l.x1)?.id || 0;

/* ---------- colunas ---------- */

function isProse(side, pageWidth) {
  if (side.some((s) => s.image)) return true;
  const x0 = Math.min(...side.map((s) => s.x0)), x1 = Math.max(...side.map((s) => s.x1));
  const rows = new Set(side.map((s) => Math.round(s.y / 3))).size;
  const chars = side.reduce((n, s) => n + s.text.length, 0);
  return rows >= 3 && x1 - x0 > pageWidth * 0.18 && chars / rows > 15;
}

// Procura um corredor vertical vazio que separe duas colunas de texto.
function findGutter(segs, pageWidth) {
  if (segs.length < 6) return null;
  const em = median(segs.filter((s) => !s.image).map((s) => s.size)) || 10;
  const sorted = [...segs].sort((a, b) => a.x0 - b.x0);
  let right = sorted[0].x1, best = null;
  for (const s of sorted) {
    const gap = s.x0 - right;
    if (gap > 0.7 * em && (!best || gap > best.gap)) best = { gap, x: right + gap / 2 };
    right = Math.max(right, s.x1);
  }
  if (!best) return null;
  const a = segs.filter((s) => s.x1 <= best.x), b = segs.filter((s) => s.x0 >= best.x);
  if (a.every((s) => s.mono) && b.every((s) => s.mono)) return null; // código com comentários alinhados
  return isProse(a, pageWidth) && isProse(b, pageWidth) ? [a, b] : null;
}

// Devolve grupos de segmentos na ordem de leitura.
function readingOrder(segs, pageWidth) {
  if (!segs.length) return [];
  const whole = findGutter(segs, pageWidth);
  if (whole) return whole.flatMap((s) => readingOrder(s, pageWidth));

  // Faixas horizontais: título largo em cima, colunas embaixo etc.
  const sorted = [...segs].sort((a, b) => a.top - b.top);
  const bands = [];
  let bottom = -Infinity;
  for (const s of sorted) {
    if (s.top > bottom + 0.1 * s.size) bands.push([]);
    bands[bands.length - 1].push(s);
    bottom = Math.max(bottom, s.bottom);
  }
  const n = bands.length;
  for (let len = n - 1; len >= 3; len--) {
    for (let i = 0; i + len <= n; i++) {
      const cols = findGutter(bands.slice(i, i + len).flat(), pageWidth);
      if (cols) {
        return [
          ...readingOrder(bands.slice(0, i).flat(), pageWidth),
          ...cols.flatMap((c) => readingOrder(c, pageWidth)),
          ...readingOrder(bands.slice(i + len).flat(), pageWidth),
        ];
      }
    }
  }
  return [segs];
}

/* ---------- blocos ---------- */

function toLines(segs) {
  return groupByBaseline(segs.map((s) => ({ ...s, x: s.x0 }))).map((row) => {
    let text = '', cells = 1, prev = null;
    const styles = [];
    for (const s of row.items) {
      if (prev) {
        if (s.x0 - prev.x1 > 1.5 * row.size && !(prev === row.items[0] && prev.text.trim().length <= 3)) cells++;
        text += ' ';
        styles.push(s.styles[0]);
      }
      text += s.text;
      styles.push(...s.styles);
      prev = s;
    }
    const x0 = Math.min(...row.items.map((s) => s.x0)), x1 = Math.max(...row.items.map((s) => s.x1));
    return {
      text, styles, cells, x0, x1, y: row.y, size: row.size,
      top: row.y - row.size * 0.8, bottom: row.y + row.size * 0.25,
      bold: styles.filter((s) => s & BOLD).length > styles.length * 0.9,
      mono: row.items.every((s) => s.mono), segs: row.items,
    };
  });
}

const isIndexLine = (l) => l.cells === 2 && /\s\d{1,4}\s*$/.test(l.text);

// Linhas seguidas com várias células formam uma tabela.
function markTables(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    let j = i;
    while (j < lines.length && lines[j].cells > 1 && !isIndexLine(lines[j])) j++;
    const run = lines.slice(i, j);
    if (run.length >= 3 || (run.length === 2 && run.every((l) => l.cells > 2))) {
      out.push({ table: run });
      i = j - 1;
    } else out.push(lines[i]);
  }
  return out;
}

/* Código: linhas seguidas em letra de largura fixa. Recuo e alinhamento saem
   da posição de cada pedaço, medida em larguras de letra. */
function markCode(lines, pitch, left) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    let j = i;
    while (j < lines.length && lines[j].mono && (j === i || (lines[j].y - lines[j - 1].y < 4.2 * lines[j].size && Math.abs(lines[j].size - lines[i].size) < 0.6))) j++;
    // Uma linha só pode ser um nome comprido no meio da frase: exige respiro ou recuo.
    const l = lines[i], before = lines[i - 1];
    const alone = j - i === 1 && before && !before.mono && l.y - before.y < pitch * l.size * 1.15 && l.x0 < left + 0.8 * l.size;
    if (j > i && !alone) { out.push({ code: lines.slice(i, j) }); i = j - 1; } else out.push(l);
  }
  return out;
}
function codeBlock(run, page) {
  const wide = run.reduce((n, l) => n + l.segs.reduce((m, s) => m + s.x1 - s.x0, 0), 0) / run.reduce((n, l) => n + l.segs.reduce((m, s) => m + s.text.length, 0), 0) || run[0].size * 0.6;
  const left = Math.min(...run.map((l) => l.x0));
  const steps = run.slice(1).map((l, k) => l.y - run[k].y).sort((a, b) => a - b), step = steps[steps.length >> 2] || run[0].size;
  const block = { kind: 'code', page, size: run[0].size, text: '', styles: [], lines: [] };
  const add = (text, styles) => { block.text += text; for (let i = 0; i < text.length; i++) block.styles.push(styles?.[i] || 0); };
  run.forEach((l, k) => {
    if (k) add('\n'.repeat(Math.max(1, Math.min(3, Math.round((l.y - run[k - 1].y) / step)))));
    add(' '.repeat(Math.max(0, Math.round((l.x0 - left) / wide))));
    const s = block.text.length;
    let end = l.x0;
    for (const g of l.segs) {
      if (g !== l.segs[0]) add(' '.repeat(Math.max(1, Math.round((g.x0 - end) / wide))));
      add(g.text.replace(/\s/g, ' '), g.styles);
      end = g.x1;
    }
    block.lines.push({ ...place(l, page), s });
  });
  const end = block.text.trimEnd().length;
  block.text = block.text.slice(0, end); block.styles.length = end;
  return block;
}

/* Equações em linha própria ficam como recorte: achatadas em texto, mentiriam. */
const plainWords = (l) => /\p{L}{4,}/u.test([...l.text].map((c, i) => (l.styles[i] & EQ ? ' ' : c)).join('').replace(/\b(?:sin|sen|cos|tan|log|lim|max|min|m[áa]x|m[íi]n|sup|inf|mod|det)\b/gi, ''));
function markMath(lines, left) {
  const share = (l) => l.styles.filter((s, i) => s & EQ && l.text[i] !== ' ').length / (l.text.replace(/\s/g, '').length || 1);
  const seed = lines.map((l) => l.text && !l.mono && share(l) >= 0.2 && !plainWords(l) && l.x0 > left + 1.2 * l.size);
  if (!seed.includes(true)) return lines;
  const near = (a, b) => Math.abs(a.y - b.y) < 1.9 * Math.max(a.size, b.size);
  const small = (l) => l.text && !l.mono && l.text.trim().length <= 14 && !plainWords(l) && l.x0 > left + 1.2 * l.size;
  for (let i = 1; i < lines.length; i++) if (!seed[i] && seed[i - 1] && small(lines[i]) && near(lines[i], lines[i - 1])) seed[i] = true;
  for (let i = lines.length - 2; i >= 0; i--) if (!seed[i] && seed[i + 1] && small(lines[i]) && near(lines[i], lines[i + 1])) seed[i] = true;
  const out = [];
  lines.forEach((l, i) => {
    if (!seed[i]) out.push(l);
    else if (i && seed[i - 1] && near(l, lines[i - 1])) out.at(-1).math.push(l);
    else out.push({ math: [l] });
  });
  return out;
}

// Junta traços vizinhos e separa os desenhos de verdade das molduras,
// sublinhados e fundos de tabela, que não acrescentam nada ao texto.
function findDrawings(p, body) {
  const area = p.width * p.height, chars = (list) => list.reduce((n, it) => n + it.str.trim().length, 0);
  const within = (b, pad = 0) => p.items.filter((it) => it.x + it.w / 2 > b.x - pad && it.x + it.w / 2 < b.x + b.w + pad && it.y - it.size * 0.3 > b.y - pad && it.y - it.size * 0.3 < b.y + b.h + pad);
  const frames = textFrames(p);
  const paths = (p.paths || []).filter((s) => !frames.has(s) && s.w * s.h < area * 0.8 && s.x + s.w > 0 && s.y + s.h > 0 && s.x < p.width && s.y < p.height);
  if (!paths.some((s) => s.fancy) && paths.length < 3) return { drawings: [], lost: false };
  let groups = [];
  for (const s of paths.sort((a, b) => a.y - b.y)) {
    if (!s.fancy && s.w * s.h > 4000 && chars(within(s)) > 200) continue; // fundo de caixa ou de código
    let g = { x: s.x, y: s.y, r: s.x + s.w, b: s.y + s.h, list: [s] };
    for (let again = true; again;) {
      again = false;
      groups = groups.filter((o) => {
        if (o.x > g.r + 8 || o.r < g.x - 8 || o.y > g.b + 8 || o.b < g.y - 8) return true;
        if (o.list.length < g.list.length) { g.list.push(...o.list); } else { o.list.push(...g.list); g.list = o.list; }
        g = { x: Math.min(g.x, o.x), y: Math.min(g.y, o.y), r: Math.max(g.r, o.r), b: Math.max(g.b, o.b), list: g.list };
        again = true;
        return false;
      });
    }
    groups.push(g);
  }
  const drawings = [];
  let lost = false;
  for (const g of groups) {
    const box = { x: g.x, y: g.y, w: g.r - g.x, h: g.b - g.y };
    if (box.w < 50 || box.h < 30 || box.w * box.h > area * 0.85) continue;
    if (isGrid(g, box) && within(box).length >= 4) {
      drawings.push({ x: Math.max(0, box.x - 1), y: Math.max(0, box.y - 1), w: box.w + 2, h: box.h + 2, table: true });
      continue;
    }
    const under = within(box), fancy = g.list.filter((s) => s.fancy).length;
    const solid = g.list.filter((s) => !s.fancy && s.w > 4 && s.h > 4);
    const prose = under.some((it) => it.str.trim().split(/\s+/).length > 7) || chars(under) > 400;
    const chart = solid.length >= 3 && solid.filter((s) => within(s).length).length < solid.length * 0.3;
    if (under.some((it) => it.mono) && !fancy) continue;
    if (prose || !(fancy >= 2 || (fancy && box.h >= 60) || chart)) { if (fancy > 3) lost = true; continue; }
    // Rótulos encostados no desenho entram no recorte.
    for (const it of within(box, 6)) {
      if (it.str.trim().length > 25 || it.size > body * 1.1) continue;
      const x = Math.min(box.x, it.x), y = Math.min(box.y, it.y - it.size * 0.8);
      box.w = Math.max(box.x + box.w, it.x + it.w) - x; box.h = Math.max(box.y + box.h, it.y + it.size * 0.25) - y; box.x = x; box.y = y;
    }
    const x = Math.max(0, box.x - 3), y = Math.max(0, box.y - 3);
    drawings.push({ x, y, w: Math.min(p.width, box.x + box.w + 3) - x, h: Math.min(p.height, box.y + box.h + 3) - y, drawing: true });
  }
  return { drawings, lost };
}

// “domain-” + “specific”: é palavra composta se o próprio livro a escreve com hífen.
let compounds = new Map();
function learnWords(pages) {
  compounds = new Map();
  for (const p of pages) for (const it of p.items) {
    for (const w of it.str.toLowerCase().match(/\p{L}+(?:[-\u2010]\p{L}+)*/gu) || []) {
      const key = w.replace(/[-\u2010]/g, ''), n = compounds.get(key) || 0;
      if (key === w) { if (n) compounds.set(key, n - 1); } else compounds.set(key, n + 1);
    }
  }
}
function isCompound(before, after) {
  if (before.endsWith('\u00ad')) return false;
  const head = before.slice(-80).match(/([\p{L}\u2010-]+)[-\u2010]$/u)?.[1].toLowerCase() || '', tail = after.match(/^\p{L}+/u)?.[0].toLowerCase() || '';
  return /[-\u2010]/.test(head) || compounds.get(head + tail) > 0;
}

// A moldura faz parte da figura; e uma imagem salva em tiras é uma figura só.
function wholeImages(p) {
  const out = [];
  for (const im of p.images) {
    const o = out.find((q) => (Math.abs(q.x - im.x) < 1.5 && Math.abs(q.w - im.w) < 1.5 && (Math.abs(q.y + q.h - im.y) < 1.5 || Math.abs(im.y + im.h - q.y) < 1.5))
      || (Math.abs(q.y - im.y) < 1.5 && Math.abs(q.h - im.h) < 1.5 && (Math.abs(q.x + q.w - im.x) < 1.5 || Math.abs(im.x + im.w - q.x) < 1.5)));
    if (!o) { out.push({ ...im }); continue; }
    const x = Math.min(o.x, im.x), y = Math.min(o.y, im.y);
    o.w = Math.max(o.x + o.w, im.x + im.w) - x; o.h = Math.max(o.y + o.h, im.y + im.h) - y; o.x = x; o.y = y;
  }
  for (const im of out) {
    if (im.w < 60 || im.h < 8) continue;
    const r = im.x + im.w, b = im.y + im.h, thin = (p.paths || []).filter((s) => !s.fancy);
    const flat = thin.filter((s) => s.h < 3 && s.x <= im.x + 2 && s.x + s.w >= r - 2), tall = thin.filter((s) => s.w < 3 && s.y <= im.y + 2 && s.y + s.h >= b - 2);
    const top = flat.filter((s) => s.y <= im.y + 2 && s.y > im.y - 45).sort((x, y) => y.y - x.y)[0], foot = flat.filter((s) => s.y >= b - 2 && s.y < b + 45).sort((x, y) => x.y - y.y)[0];
    const left = tall.filter((s) => s.x <= im.x + 2).sort((x, y) => y.x - x.x)[0], right = tall.filter((s) => s.x >= r - 2).sort((x, y) => x.x - y.x)[0];
    const whole = thin.find((s) => s.w > im.w - 3 && s.h > im.h - 3 && s.x <= im.x + 2 && s.y <= im.y + 2 && s.x + s.w >= r - 2 && s.y + s.h >= b - 2 && s.w < im.w + 90 && s.h < im.h + 90);
    const box = top && foot && left && right ? [left.x, top.y, right.x, foot.y] : whole && [whole.x, whole.y, whole.x + whole.w, whole.y + whole.h];
    if (!box || p.items.some((it) => it.x > box[0] && it.x < box[2] && it.y > box[1] && it.y < box[3] && it.str.trim().split(/\s+/).length > 7)) continue;
    const x = Math.max(0, box[0] - 1), y = Math.max(0, box[1] - 1);
    Object.assign(im, { x, y, w: Math.min(p.width, box[2] + 1) - x, h: Math.min(p.height, box[3] + 1) - y, framed: true });
  }
  return out;
}

// Fração (traço curto com letra miúda centrada em cima e embaixo) ou somatório com
// índices no meio da frase. Em texto corrido viraria cacos: a linha fica como no original.
function brokenLines(p, body) {
  const small = p.items.filter((it) => it.size < body * 0.82), full = p.items.filter((it) => it.size >= body * 0.9);
  const bands = [];
  for (const s of p.paths || []) {
    if (s.fancy || s.h > 1.5 || s.w < 3 || s.w > 90) continue;
    const near = small.filter((it) => it.x > s.x - 2 && it.x + it.w < s.x + s.w + 2);
    const over = near.filter((it) => it.y <= s.y + 1 && it.y > s.y - 9), below = near.filter((it) => it.y > s.y + 1 && it.y < s.y + 14);
    if (over.length && below.length) bands.push([Math.min(...over.map((it) => it.y - it.size)), Math.max(...below.map((it) => it.y + 2))]);
  }
  for (const it of p.items) {
    if (it.math || !/[∑∏∫]/.test(it.str)) continue;
    const near = small.filter((o) => o !== it && Math.abs(o.y - it.y) < body && o.x > it.x - 4 && o.x < it.x + it.w + 25);
    if (near.length) bands.push([Math.min(it.y - it.size, ...near.map((o) => o.y - o.size)), Math.max(it.y + 2, ...near.map((o) => o.y + 2))]);
  }
  const out = [];
  for (let [top, foot] of bands.sort((a, b) => a[0] - b[0])) {
    // A linha da frase é a que cruza a faixa pelo meio, não a vizinha de cima.
    const mid = (top + foot) / 2, line = full.filter((it) => it.y > mid - 2 && it.y - it.size * 0.7 < mid + 2);
    for (const it of line) { top = Math.min(top, it.y - it.size * 0.8); foot = Math.max(foot, it.y + it.size * 0.25); }
    const last = out.at(-1);
    if (last && top < last[1]) last[1] = Math.max(last[1], foot); else out.push([top, foot]);
  }
  return out.map(([top, foot]) => {
    const list = p.items.filter((it) => it.y - it.size * 0.3 > top && it.y - it.size * 0.3 < foot);
    const x = Math.min(...list.map((it) => it.x)) - 2, r = Math.max(...list.map((it) => it.x + it.w)) + 2;
    // Sem as pernas da linha de cima nem as hastes da de baixo.
    const rest = full.filter((it) => !list.includes(it) && it.x < r && it.x + it.w > x), own = [Math.min(...list.map((it) => it.y - it.size * 0.72)), Math.max(...list.map((it) => it.y + it.size * 0.22))];
    const y = Math.min(own[0], Math.max(top - 1, ...rest.filter((it) => it.y < own[0] + 4).map((it) => it.y + it.size * 0.27)));
    const end = Math.max(own[1], Math.min(foot + 1, ...rest.filter((it) => it.y > own[1]).map((it) => it.y - it.size * 0.8)));
    return { x, y, w: r - x, h: end - y, math: true, list };
  }).filter((im) => im.list.length && im.h < body * 7);
}

// Caixa de texto (quadro com parágrafos dentro): só as bordas são desenho.
function textFrames(p) {
  const tall = (p.paths || []).filter((s) => !s.fancy && s.w < 3 && s.h > 40), out = new Set();
  // Três ou mais linhas verticais iguais são colunas de tabela, não um quadro.
  const twins = (a) => tall.filter((s) => Math.abs(a.y - s.y) <= 3 && Math.abs(a.h - s.h) <= 3 && (s === a || Math.abs(s.x - a.x) > 5)).length;
  for (const a of tall) for (const b of tall) {
    if (twins(a) > 2) continue;
    if (b.x - a.x < 150 || Math.abs(a.y - b.y) > 3 || Math.abs(a.h - b.h) > 3) continue;
    const wide = p.items.filter((it) => it.x > a.x && it.x + it.w < b.x + 4 && it.y > a.y && it.y < a.y + a.h && it.w > 0.6 * (b.x - a.x));
    if (wide.length < 3) continue;
    out.add(a).add(b);
    for (const s of p.paths) if (!s.fancy && s.h < 3 && s.w > 0.95 * (b.x - a.x) && (Math.abs(s.y - a.y) < 4 || Math.abs(s.y - a.y - a.h) < 4)) out.add(s);
  }
  return out;
}

// Tabela com linhas desenhadas: o quadro diz onde ela começa e termina, cabeçalho incluído.
function isGrid(g, box) {
  const inner = (v, a, b) => v > a + 10 && v < b - 10;
  const cols = new Set(), rows = new Set();
  for (const s of g.list) {
    if (s.fancy) return false;
    if (s.h > 6) { if (inner(s.x, box.x, box.x + box.w)) cols.add(Math.round(s.x / 3)); if (inner(s.x + s.w, box.x, box.x + box.w)) cols.add(Math.round((s.x + s.w) / 3)); }
    if (s.w > 15) { rows.add(Math.round(s.y / 3)); rows.add(Math.round((s.y + s.h) / 3)); }
  }
  return cols.size >= 1 && rows.size >= 3;
}
const rowsText = (items) => groupByBaseline(items.map((it) => ({ ...it }))).map((r) => r.items.map((it) => it.str.trim()).join('  ')).join('\n');

// Marcador de lista desenhado como bolinha ou quadradinho, em vez de letra.
function bullets(p, items) {
  const out = [];
  for (const s of p.paths || []) {
    if (s.w < 1.5 || s.w > 7 || Math.abs(s.w - s.h) > 1) continue;
    const y = s.y + s.h / 2;
    const it = items.find((t) => t.y > y && t.y - t.size * 0.75 < y && t.x - s.x - s.w > 1 && t.x - s.x - s.w < 1.8 * t.size);
    if (!it || items.some((t) => t !== it && Math.abs(t.y - it.y) < 2 && t.x < s.x && t.x + t.w > s.x - 20)) continue;
    if (!out.some((o) => o.y === it.y && Math.abs(o.x - s.x) < 3)) out.push({ str: '•', x: s.x, y: it.y, w: s.w, size: it.size });
  }
  return out;
}

function appendLine(block, line) {
  const hyphen = /[\p{L}][-\u00ad\u2010]$/u.test(block.text) && /^\p{Ll}/u.test(line.text);
  if (hyphen) {
    if (!ENCLITIC.test(line.text) && !isCompound(block.text, line.text)) { block.text = block.text.slice(0, -1); block.styles.pop(); }
  } else if (/\p{L}[-\u2010]$/u.test(block.text) && /^[\p{L}\d]/u.test(line.text)) { /* “non-” + “English”: o hífen fica, sem espaço */
  } else if (!/\s$/.test(block.text)) { block.text += ' '; block.styles.push(line.styles[0]); }
  // `lines` liga cada trecho do texto ao lugar dele na página impressa.
  const base = block.text.length;
  for (const l of line.lines || [place(line, line.page)]) block.lines.push({ ...l, s: l.s + base });
  block.text += line.text;
  block.styles.push(...line.styles);
}

const place = (l, page) => ({ s: 0, page, x0: l.x0, x1: l.x1, top: l.top, bottom: l.bottom });

function groupToBlocks(segs, pageNo, body) {
  const images = segs.filter((s) => s.image);
  const lines = toLines(segs.filter((s) => !s.image));
  if (!lines.length && !images.length) return [];
  const pitches = [];
  for (let i = 1; i < lines.length; i++) pitches.push((lines[i].y - lines[i - 1].y) / lines[i].size);
  const pitch = Math.min(median(pitches) || 1.2, 2.4);
  const left = Math.min(...lines.map((l) => l.x0)), right = Math.max(...lines.map((l) => l.x1));

  const flow = [
    ...markTables(markMath(markCode(lines, pitch, left), left)).map((l) => ({ at: (l.table || l.code || l.math || [l])[0].top, line: l })),
    ...images.map((s) => ({ at: s.top, image: s.image })),
  ].sort((a, b) => a.at - b.at);

  const blocks = [];
  let cur = null, prev = null;
  for (const { line, image } of flow) {
    if (image) { blocks.push({ kind: 'fig', page: pageNo, drawing: !!image.drawing, table: !!image.table, math: !!image.math, box: { x: image.x, y: image.y, w: image.w, h: image.h }, text: image.text || '' }); cur = prev = null; continue; }
    if (line.code) { blocks.push(codeBlock(line.code, pageNo)); cur = prev = null; continue; }
    if (line.table || line.math) {
      const t = line.table || line.math, pad = line.math ? line.math[0].size * 0.7 : 6;
      const x = Math.min(...t.map((l) => l.x0)) - pad, y = Math.min(...t.map((l) => l.top)) - pad;
      blocks.push({
        kind: 'fig', page: pageNo, table: !!line.table, math: !!line.math, text: t.map((l) => l.text).join('\n'),
        box: { x, y, w: Math.max(...t.map((l) => l.x1)) + pad - x, h: Math.max(...t.map((l) => l.bottom)) + pad - y },
      });
      cur = prev = null;
      continue;
    }
    const big = line.size > body * 1.12;
    const noted = cur && cur.size < body * 0.88 && FOOTNOTE.test(cur.text);
    const inset = (l) => l.x0 > left + 1.5 * l.size && l.x1 < right - 0.9 * l.size;
    const starts =
      !cur ||
      Math.abs(line.size - prev.size) > 0.1 * prev.size ||
      (line.y - prev.y) / line.size > pitch * 1.3 ||
      (line.bold !== prev.bold && (prev.x1 < right - 0.15 * (right - left) || big)) ||
      (cur.inset > 1 && line.x0 < prev.x0 - line.size) || // fim de uma citação recuada
      BULLET.test(line.text) || DIALOGUE.test(line.text) || isIndexLine(line) || isIndexLine(prev) ||
      (noted && FOOTNOTE.test(line.text) && line.x0 < cur.lines[0].x0 + 2) ||
      (!big && !noted && cur.kind !== 'li' && line.x0 > prev.x0 + 0.8 * line.size && Math.abs(prev.x0 - left) < 0.5 * line.size) ||
      (!big && !noted && prev.x1 < right - 0.12 * (right - left) && ENDS_SENTENCE.test(prev.text));
    if (starts) {
      cur = {
        kind: !big && BULLET.test(line.text) ? 'li' : 'p',
        page: pageNo, size: line.size, text: line.text, styles: [...line.styles],
        lines: [place(line, pageNo)], inset: 0, indent: (line.x0 - left) / line.size,
      };
      blocks.push(cur);
    } else appendLine(cur, { ...line, page: pageNo });
    cur.inset = inset(line) && (starts || (cur.inset && Math.abs(line.x0 - prev.x0) < 0.5 * line.size)) ? cur.inset + 1 : 0;
    prev = line;
  }
  return blocks;
}

function classify(block, body, height) {
  if (block.kind === 'fig' || block.kind === 'code') return;
  const letters = (block.text.match(/\p{L}/gu) || []).length;
  const bold = block.styles.every((s, i) => s & 1 || /\s/.test(block.text[i]));
  const ratio = block.size / body;
  if (letters > 1 && block.text.length < 220 && ratio > 1.12) {
    block.kind = ratio > 1.6 ? 'h1' : ratio > 1.3 ? 'h2' : 'h3';
  } else if (letters > 2 && bold && block.text.length < 120 && ratio > 0.95 && !/[.,;:]$/.test(block.text)) {
    block.kind = 'h3';
  } else if ((block.kind === 'p' || block.kind === 'li') && ratio < 0.88) {
    if (FOOTNOTE.test(block.text) && block.lines[0].top > height * 0.55) block.kind = 'note';
    else if (block.kind === 'p') block.kind = 'small';
  } else if (block.kind === 'p' && block.inset > 1 && letters > 40) block.kind = 'quote';
}

/* ---------- cabeçalhos e rodapés ---------- */

const signature = (t) => t.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();

function repeatedMargins(pages, body) {
  const seen = new Map();
  // Letra grande no topo é título de capítulo, não cabeçalho.
  const isMargin = (s, p) => s.size < body * 1.2 && (s.bottom < p.height * 0.1 || s.top > p.height * 0.9);
  for (const p of pages) {
    for (const key of new Set(p.segs.filter((s) => !s.image && isMargin(s, p)).map((s) => signature(s.text)))) {
      seen.set(key, (seen.get(key) || 0) + 1);
    }
  }
  const min = Math.max(2, Math.min(4, Math.ceil(pages.length * 0.3)));
  return (s, p) => {
    if (s.image || !isMargin(s, p)) return false;
    const key = signature(s.text);
    return seen.get(key) >= min || /^[-–—\s]*(?:#|[ivxl]{1,6})[-–—\s]*$/.test(key);
  };
}

/* ---------- montagem ---------- */

function compactStyles(all, keep) {
  const spans = [], styles = all.map((s) => s & keep);
  for (let i = 0; i < styles.length; ) {
    let j = i;
    while (j < styles.length && styles[j] === styles[i]) j++;
    if (styles[i] & keep) spans.push([i, j, styles[i] & keep]);
    i = j;
  }
  return spans;
}

// Remove espaços repetidos sem perder a correspondência com os estilos.
function tidy(block) {
  if (block.kind === 'code') return; // ali o espaço tem sentido
  let text = '';
  const styles = [], moved = [];
  const src = block.text.replace(/[\uf0b7\uf0a7]/g, '•').replace(/\s/g, ' ');
  for (let i = 0; i < src.length; i++) {
    moved[i] = text.length;
    if (src[i] === '\u00ad' || (src[i] === ' ' && (!text || text.endsWith(' ')))) continue;
    text += src[i];
    styles.push(block.styles[i] || 0);
  }
  const end = text.trimEnd().length;
  block.text = text.slice(0, end);
  block.styles = styles.slice(0, end);
  for (const l of block.lines) l.s = Math.min(end, moved[l.s] ?? end);
}

/* ---------- chamadas de nota ---------- */

// Só liga quando há uma única resposta. Prova forte: o PDF traz um link da
// chamada para a página da nota. Sem link, a nota precisa estar na mesma página,
// a chamada vir depois de palavra ou pontuação (e não de “n²”) e ser a única.
function linkNotes(blocks, targets) {
  const notes = blocks.map((b, i) => ({ b, i, no: b.kind === 'fig' || b.kind === 'code' ? null : b.text.match(MARKER)?.[1] })).filter((n) => n.no);
  const loose = new Map();
  blocks.forEach((b, i) => {
    if (b.kind === 'fig' || b.kind === 'code' || b.kind === 'note' || !b.styles) return;
    for (const m of b.text.matchAll(/\d{1,3}|[*†‡§]+/g)) {
      const s = m.index, e = s + m[0].length;
      if (!b.styles.slice(s, e).every((k) => k & SUP) || (s === 0 && b.text.length > e && !/[.,\s]/.test(b.text[e]))) continue;
      if (/\d/.test(b.text[s - 1] || '') || /\d/.test(b.text[e] || '')) continue;
      const page = (b.lines.findLast((l) => l.s <= s) || b.lines[0]).page, to = targets[(b.styles[s] >> LINK) - 1];
      const found = notes.filter((n) => n.no === m[0] && n.i !== i && (typeof to === 'number' ? n.b.page === to && (n.b.kind === 'note' || to !== page) : n.b.kind === 'note' && n.b.page === page));
      if (found.length !== 1) continue;
      const ref = { b, s, e, note: found[0].i };
      if (typeof to === 'number') { (b.refs ||= []).push([s, e, ref.note]); loose.set(ref.note, null); continue; }
      if (!/(?:\p{L}{3,}|[.,;:!?)\]"”’»*])\s?$/u.test(b.text.slice(0, s)) || loose.get(ref.note) === null) continue;
      loose.set(ref.note, loose.has(ref.note) ? [] : [ref]);
    }
  });
  for (const list of loose.values()) for (const r of list || []) (r.b.refs ||= []).push([r.s, r.e, r.note]);
  for (const b of blocks) b.refs?.sort((x, y) => x[0] - y[0]);
}

export function buildBlocks(rawPages) {
  const targets = [];
  const sizes = new Map();
  let mono = 0, total = 0;
  for (const p of rawPages) {
    for (const l of p.links || []) l.id = targets.push(l.to);
    for (const it of p.items) {
      const n = it.str.length, k = Math.round(it.size * 2) / 2;
      sizes.set(k, (sizes.get(k) || 0) + n);
      total += n; if (it.mono) mono += n;
    }
  }
  // Datilografado do começo ao fim não é código.
  if (mono > total * 0.6) for (const p of rawPages) for (const it of p.items) it.mono = false;
  learnWords(rawPages);
  const usual = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] || 11;
  // Imagem pequena repetida em várias páginas é enfeite, não conteúdo.
  const stamps = new Map(), stamp = (im) => `${Math.round(im.w)}x${Math.round(im.h)}`;
  for (const p of rawPages) for (const k of new Set(p.images.map(stamp))) stamps.set(k, (stamps.get(k) || 0) + 1);

  const pages = rawPages.map((p, i) => {
    const area = p.width * p.height;
    const chars = p.items.reduce((n, it) => n + it.str.trim().length, 0);
    const inside = (im) => (it) =>
      it.x + it.w / 2 > im.x && it.x + it.w / 2 < im.x + im.w && it.y > im.y && it.y < im.y + im.h;
    const covers = p.images.some((im) => im.w * im.h > area * 0.8);
    const { drawings, lost: tangled } = findDrawings(p, usual);
    let items = p.items, lost = tangled || p.turned > 7 || (covers && chars >= 20);
    const images = [], ornaments = [];
    for (const im of [...wholeImages(p), ...drawings, ...brokenLines(p, usual)]) {
      // Selo repetido ao lado de um parágrafo recuado (dica, nota, aviso): enfeite de uma caixa de texto.
      if (im.w < 90 && im.h < 90 && stamps.get(stamp(im)) >= 3 && items.some((it) => it.x > im.x + im.w && it.x < im.x + im.w + 40 && it.y > im.y - 4 && it.y < im.y + im.h + 12)) { ornaments.push(im); continue; }
      const tiny = !im.framed && !im.math && (im.w < 40 || im.h < 40) && !(im.w >= 100 && im.h >= 12);
      if (tiny && im.w >= 14 && im.h >= 8 && !(stamps.get(stamp(im)) >= 3)) lost = true;
      if (images.some((o) => o.drawing !== im.drawing && im.x > o.x - 5 && im.y > o.y - 5 && im.x + im.w < o.x + o.w + 5 && im.y + im.h < o.y + o.h + 5)) continue;
      if (tiny || im.w * im.h > area * 0.8) continue;
      const under = im.math ? im.list.filter((it) => items.includes(it)) : items.filter(inside(im));
      if (im.math && !under.length) continue;
      if (!im.table && !im.math && under.reduce((n, it) => n + it.str.length, 0) > 200 && under.some((it) => it.str.trim().split(/\s+/).length > 7)) { lost = true; continue; } // imagem de fundo
      items = items.filter((it) => !under.includes(it));
      images.push({ ...im, text: im.table ? rowsText(under) : under.map((it) => it.str.trim()).join(' ') });
    }
    const segs = toSegments([...items, ...bullets(p, items)], p.links);
    for (const im of images) {
      segs.push({ image: im, x0: im.x, x1: im.x + im.w, top: im.y, bottom: im.y + im.h, y: im.y + im.h, size: 10, text: '', styles: [] });
    }
    const marked = chars > 0 || p.images.length > 0 || (p.paths || []).some((s) => s.fancy);
    return { no: i + 1, width: p.width, height: p.height, segs, ornaments, lost, marked, scanned: chars < 20 && covers };
  });

  const weight = new Map();
  for (const p of pages) for (const s of p.segs) {
    if (s.image) continue;
    const k = Math.round(s.size * 2) / 2;
    weight.set(k, (weight.get(k) || 0) + s.text.length);
  }
  const body = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] || 11;

  const drop = repeatedMargins(pages, body);
  const blocks = [];
  for (const p of pages) {
    if (p.scanned) {
      blocks.push({ kind: 'fig', page: p.no, scanned: true, text: '', box: { x: 0, y: 0, w: p.width, h: p.height } });
      continue;
    }
    const segs = p.segs.filter((s) => !drop(s, p));
    const count = blocks.length;
    let stitched = false, tip = null;
    for (const group of readingOrder(segs, p.width)) {
      for (const b of groupToBlocks(group, p.no, body)) {
        if (b.kind !== 'fig') { tidy(b); if (!b.text) continue; }
        classify(b, body, p.height);
        // Caixa de dica: o parágrafo ao lado do selo e os que seguem no mesmo recuo.
        if (['p', 'quote', 'li'].includes(b.kind)) {
          const { x0, top } = b.lines[0];
          const at = p.ornaments.find((im) => x0 > im.x + im.w && top > im.y - 14 && top < im.y + im.h + 4) || (tip && Math.abs(tip.x0 - x0) < 3 && tip.im);
          if (at && tip?.im !== at) blocks.push({ kind: 'fig', page: p.no, stamp: true, text: '', box: { x: at.x, y: at.y, w: at.w, h: at.h } });
          tip = at ? { x0, im: at } : null;
          if (at && b.kind !== 'li') b.kind = 'tip';
        } else if (b.kind !== 'fig') tip = null;
        // Nota de rodapé que continua na página seguinte.
        if (b.kind === 'small' && b.lines[0].top > p.height * 0.55 && blocks.length) {
          const before = blocks.findLast((x) => x.kind === 'note');
          if (before && before.lines.at(-1).page === p.no - 1 && !ENDS_SENTENCE.test(before.text) && !blocks.some((x) => x.kind === 'note' && x.page === p.no)) { appendLine(before, b); stitched = true; continue; }
        }
        // Frase cortada pela troca de coluna ou de página: costura de volta.
        if (b.kind === 'p' && /^[\p{Ll}(]/u.test(b.text)) {
          let k = blocks.length - 1;
          while (k >= 0 && (['small', 'note'].includes(blocks[k].kind) || (blocks[k].kind === 'fig' && !blocks[k].math))) k--;
          const before = blocks[k];
          if (before && (before.kind === 'p' || before.kind === 'li') && !ENDS_SENTENCE.test(before.text) && b.page - before.page <= 1) {
            appendLine(before, b);
            stitched = true;
            continue;
          }
        }
        // Letra capitular solta.
        const last = blocks.at(-1);
        if (b.kind === 'p' && last?.kind === 'p' && /^\p{Lu}$/u.test(last.text) && last.size > body * 1.5) {
          b.text = last.text + b.text;
          b.styles.unshift(0);
          b.lines.forEach((l, k) => { if (k) l.s += 1; });
          blocks.pop();
        }
        blocks.push(b);
      }
    }
    // Nada legível, mas a página não está em branco: ela aparece inteira.
    if (blocks.length === count && !stitched && p.marked && (p.lost || !p.segs.length)) {
      blocks.push({ kind: 'fig', page: p.no, whole: true, text: '', box: { x: 0, y: 0, w: p.width, h: p.height } });
    } else if (p.lost && blocks.at(-1)?.page === p.no) blocks.at(-1).lost = true;
  }
  blocks.forEach((b, i) => {
    const next = blocks[i + 1], last = blocks[i - 1], figure = (x) => x && Math.abs(x.page - b.page) < 1 && (x.kind === 'fig' && !x.math && !x.stamp || x.kind === 'code');
    if (b.kind === 'fig' || b.kind === 'code') return;
    if (b.text.length < 400 && CAPTION.test(b.text) && (figure(last) || figure(next))) b.kind = 'cap';
    else if (next && /^h[12]$/.test(next.kind) && next.page === b.page && CHAPTER_NO.test(b.text) && (/\p{L}{4}/u.test(b.text) || b.size > body * 1.2)) b.kind = 'num';
  });
  linkNotes(blocks, targets);
  return blocks.map((b, i) => {
    const out = { i, kind: b.kind, page: b.page, text: b.text };
    if (b.lost) out.lost = true;
    if (b.refs?.length) out.refs = b.refs; // [início, fim, bloco da nota]
    if (b.kind === 'li' && b.indent > 1.4) out.level = Math.min(3, Math.round(b.indent / 1.8));
    if (b.kind === 'fig') Object.assign(out, { box: b.box, table: !!b.table, scanned: !!b.scanned, ...(b.math && { math: true }), ...(b.drawing && { drawing: true }), ...(b.whole && { whole: true }), ...(b.stamp && { stamp: true }) });
    else {
      out.spans = compactStyles(b.styles, /^h|^num/.test(b.kind) ? SUP | SUB : b.kind === 'code' ? BOLD | ITALIC : BOLD | ITALIC | CODE | SUP | SUB).map(([s, e, k]) => [s + (k & CODE && b.text[s] === ' ' ? 1 : 0), e - (k & CODE && b.text[e - 1] === ' ' ? 1 : 0), k]).filter(([s, e]) => e > s);
      const links = compactStyles(b.styles, -1 << LINK).map(([s, e, k]) => [s + (b.text[s] === ' '), e - (b.text[e - 1] === ' '), targets[(k >> LINK) - 1]]).filter(([s, e]) => e > s);
      for (let k = links.length - 1; k > 0; k--) if (links[k][2] === links[k - 1][2] && !b.text.slice(links[k - 1][1], links[k][0]).trim()) { links[k - 1][1] = links[k][1]; links.splice(k, 1); }
      // Área de clique que começa depois da primeira letra da palavra: a letra entra.
      const letter = (k) => /[\p{L}\d]/u.test(b.text[k] || '');
      links.forEach((l, k) => { if (letter(l[0]) && letter(l[0] - 1) && !letter(l[0] - 2) && l[0] - 1 >= (links[k - 1]?.[1] ?? 0) && !(b.styles[l[0]] & SUP)) l[0]--; });
      if (links.length) out.links = links;
      const r = (n) => Math.round(n * 10) / 10;
      // [início no texto, página, x0, x1, topo, base], em pontos do PDF
      out.lines = b.lines.map((l) => [l.s, l.page, r(l.x0), r(l.x1), r(l.top), r(l.bottom)]);
    }
    return out;
  });
}

/** Muda quando o formato dos blocos muda; textos antigos são refeitos. */
export { FORMAT } from './format.js';

/** Palpite simples de idioma, usado para escolher a voz. */
export function guessLang(blocks) {
  const words = blocks.slice(0, 400).map((b) => b.text).join(' ').toLowerCase().match(/\p{L}+/gu) || [];
  const lists = {
    'pt-BR': ['de', 'que', 'não', 'uma', 'com', 'para', 'os', 'em', 'são', 'do', 'da'],
    'en-US': ['the', 'of', 'and', 'to', 'is', 'that', 'with', 'for', 'are', 'in'],
    'es-ES': ['de', 'que', 'el', 'los', 'las', 'una', 'con', 'para', 'en', 'del', 'y'],
  };
  let best = 'pt-BR', top = 0;
  for (const [lang, list] of Object.entries(lists)) {
    const set = new Set(list);
    const n = words.filter((w) => set.has(w)).length / list.length;
    if (n > top) { top = n; best = lang; }
  }
  return best;
}
