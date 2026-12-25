// Refaz os livros da biblioteca de demonstração (public/demo). Só é preciso rodar se um deles mudar: node scripts/make-demo.mjs [pasta-das-fontes]
// Os textos são de domínio público no Brasil, em Portugal e nos Estados Unidos: ver docs/architecture.md. As capas foram desenhadas aqui.
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const cache = process.argv[2] || join(tmpdir(), 'wellread-demo');
mkdirSync(cache, { recursive: true }); mkdirSync('public/demo', { recursive: true });
const line = (d, w = 1.2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round"/>`;
const many = (n, f) => Array.from({ length: n }, (_, k) => f(k)).join('');

// `from`: primeiro bloco do texto; `to`: o bloco em que ele acaba. `heads`: como reconhecer um título de capítulo.
const BOOKS = [
  { file: 'dom-casmurro', source: 55752, title: 'Dom Casmurro', author: 'Machado de Assis', year: 1899, back: '#5b2a27', ink: '#ead9b8', from: /^I$/, to: /^INDICE$/i, heads: 'H5', names: 'H4', flow: true,
    art: many(11, (k) => line(`M${20 + k * 1.2} ${50 + k * 5}q10 ${-9 + k * .7} 20 0t20 0t20 0`, 1.1)) + '<circle cx="50" cy="33" r="13" fill="currentColor"/>' },
  { file: 'o-alienista', source: 57001, title: 'O Alienista', author: 'Machado de Assis', year: 1882, back: '#c9a24f', ink: '#26352b', from: /^O ALIENISTA$/, skip: true, to: /^THEORIA DO MEDALH/, heads: 'H2', flow: true,
    art: '<path d="M18 104V46L50 22 82 46v58z" fill="currentColor"/>' + many(9, (k) => `<rect x="${29 + (k % 3) * 16}" y="${50 + Math.floor(k / 3) * 17}" width="9" height="11" fill="${k === 4 ? '#f1e3bd' : '#c9a24f'}"/>`) },
  { file: 'o-mandarim', source: 16384, title: 'O Mandarim', author: 'Eça de Queirós', year: 1880, back: '#a8432f', ink: '#f0dcb4', from: /^PROLOGO$/, to: /^porto―typ/i, heads: 'H2',
    art: `<path d="M50 30c-16 0-22 14-23 34-.6 10-4 14-8 19h62c-4-5-7.400-9-8-19-1-20-7-34-23-34z" fill="currentColor"/><circle cx="50" cy="91" r="5.500" fill="currentColor"/>${line('M50 30v-9M44 21h12M31 71h38', 1.6)}` },
  { file: 'cinco-minutos', source: 44540, title: 'Cinco Minutos', author: 'José de Alencar', year: 1856, edition: 1894, back: '#26384d', ink: '#e6d8bb', from: /^A D\*\*\*$/, to: /^Lista de erros/, heads: 'H3',
    art: `<circle cx="50" cy="62" r="33" fill="none" stroke="currentColor" stroke-width="1.4"/>${many(60, (k) => { const a = k * Math.PI / 30, r = k % 5 ? 30.5 : 27.5; return line(`M${50 + 32 * Math.sin(a)} ${62 - 32 * Math.cos(a)}L${50 + r * Math.sin(a)} ${62 - r * Math.cos(a)}`, k % 5 ? 0.6 : 1.3); })}<path d="M50 62V36A26 26 0 0 1 63 39.500z" fill="currentColor"/>${line('M50 62V34M50 62L63 39.5', 1.6)}` },
  { file: 'livro-de-magoas', source: 17610, title: 'Livro de Mágoas', author: 'Florbela Espanca', year: 1919, back: '#6d566b', ink: '#efe0d6', from: /^<i>A meu Pai/, to: /^[IÍ]NDICE$/i, heads: 'H3', drop: 'H4', verse: true,
    art: line('M70 20C52 34 42 62 44 104', 1.4) + many(9, (k) => { const t = k / 9, x = 66 - 23 * t ** .7, y = 25 + 62 * t; return `<path transform="translate(${x} ${y}) rotate(${k % 2 ? 128 : 232}) scale(${1.15 - t * .3})" d="M0 0c-5-5-5-13 0-19 5 6 5 14 0 19z" fill="currentColor"/>`; }) },
  { file: 'clepsidra', source: 22330, title: 'Clepsidra', author: 'Camilo Pessanha', year: 1920, back: '#2f5552', ink: '#e4dcc4', from: /^INSCRIPÇÃO$/, to: /^FIM$/, heads: 'H2', verse: true,
    art: '<path d="M27 22h46c0 22-17 27-21 39h-4c-4-12-21-17-21-39zM48 66h4c4 10 21 15 21 37H27c0-22 17-27 21-37z" fill="none" stroke="currentColor" stroke-width="1.400"/><path d="M34 36h32c-5 10-12 15-14.500 25h-3C46 51 39 46 34 36zM30 101c2-9 10-11 20-11s18 2 20 11z" fill="currentColor"/>' + line('M50 64v22', 1) },
];

const browser = await chromium.launch({ channel: 'chrome' });
/** O texto de uma página do Project Gutenberg em blocos simples: { tag, cls, html }, só com <i> e <br> dentro. */
const read = async (html) => {
  const page = await (await browser.newContext({ javaScriptEnabled: true })).newPage();
  await page.route('**/*', (r) => r.abort());
  await page.setContent(html, { waitUntil: 'domcontentloaded' });
  const out = await page.evaluate(() => {
    for (const el of document.querySelectorAll('.pg-boilerplate, .pagenum, script, style, img, table, pre, hr, .fnanchor')) el.remove();
    const list = [], BLOCK = /^(P|DIV|H[1-6]|BLOCKQUOTE|LI|UL|OL|SECTION)$/;
    let now = null;
    const flush = () => {
      if (now) { now.html = now.html.replace(/\s+/g, ' ').replace(/ ?<br> ?/g, '<br>').replace(/^( |<br>)+|( |<br>)+$/g, ''); if (now.html.replace(/<[^>]*>/g, '').trim()) list.push(now); }
      now = null;
    };
    const walk = (node, tag, cls) => {
      const put = (s) => { now ??= { tag, cls, html: '' }; now.html += s; };
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { if (now || c.data.trim()) put(c.data.replace(/&/g, '&amp;').replace(/</g, '&lt;')); }
        else if (c.nodeType !== 1) continue;
        else if (BLOCK.test(c.tagName)) { flush(); walk(c, c.tagName, c.className || cls); flush(); }
        else if (c.tagName === 'BR') put('<br>');
        else if (/^(I|EM)$/.test(c.tagName) && c.textContent.trim() && !c.querySelector('p, div')) { put('<i>'); walk(c, tag, cls); put('</i>'); }
        else walk(c, tag, cls);
      }
    };
    walk(document.body, 'BODY', ''); flush();
    return list;
  });
  await page.close();
  return out;
};

const plain = (s) => s.replace(/<[^>]*>/g, '').trim();
function compose(b, blocks) {
  const start = blocks.findIndex((x) => b.from.test(x.html)) + (b.skip ? 1 : 0), end = blocks.findIndex((x, k) => k > start && b.to.test(plain(x.html)));
  const list = blocks.slice(start, end < 0 ? undefined : end), out = [];
  if (start < 0 || !list.length) throw new Error(`${b.file}: começo não encontrado`);
  for (let k = 0; k < list.length; k++) {
    const { tag, cls, html } = list[k];
    if (tag === b.drop) continue;
    if ((tag === b.heads && !html.startsWith('<i>')) || html === 'I') { const name = b.names && list[k + 1]?.tag === b.names ? ` <span>${plain(list[++k].html)}</span>` : ''; out.push(`<h2>${plain(html)}${name}</h2>`); continue; }
    if (/^H/.test(tag) || (out.at(-1)?.startsWith('<h2') && !b.verse && html.length > 3 && html === html.toUpperCase())) { out.push(`<p class="c">${html}</p>`); continue; }
    if (b.verse || /poetry/.test(cls)) {
      if (/signature/.test(cls)) { out.push(`<p class="r">${html}</p>`); continue; }
      out.push(...html.split(/(?:<br>){2,}/).map((s) => `<p class="v">${s}</p>`)); continue;
    }
    // Nas edições em que os parágrafos vêm separados por linhas em branco, cada um vira um <p>.
    for (const s of html.split(/(?:<br>)+/)) if (plain(s)) out.push(`<p${/signature|right/.test(cls) ? ' class="r"' : /center/.test(cls) ? ' class="c"' : ''}>${s.replaceAll('―', '—')}</p>`);
  }
  // Um itálico aberto num pedaço e fechado em outro ficaria torto.
  // Dois enganos evidentes da transcrição de “O Alienista”.
  return out.map((s) => s.replaceAll('ltaguahy', 'Itaguahy').replace('ou era Lisboa', 'ou em Lisboa')).map((s) => { const a = s.split('<i>').length, z = s.split('</i>').length; return a === z ? s : s.replaceAll(/<\/?i>/g, ''); }).join('\n');
}
const font = (name, italic) => pathToFileURL(`node_modules/@fontsource-variable/literata/files/literata-latin-wght-${italic ? 'italic' : 'normal'}.woff2`).href;
const sheet = (b, body) => `<!doctype html><html lang="pt"><meta charset="utf-8"><title>${b.title}</title><style>
@font-face{font-family:L;src:url(${font('L')});font-weight:200 900}@font-face{font-family:L;src:url(${font('L', true)});font-style:italic;font-weight:200 900}
@page{size:132mm 200mm;margin:20mm 17mm 22mm}@page capa{margin:0}
body{font:400 10.4pt/1.52 L;margin:0;color:#241f1a;text-align:justify;hyphens:auto}
p{margin:0;text-indent:1.4em;orphans:2;widows:2}h2{font:600 14pt/1.3 L;text-align:center;text-indent:0;margin:${b.flow ? '11mm 0 5mm' : '18mm 0 8mm'};break-after:avoid;hyphens:none;${b.flow ? '' : 'break-before:page'}}h2 span{display:block;font:italic 400 12pt/1.4 L}h2+p{text-indent:0}
.c{text-align:center;text-indent:0;margin:4mm 0}.r{text-align:right;margin:3mm 0}.v{text-indent:0;text-align:left;hyphens:none;margin:0 0 4mm 6mm;break-inside:avoid}
.capa{page:capa;height:200mm;box-sizing:border-box;background:${b.back};color:${b.ink};display:grid;grid-template-rows:auto 1fr auto;justify-items:center;padding:19mm 14mm 16mm;text-align:center;position:relative;print-color-adjust:exact;hyphens:none}
.capa::before{content:'';position:absolute;inset:7mm;border:.35mm solid currentColor;opacity:.55}.capa b{font:500 25pt/1.12 L;letter-spacing:-.01em}.capa i{font:italic 400 13pt/1.3 L}.capa svg{align-self:center;width:82mm}
.rosto{break-before:page;height:154mm;display:grid;align-content:space-between;text-align:center;hyphens:none}.rosto p{text-indent:0}.rosto div p:first-child{font:500 10.4pt/1.5 L;letter-spacing:.06em;margin:34mm 0 1mm}.rosto small{font:400 8pt/1.5 L;color:#5c544a;display:block}
.texto{break-before:page}.texto>h2:first-child{break-before:auto;margin-top:18mm}</style>
<div class="capa"><b>${b.title}</b><svg viewBox="8 14 84 98">${b.art}</svg><i>${b.author}</i></div>
<div class="rosto"><div><p>${b.title}</p><p>${b.author}</p></div><small>Obra em domínio público. O texto segue a grafia da edição de ${b.edition || b.year}.<br>Capa e composição feitas para a biblioteca de demonstração do Wellread.</small></div>
<div class="texto">${body}</div></html>`;

for (const b of BOOKS) {
  const kept = join(cache, `${b.source}.html`);
  if (!existsSync(kept)) writeFileSync(kept, Buffer.from(await (await fetch(`https://www.gutenberg.org/cache/epub/${b.source}/pg${b.source}-images.html`)).arrayBuffer()));
  const at = join(cache, `${b.file}.html`), page = await browser.newPage();
  writeFileSync(at, sheet(b, compose(b, await read(readFileSync(kept, 'utf8')))));
  await page.goto(pathToFileURL(at).href);
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: `public/demo/${b.file}.pdf`, preferCSSPageSize: true, printBackground: true, outline: true, tagged: false });
  await page.close();
}
await browser.close();
