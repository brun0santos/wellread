// Desenha as texturas da sala imersiva, uma vez, e as grava em src/room/matter/. Só é preciso rodar de novo para mudar o desenho:
//   node scripts/matter.mjs      (usa o ffmpeg para gravar em WebP)
// Antes elas eram desenhadas a cada visita, no aparelho da pessoa: cerca de 300 ms com a tela parada.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const OUT = new URL('../src/room/matter/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

/* Ruído que se repete sem emenda. */
const SIDE = 512, grid = new Float32Array(SIDE * SIDE);
{ let s = 7; for (let i = 0; i < grid.length; i++) { s = (s * 16807) % 2147483647; grid[i] = s / 2147483647; } }
const ease = (t) => t * t * (3 - 2 * t), mod = (a, n) => ((a % n) + n) % n, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
function noise(x, y, px, py) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = ease(x - x0), fy = ease(y - y0), at = (i, j) => grid[(mod(j, py) % SIDE) * SIDE + (mod(i, px) % SIDE)];
  const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (u, v, fu, fv, n = 4) => { let s = 0, k = 0.5; for (let o = 0; o < n; o++) { s += noise(u * fu, v * fv, fu, fv) * k; fu *= 2; fv *= 2; k /= 2; } return s / (1 - 0.5 ** n); };

function save(name, w, h, fn, quality = 78) {
  const px = Buffer.alloc(w * h * 3);
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i += 3) { const v = fn(k / w, j / h), t = Array.isArray(v) ? v : [v, v, v]; for (let c = 0; c < 3; c++) px[i + c] = clamp(t[c]) * 255; }
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', '-c:v', 'libwebp', '-quality', `${quality}`, '-compression_level', '6', `${OUT}${name}.webp`], { input: px });
  if (r.status) throw new Error(`${r.stderr}`);
  console.log(name);
}

/* Madeira em tons de cinza: a cor vem do material, e a mesma figura serve a mais de uma madeira.
   O veio corre em u. `arch`: quanto os anéis se fecham em arco, como numa tábua serrada pelo meio. */
const wood = (rings, arch, seed) => (u, v) => {
  const drift = fbm(u + seed, v, 2, 2, 4) - 0.5, slow = fbm(u, v + seed, 1, 3, 3) - 0.5;
  const across = (v + drift * 0.16 * arch) * rings + slow * 3.2 * arch + Math.cos((u + seed) * Math.PI * 2) * 0.55 * arch;
  const f = across - Math.floor(across), band = f < 0.82 ? (f / 0.82) ** 1.7 : 1 - (f - 0.82) / 0.18; // a madeira de verão escurece devagar e termina de repente
  const strength = 0.45 + 0.55 * noise(Math.floor(across) * 0.73 + 40, 3, 512, 512);
  const fibre = fbm(u, v, 10, 230, 2) - 0.5, thread = noise(u * 40, v * 500, 40, 500) - 0.5, cloud = fbm(u, v, 3, 4, 3) - 0.5;
  const pore = noise(u * 90, v * 420 + 9, 90, 420), pit = pore > 0.86 ? (pore - 0.86) * 1.5 : 0;
  return 0.86 - band * 0.17 * strength + fibre * 0.15 + thread * 0.06 + cloud * 0.12 - pit;
};
save('madeira-larga', 2048, 512, wood(5, 1, 0.13), 74);
save('madeira-fina', 2048, 512, wood(17, 0.45, 0.61), 74);
save('pedra', 512, 512, (u, v) => { const w = fbm(u, v, 3, 3, 5), t = Math.abs(fbm(u + w * 0.25, v, 2, 4, 5) - 0.5), vein = Math.max(0, 1 - t * 22) * 0.1; const g = 0.86 + (fbm(u, v, 6, 6, 5) - 0.5) * 0.12 - vein; return [g, g * 0.992, g * 0.98]; });
/* Reboco passado à desempenadeira: ondas largas, riscos curtos e grão. */
save('reboco', 512, 512, (u, v) => { const wave = fbm(u, v, 4, 5, 4), grit = fbm(u, v, 90, 90, 2), drag = fbm(u + wave * 0.1, v, 6, 40, 3); return 0.5 + (wave - 0.5) * 0.7 + (drag - 0.5) * 0.24 + (grit - 0.5) * 0.2; });
/* Tecido: fios de espessura irregular, que passam por cima e por baixo. */
save('trama', 256, 256, (u, v) => {
  const N = 48, x = u * N, y = v * N, over = (Math.floor(x) + Math.floor(y)) % 2, fu = mod(x, 1), fv = mod(y, 1);
  const warp = 0.75 + 0.5 * (noise(Math.floor(x), v * 12, N, 12) - 0.5), weft = 0.75 + 0.5 * (noise(u * 12, Math.floor(y) + 7, 12, N) - 0.5);
  return (over ? Math.sin(fu * Math.PI) ** 0.7 * warp : Math.sin(fv * Math.PI) ** 0.7 * weft) * 0.72 + 0.12 + (noise(u * 128, v * 128, 128, 128) - 0.5) * 0.16;
});
/* Couro: células pequenas e irregulares, com vales finos. */
save('couro', 256, 256, (u, v) => {
  const N = 30, x = u * N, y = v * N, cx = Math.floor(x), cy = Math.floor(y); let a = 9, b = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const gx = mod(cx + i, N), gy = mod(cy + j, N), dx = cx + i + 0.15 + grid[gy * SIDE + gx] * 0.7 - x, dy = cy + j + 0.15 + grid[(gy + 99) * SIDE + gx + 50] * 0.7 - y, d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  return 0.3 + ease(clamp((b - a) * 2.6)) * 0.5 + (fbm(u, v, 8, 8, 3) - 0.5) * 0.3;
});
/* Folhas vistas de lado, com a sombra das capas nas bordas. */
const sheets = Array.from({ length: 256 }, (_, i) => 0.87 + noise(i * 0.9, 3, 512, 8) * 0.13 - (noise(i * 1.7, 9, 512, 16) > 0.88 ? 0.09 : 0));
save('folhas', 256, 64, (u, v) => { const edge = ease(clamp(Math.min(u, 1 - u) * 9)), g = sheets[Math.floor(u * 256)] * (0.98 + noise(u * 30, v * 12, 30, 12) * 0.03) * (0.6 + 0.4 * edge); return [g * 0.965, g * 0.935, g * 0.87]; }, 82);
