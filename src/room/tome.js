// O livro como objeto: capa dura dobrada em volta das folhas, lombada curva, vinco e bordas arredondadas.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { weave, grain, leaves } from './matter.js';
import { hash } from '../rows.js';
import { hinge } from './plan.js';

const once = (make) => { let x; return () => (x ??= make()); };
const TH = 0.034; // espessura do papelão
const ART = 0.9; // parte da textura que é a lombada; o resto é tecido liso, para as capas

/** Varre um retângulo de cantos redondos ao longo de um caminho visto de cima. Pontos: { x, z, nx, nz, u }. */
function sweep(path, h, { from = 0, total = h, out = 0 } = {}) {
  const r = Math.min(0.013, TH / 2), loop = [];
  for (const [cx, cy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (const da of [0, 45, 90]) {
    const a = ((a0 + da) * Math.PI) / 180;
    loop.push({ n: cx * (TH / 2 - r) + r * Math.cos(a), y: (cy > 0 ? h - r : r) + r * Math.sin(a), an: Math.cos(a), ay: Math.sin(a) });
  }
  const pos = [], nor = [], uv = [], uv1 = [], idx = [], K = loop.length;
  for (const p of path) for (let k = 0; k <= K; k++) {
    const q = loop[k % K], outer = p.u !== null && q.an > 0.5;
    pos.push(p.x + p.nx * (q.n + out), from + q.y, p.z + p.nz * (q.n + out)); nor.push(p.nx * q.an, q.ay, p.nz * q.an);
    uv.push(outer ? p.u * ART : 0.96, (from + q.y) / total); uv1.push(p.s, from + q.y);
  }
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < K; k++) { const a = i * (K + 1) + k, b = a + K + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  // Pontas: as bordas da frente das capas.
  for (const [i, flip] of [[0, false], [path.length - 1, true]]) {
    const p = path[i], base = pos.length / 3, dir = flip ? -1 : 1;
    for (const q of loop) { pos.push(p.x + p.nx * (q.n + out), from + q.y, p.z + p.nz * (q.n + out)); nor.push(0, 0, -1 * (p.end || dir * 1)); uv.push(0.96, (from + q.y) / total); uv1.push(p.s, from + q.y); }
    for (let k = 1; k < K - 1; k++) idx.push(...(flip ? [base, base + k, base + k + 1] : [base, base + k + 1, base + k]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  g.setIndex(idx);
  return g;
}
/** Os volumes de couro são costurados em cordões, que fazem relevo na lombada. Alturas a partir da base, em relação ao livro. */
const leathery = (m) => m.t > 0.46, CORDS = [0.075, 0.175, 0.825, 0.925], CORD = 0.05;
export const bulge = (t) => Math.min(0.11, t * 0.3);
/** `part`: 'all', ou 'body' (sem a capa da frente) e 'front' para o livro que vai se abrir. Centro na base; a lombada olha para +z e a capa para +x. */
export function shell({ t, h, w }, part = 'all') {
  const x = t / 2 - TH / 2, b = bulge(t), zc = w / 2 - b, raw = [];
  const side = (s) => [[s * x, -w / 2], [s * x, zc - 0.15], [s * (x - 0.014), zc - 0.105], [s * (x - 0.014), zc - 0.075], [s * x, zc - 0.02]];
  if (part !== 'body') raw.push(...side(1).map((p) => [...p, null]));
  if (part === 'front') raw.length = 3;
  if (part !== 'front') {
    if (part === 'body') raw.push([x - 0.014, zc - 0.09, null], [x, zc - 0.02, null]);
    for (let i = 0; i <= 12; i++) { const f = (i / 12) * Math.PI; raw.push([x * Math.cos(f), zc + (b - TH / 2) * Math.sin(f), 1 - (1 - Math.cos(f)) / 2]); }
    raw.push(...side(-1).reverse().map((p) => [...p, null]));
  }
  let s = 0;
  const path = raw.map(([px, pz, u], i) => {
    const p = raw[Math.max(0, i - 1)], q = raw[Math.min(raw.length - 1, i + 1)], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
    if (i) s += Math.hypot(px - raw[i - 1][0], pz - raw[i - 1][1]);
    return { x: px, z: pz, nx: dz / l, nz: -dx / l, u, s, end: 1 };
  });
  const book = sweep(path, h), spine = path.filter((p) => p.u > 0.03 && p.u < 0.97); // sem as beiradas, para não encostar no vizinho
  if (part === 'front' || !leathery({ t })) return book;
  const parts = [book, ...CORDS.map((v) => sweep(spine, CORD, { from: v * h - CORD / 2, total: h, out: TH * 0.55 }))], whole = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return whole;
}
/** O livro sem detalhes, em tamanho 1: é ele que faz a sombra de todos, num desenho só por luz. */
export const plainBook = once(() => {
  const s = new THREE.Shape(), k = 6; s.moveTo(-0.5, 0.5); s.lineTo(0.5, 0.5);
  for (let i = 0; i <= k; i++) { const a = (i / k) * Math.PI; s.lineTo(0.5 * Math.cos(a), -0.43 - 0.07 * Math.sin(a)); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
  return g;
});
/** Medidas da sombra: um pouco para dentro do livro, para ele não escurecer a si mesmo. O topo fica logo abaixo das folhas. */
export const castSize = ({ t, h, w }) => ({ sx: t - 0.026, sy: h - 0.08, sz: w - 0.03, y: 0.004, z: 0 });
/** Cabeceado: a tirinha de tecido que arremata as folhas junto da lombada. */
export const bandSize = ({ t, h, w }) => ({ sx: t - TH * 2, sy: 0.05, sz: 0.05, y: h - 0.062, z: w / 2 - bulge(t) - 0.005 });
/** Miolo, em tamanho 1: as folhas ficam recuadas em relação às capas e o corte da frente é levemente côncavo. */
export const block = (() => {
  let g;
  return () => (g ??= (() => {
    const box = new THREE.BoxGeometry(1, 1, 1, 6, 1, 1), p = box.attributes.position, uv = box.attributes.uv, n = box.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      if (p.getZ(i) < 0) p.setZ(i, p.getZ(i) + 0.03 * (1 - 4 * x * x));
      if (Math.abs(n.getY(i)) > 0.5 || Math.abs(n.getZ(i)) > 0.5) uv.setXY(i, x + 0.5, uv.getY(i)); else uv.setXY(i, 0.5, uv.getY(i));
    }
    box.translate(0, 0.5, 0);
    return box;
  })());
})();
export const blockSize = ({ t, h, w }) => ({ sx: t - TH * 2 + 0.004, sy: h - 0.11, sz: w - 0.05 - bulge(t) * 0.75, y: 0.055, z: 0.05 / 2 - bulge(t) * 0.375 });

/* ---------- lombada ---------- */

const FACE = '"Newsreader Variable", "Literata Variable", Georgia, serif';
export const letters = () => Promise.all([`500 40px ${FACE}`, `italic 400 40px ${FACE}`].map((f) => document.fonts.load(f))).catch(() => {});
/** Quebra em até `max` linhas; devolve null se não couber. */
function lines(x, text, wide, max) {
  const out = [''];
  for (const word of text.split(' ')) { const next = out.at(-1) ? `${out.at(-1)} ${word}` : word; if (x.measureText(next).width <= wide) out[out.length - 1] = next; else { if (x.measureText(word).width > wide) return null; out.push(word); if (out.length > max) return null; } }
  return out;
}
/** Desenha a lombada: tecido, filetes, título e autor. A leitura vai de cima para baixo: deitado com a capa para cima, o livro se lê direito. */
export function spineArt(d, { t, h }, c, scale = 1) {
  const H = Math.round(1024 * scale), unit = H / h, art = Math.max(24, Math.round(t * 1.12 * unit)), W = Math.round(art / ART), el = document.createElement('canvas'), x = el.getContext('2d'), seed = hash(`${d.id}l`);
  el.width = W; el.height = H;
  x.fillStyle = c.main; x.fillRect(0, 0, W, H);
  // Filetes: cinco desenhos, sempre discretos.
  const style = seed % 5, bar = (y, k) => x.fillRect(0, y * H, art, Math.max(1, k * H));
  x.fillStyle = c.second;
  if (leathery({ t })) for (const v of CORDS) for (const s of [-1, 1]) bar(1 - v + s * (CORD / h / 2 + 0.009) - 0.0012, 0.0024); // um filete dourado de cada lado do cordão
  else if (style === 0) { bar(0.045, 0.004); bar(0.057, 0.0016); bar(0.942, 0.0016); bar(0.95, 0.004); }
  else if (style === 1) { bar(0.05, 0.022); bar(0.93, 0.022); }
  else if (style === 2) { for (const y of [0.05, 0.075, 0.925, 0.95]) bar(y, 0.0032); }
  else if (style === 3) { x.globalAlpha = 0.9; bar(0, 0.075); x.globalAlpha = 1; }
  const top = leathery({ t }) ? 0.225 : style === 3 ? 0.11 : style === 2 ? 0.1 : 0.095, room = ((leathery({ t }) ? 0.775 : 0.905) - top) * H;
  x.save();
  x.translate(art / 2, top * H); x.rotate(Math.PI / 2);
  x.fillStyle = c.ink; x.textBaseline = 'middle';
  const author = d.author ? d.author.split(/[;,]/)[0].trim() : '', short = author.split(' ').at(-1);
  const max = art * 0.74;
  let said = null, size = Math.min(max * 0.84, H * 0.078);
  const least = Math.min(size, H * 0.032);
  x.font = `italic 450 ${Math.min(max * 0.62, H * 0.046)}px ${FACE}`;
  const name = author && x.measureText(author).width < room * 0.36 ? author : short, nameW = author && max > H * 0.03 ? x.measureText(name).width : 0;
  const free = room - (nameW ? nameW + H * 0.045 : 0);
  for (; size >= least; size *= 0.93) {
    x.font = `560 ${size}px ${FACE}`;
    const rows = Math.max(1, Math.floor(max / (size * 1.06)));
    said = lines(x, d.title, free, rows);
    if (said) break;
  }
  if (!said) { size = least; x.font = `560 ${size}px ${FACE}`; let s = d.title; while (s.length > 4 && x.measureText(`${s}…`).width > free) s = s.slice(0, -1).trimEnd(); said = [s === d.title ? s : `${s}…`]; }
  said.forEach((l, k) => x.fillText(l, 0, (k - (said.length - 1) / 2) * size * 1.06 + size * 0.04));
  if (nameW) { x.font = `italic 450 ${Math.min(max * 0.62, H * 0.046)}px ${FACE}`; x.textAlign = 'right'; x.fillText(name, room, H * 0.002); }
  x.restore();
  // O tempo: manchas largas que mudam o tom do pano, e pontinhos de uso.
  let s = seed || 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) { const r = art * (0.3 + rnd() * 0.7), cx = rnd() * art, cy = rnd() * H, g = x.createRadialGradient(cx, cy, 0, cx, cy, r), tone = i % 2 ? '255 240 214' : '22 14 6'; g.addColorStop(0, `rgb(${tone} / ${0.03 + rnd() * 0.05})`); g.addColorStop(1, `rgb(${tone} / 0)`); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); }
  for (let i = 0; i < 70; i++) { x.fillStyle = `rgb(${i % 3 ? '255 244 224' : '20 12 5'} / ${rnd() * 0.1})`; x.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2 * scale, 1 + rnd() * 3 * scale); }
  // Quinas roídas: a tinta sai primeiro no alto, na base e ao longo dos vincos.
  for (let i = 0; i < 150; i++) { const end = i % 3, k = rnd() ** 3; x.fillStyle = `rgb(238 222 196 / ${0.1 + rnd() * 0.3})`; if (end < 2) x.fillRect(rnd() * art, end ? H - 1 - k * H * 0.014 : k * H * 0.014, 2 + rnd() * 9 * scale, 1 + rnd() * scale); else x.fillRect((i % 2 ? 0.05 : 0.95) * art + (rnd() - 0.5) * art * 0.03, rnd() * H, 1, 3 + rnd() * 26 * scale); }
  // A curva da lombada e o vinco: as beiradas recebem um pouco menos de luz, as pontas são mais gastas.
  const curve = x.createLinearGradient(0, 0, art, 0);
  for (const [at, v] of [[0, 0.3], [0.07, 0.1], [0.24, 0], [0.76, 0], [0.93, 0.1], [1, 0.3]]) curve.addColorStop(at, `rgb(0 0 0 / ${v})`);
  x.fillStyle = curve; x.fillRect(0, 0, art, H);
  const worn = x.createLinearGradient(0, 0, 0, H);
  for (const [at, v] of [[0, 0.16], [0.012, 0.05], [0.03, 0], [0.97, 0], [0.988, 0.05], [1, 0.16]]) worn.addColorStop(at, `rgb(255 250 240 / ${v})`);
  x.fillStyle = worn; x.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(el);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
/** Encadernação: a maioria em tecido, os volumes grossos em couro fosco, alguns em papel. `plain`: sem relevo. */
export function binding(d, m, color, plain) {
  const kind = leathery(m) ? 'leather' : hash(`${d.id}e`) % 3 ? 'cloth' : 'paper', mat = new THREE.MeshStandardMaterial({ map: blank(), color, roughness: { leather: 0.46, cloth: 0.84, paper: 0.58 }[kind] });
  if (!plain) { mat.bumpMap = kind === 'leather' ? grain() : weave(); mat.bumpMap.channel = 1; mat.bumpScale = { leather: 0.7, cloth: 0.95, paper: 0.12 }[kind]; }
  return mat;
}
/** Uma textura branca: o material já nasce com lugar para o desenho e não precisa ser recompilado quando ele chega. */
export const blank = once(() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; });
/** A arte da capa, um triz acima do papelão, com os mesmos cantos. */
export function plate({ t, h, w }) {
  const off = hinge(t) + 0.03, g = new THREE.PlaneGeometry(w - off, h - 0.006); // começa depois do vinco, como numa encadernação em meia tela
  g.rotateY(Math.PI / 2); // olha para +x; o lado esquerdo da arte cai em +z, junto da lombada
  g.translate(t / 2 + 0.0015, h / 2, -off / 2 + 0.002);
  return g;
}
export { leaves, TH };
