// A cor da encadernação sai da capa. Contas puras: pixels entram, três cores saem — tecido, detalhe e letra.
// Os tons são contidos: cor de tecido, não de tela. O contraste da letra é garantido.
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const lab = (r, g, b) => {
  [r, g, b] = [lin(r / 255), lin(g / 255), lin(b / 255)];
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};
const rgb = ([L, a, b]) => {
  const l = (L + 0.3963 * a + 0.2158 * b) ** 3, m = (L - 0.1056 * a - 0.0639 * b) ** 3, s = (L - 0.0895 * a - 1.2915 * b) ** 3;
  return [4.0767 * l - 3.3077 * m + 0.231 * s, -1.2684 * l + 2.6098 * m - 0.3413 * s, -0.0042 * l - 0.7034 * m + 1.7076 * s].map((v) => Math.round(gam(Math.min(1, Math.max(0, v))) * 255));
};
const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const light = (c) => { const [r, g, b] = c.map((v) => lin(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const parse = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
/** Contraste entre duas cores #rrggbb, de 1 a 21. */
export const contrast = (a, b) => { const x = light(parse(a)), y = light(parse(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const PALE = '#f8f2e6', DARK = '#2a2119';
const ENOUGH = 5; // um pouco acima do mínimo de 4,5: o brilho do tecido tira um tanto
const vivid = (c) => Math.hypot(c[1], c[2]);
const paper = (c) => c[0] > 0.86 && vivid(c) < 0.045;
const between = (v, a, b) => Math.min(b, Math.max(a, v));
/** Mesma cor, em tom de tecido. */
const mute = (c) => { const k = Math.min(1, 0.115 / (vivid(c) || 1)); return [between(c[0], 0.27, 0.91), c[1] * k, c[2] * k]; };

/** `data`: pixels RGBA. Devolve { main, second, ink } em #rrggbb, ou null sem pixels. */
export function dye(data) {
  const bins = new Map();
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const c = lab(data[i], data[i + 1], data[i + 2]), key = `${Math.round(c[0] * 7)}|${Math.round(c[1] * 22)}|${Math.round(c[2] * 22)}`;
    const bin = bins.get(key) || { n: 0, sum: [0, 0, 0] };
    bin.n++; c.forEach((v, k) => { bin.sum[k] += v; });
    bins.set(key, bin);
    total++;
  }
  if (!total) return null;
  // Tons vizinhos são a mesma cor da capa, com luz e sombra: juntam-se ao maior.
  const far = (a, b) => Math.hypot((a[0] - b[0]) * 0.7, a[1] - b[1], a[2] - b[2]), tones = [];
  for (const { n, sum } of [...bins.values()].sort((a, b) => b.n - a.n)) {
    const c = sum.map((v) => v / n), near = tones.find((t) => far(t.c, c) < 0.1);
    if (near) { near.c = near.c.map((v, k) => (v * near.n + c[k] * n) / (near.n + n)); near.n += n; } else tones.push({ c, n });
  }
  tones.sort((a, b) => b.n - a.n);
  const colour = tones.filter((t) => !paper(t.c) && vivid(t.c) > 0.035).sort((a, b) => b.n * (0.05 + vivid(b.c)) - a.n * (0.05 + vivid(a.c)))[0];
  // Numa capa branca com uma faixa larga de cor, a encadernação é da cor; com pouca cor, é do papel e a cor vira detalhe.
  const main = paper(tones[0].c) && colour && colour.n / total > 0.12 ? colour : tones[0];
  const second = (colour !== main && colour?.n / total > 0.01 && colour) || tones.find((t) => t !== main && t.n / total > 0.02 && far(t.c, main.c) > 0.15);
  let base = mute(main.c), cloth = hex(rgb(base));
  const pale = contrast(cloth, PALE) >= contrast(cloth, DARK);
  while (contrast(cloth, pale ? PALE : DARK) < ENOUGH && base[0] > 0.1 && base[0] < 0.98) { base = [base[0] + (pale ? -0.015 : 0.015), base[1], base[2]]; cloth = hex(rgb(base)); }
  const accent = second ? hex(rgb(mute(second.c))) : pale ? PALE : DARK;
  return { main: cloth, second: contrast(accent, cloth) > 1.35 ? accent : pale ? PALE : DARK, ink: contrast(accent, cloth) >= ENOUGH ? accent : pale ? PALE : DARK };
}

// Encadernações: [nome, tecido, cor do título]. Tons de tecido, sob luz quente.
export const CLOTHS = [
  ['Rosé', '#c9a698', '#40221a'], ['Tinta', '#58646d', '#f7f3ea'], ['Sálvia', '#a3ac92', '#262f1e'], ['Cru', '#dfd4bf', '#43372a'], ['Caramelo', '#bd9a72', '#2e1d0c'],
  ['Ameixa', '#6d5762', '#f8f1ec'], ['Névoa', '#adb6b3', '#242e2f'], ['Grafite', '#55534d', '#f4efe5'], ['Mel', '#cfb27e', '#36280e'], ['Argila', '#8b5c4b', '#fcf2ea'],
];
