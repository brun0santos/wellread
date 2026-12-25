// Refaz os arquivos da marca a partir de src/brand.js: ícones do aplicativo (public/brand) e assinaturas do README (docs/brand).
// npm run brand   (precisa do Google Chrome instalado)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MARK, PALETTE, SLOGAN, WORDMARK } from '../src/brand.js';

const dir = mkdtempSync(join(tmpdir(), 'wellread-')), { ivory, oak, walnut, ink } = PALETTE;
for (const d of ['public/brand', 'docs/brand']) mkdirSync(d, { recursive: true });
const shapes = (thick, thin) => `<path fill="${thick}" d="${MARK.thick}"/><path fill="${thin}" d="${MARK.thin}"/>`;
/** O símbolo sobre a placa. `size`: quanto da placa ele ocupa; `round`: canto. */
const tile = (size, round) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${round}" fill="${ink}"/><g transform="translate(${32 - size * 32} ${32 - size * 32}) scale(${size * 2})">${shapes(ivory, oak)}</g></svg>\n`;

const shot = (html, w, h, to) => {
  const page = join(dir, 'page.html');
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>*{margin:0}svg{display:block}body{width:${w}px;height:${h}px;overflow:hidden}</style>${html}`);
  execFileSync('google-chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--default-background-color=00000000', '--virtual-time-budget=1500', `--user-data-dir=${dir}/profile`, `--window-size=${w},${h}`, `--screenshot=${resolve(to)}`, `file://${page}`], { stdio: 'ignore' });
};

writeFileSync('public/brand/icon.svg', tile(0.78, 14));
for (const n of [192, 512]) shot(tile(0.72, 14), n, n, `public/brand/icon-${n}.png`);
// Sistemas que recortam o ícone pedem a placa cheia, com o símbolo na área segura.
shot(tile(0.66, 0), 180, 180, 'public/brand/icon-180.png');
shot(tile(0.56, 0), 512, 512, 'public/brand/icon-maskable.png');

const font = resolve('node_modules/@fontsource-variable/literata/files/literata-latin-wght');
for (const [name, a, b] of [['light', ink, walnut], ['dark', ivory, oak]]) {
  shot(`<style>@font-face{font-family:L;src:url(file://${font}-normal.woff2);font-weight:200 900}@font-face{font-family:L;font-style:italic;src:url(file://${font}-italic.woff2);font-weight:200 900}
    body{display:grid;place-content:center;justify-items:center;gap:26px;color:${a}}div{display:flex;align-items:center;gap:36px;font:500 150px/1 L;letter-spacing:-.018em}p{font:italic 400 44px/1.2 L;color:${b}}</style>
    <div><svg width="168" height="168" viewBox="0 0 32 32">${shapes(a, b)}</svg>${WORDMARK}</div><p>${SLOGAN}</p>`, 1200, 340, `docs/brand/wellread-${name}.png`);
}
