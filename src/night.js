// Página do PDF em papel escuro. Em vez de filtros sobre a página inteira, cada ponto é
// recalculado uma vez: branco vira papel, preto vira tinta e o matiz é mantido.
// A claridade é invertida sempre na mesma ordem, então o que se lia antes continua legível.
import { h } from './ui.js';

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));

export function nightPixels(data, paper, ink) {
  const px = new Uint32Array(data.buffer, data.byteOffset, data.length >> 2);
  const span = ink.map((v, i) => v - paper[i]);
  let last = -1, out = 0;
  for (let i = 0; i < px.length; i++) {
    const v = px[i];
    if (v !== last) { // páginas são feitas de longos trechos iguais
      last = v;
      const r = (v & 255) / 255, g = ((v >> 8) & 255) / 255, b = ((v >> 16) & 255) / 255;
      const l = 0.299 * r + 0.587 * g + 0.114 * b, chroma = Math.max(r, g, b) - Math.min(r, g, b);
      // A curva reforça os meios-tons: bordas de letras finas e textos cinza.
      // Cores vivas param antes do branco, para continuarem com cor.
      const t = (1 - l ** 1.35) * (1 - 0.26 * chroma);
      const lo = Math.min(r, g, b) - l, hi = Math.max(r, g, b) - l;
      const k = Math.min(1, lo < 0 ? -t / lo : 1, hi > 0 ? (1 - t) / hi : 1);
      const at = (c, n) => Math.round(paper[n] + (t + (c - l) * k) * span[n]);
      out = (0xff000000 | (at(b, 2) << 16) | (at(g, 1) << 8) | at(r, 0)) >>> 0;
    }
    px[i] = out;
  }
}

/** Desenho sobre fundo branco (gráfico, esquema): acompanha a página em vez de brilhar no escuro. */
export function isLineArt(data) {
  let white = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 238 && data[i + 1] > 238 && data[i + 2] > 238) white++;
  return white > data.length / 4 * 0.45;
}

const copy = (src, [x, y, w, ht], W = w, H = ht) => {
  const c = h('canvas', { width: Math.max(1, Math.round(W)), height: Math.max(1, Math.round(H)) });
  c.getContext('2d', { willReadFrequently: W < 100 }).drawImage(src, x, y, w, ht, 0, 0, c.width, c.height);
  return c;
};

/** `figures`: caixas [x, y, largura, altura] em fração da página. Fotos voltam com as cores originais;
    devolve as caixas delas. */
export async function nightPage(canvas, { paper, ink }, figures) {
  const { width: W, height: H } = canvas, ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const keep = figures.map(([x, y, w, ht]) => [x * W, y * H, w * W, ht * H].map(Math.round)).filter((b) => b[2] > 1 && b[3] > 1)
    .filter((b) => { const s = copy(canvas, b, 48, 48); return !isLineArt(s.getContext('2d').getImageData(0, 0, 48, 48).data); })
    .map((b) => [copy(canvas, b), b]);
  const kept = keep.map(([, [x, y, w, ht]]) => [x / W, y / H, w / W, ht / H]);
  const [p, k] = [hex(paper), hex(ink)];
  // Em faixas, devolvendo a vez ao navegador, para a tela não engasgar em páginas grandes.
  for (let y = 0; y < H; y += 640) {
    if (y) await new Promise((r) => setTimeout(r));
    const part = ctx.getImageData(0, y, W, Math.min(640, H - y));
    nightPixels(part.data, p, k);
    ctx.putImageData(part, 0, y);
  }
  for (const [img, [x, y]] of keep) { ctx.drawImage(img, x, y); img.width = 0; }
  return kept;
}
