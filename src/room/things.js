// Objetos da sala, modelados por conta. Escala: 1 = 10 cm. Cada um devolve { node, wide } e, se acende, { bulb, shade }.
import * as THREE from 'three';
import { tweak, marble } from './matter.js';

const std = (color, roughness = 0.6, metalness = 0, more) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
const spin = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
/** Na qualidade baixa as peças têm a mesma forma, com materiais que não pedem outro programa à placa de vídeo. */
let simple = false;
export const make = (name, plain) => { simple = !!plain; return MAKE[name](); };
/** O latão usa cor por vértice (ver `turned`); peças sem recantos ficam com a cor cheia. */
const whole = (g) => { if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); return g; };
const mesh = (g, m, shadow = true) => { if (m.vertexColors) whole(g); const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o; };
const tube = (pts, r, seg = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 12);
const drawn = {}, paint = (key, w, h, draw, srgb) => (drawn[key] ??= (() => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  let s = 11; draw(c.getContext('2d'), () => (s = (s * 16807) % 2147483647) / 2147483647);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
})());
/** O polimento do latão: riscos finos do torno, em volta da peça, e zonas embaçadas pelo tempo e pelo toque. */
const polish = () => paint('polimento', 256, 512, (x, rnd) => {
  x.fillStyle = 'rgb(118 118 118)'; x.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 36; i++) {
    const r = 20 + rnd() * 80, a = rnd() * 256, b = rnd() * 512, v = rnd() < 0.6 ? 255 : 40, k = 0.05 + rnd() * 0.13;
    for (const dx of [-256, 0, 256]) for (const dy of [-512, 0, 512]) { if (a + dx + r < 0 || a + dx - r > 256 || b + dy + r < 0 || b + dy - r > 512) continue; const g = x.createRadialGradient(a + dx, b + dy, 0, a + dx, b + dy, r); g.addColorStop(0, `rgb(${v} ${v} ${v} / ${k})`); g.addColorStop(1, `rgb(${v} ${v} ${v} / 0)`); x.fillStyle = g; x.fillRect(a + dx - r, b + dy - r, r * 2, r * 2); }
  }
  for (let y = 0; y < 512; y++) { const v = rnd() < 0.5 ? 255 : 0; x.fillStyle = `rgb(${v} ${v} ${v} / ${rnd() * 0.13})`; x.fillRect(0, y, 256, 1); }
});
// Um brilho muito acima do branco serrilha o contorno: a média das amostras da borda não o amacia.
const CAP = 'gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.25));';
const brass = () => (simple ? std('#c09a5e', 0.17, 1) : tweak(std('#d9b978', 0.4, 1, { vertexColors: true, roughnessMap: polish(), bumpMap: polish(), bumpScale: 0.12 }), 'latao', 'opaque_fragment', CAP));
/** Peça torneada: o perfil é suavizado, e os recantos, onde o pano de polir não chega, guardam a pátina escura. */
function turned(pts, seg = 72) {
  if (simple) return spin(pts, 40);
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal'), n = (pts.length - 1) * 4;
  const line = Array.from({ length: n + 1 }, (_, i) => { const p = curve.getPoint(i / n); return new THREE.Vector2(Math.max(0, p.x), p.y); });
  const far = [0]; for (let i = 1; i <= n; i++) far.push(far[i - 1] + line[i].distanceTo(line[i - 1]));
  // Quanto cada ponto fica abaixo da linha entre os vizinhos próximos: é um recanto.
  const at = (s) => { let i = 1; while (i < n && far[i] < s) i++; return line[i - 1].clone().lerp(line[i], Math.min(1, Math.max(0, (s - far[i - 1]) / (far[i] - far[i - 1] || 1)))); };
  const deep = line.map((p, i) => { let d = 0; for (const r of [0.018, 0.04]) { const a = at(Math.max(0, far[i] - r)), b = at(Math.min(far[n], far[i] + r)), tx = b.x - a.x, ty = b.y - a.y, len = Math.hypot(tx, ty) || 1; d += Math.max(0, (((a.x + b.x) / 2 - p.x) * ty - ((a.y + b.y) / 2 - p.y) * tx) / len / r); } return Math.min(1, d * 1.5); });
  const g = new THREE.LatheGeometry(line, seg), uv = g.attributes.uv, colour = new Float32Array(uv.count * 3);
  for (let i = 0; i < uv.count; i++) { const k = i % (n + 1), d = deep[k]; uv.setY(i, far[k] * 0.8); colour.set([1 - 0.62 * d, 1 - 0.72 * d, 1 - 0.8 * d], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  return g;
}
/** Mármore escuro com veios claros, polido. */
const nero = () => simple ? std('#1d1815', 0.2) : std('#ffffff', 0.1, 0, { userData: { gloss: true }, map: paint('nero', 512, 512, (x, rnd) => {
  x.fillStyle = '#120e0c'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 24; i++) { const r = 30 + rnd() * 90, a = rnd() * 512, b = rnd() * 512, g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgb(92 74 60 / ${rnd() * 0.22})`); g.addColorStop(1, 'rgb(92 74 60 / 0)'); x.fillStyle = g; x.fillRect(a - r, b - r, r * 2, r * 2); }
  for (let i = 0; i < 26; i++) {
    let a = rnd() * 512, b = rnd() * 512, way = 0.7 + (rnd() - 0.5) * 1.3; const big = rnd() < 0.3;
    for (let q = 0; q < 46; q++) { const c = a + Math.cos(way) * 9, d = b + Math.sin(way) * 9; x.strokeStyle = `rgb(240 222 196 / ${(big ? 0.95 : 0.4) * (0.3 + rnd() * 0.7)})`; x.lineWidth = (big ? 4 : 1.6) * (0.4 + rnd()); x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); a = c; b = d; way += (rnd() - 0.5) * 0.75; }
  }
}, true) });
/** A pedra é cortada de um bloco: o veio atravessa o tampo e desce pela borda. */
const cut = (g) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.9 + 0.37, (p.getZ(i) - p.getY(i)) * 0.9 + 0.2); return g; };
/** Onde a peça encosta na madeira quase não chega luz: é o que a assenta na tábua. */
function rest(r) {
  const o = new THREE.Mesh(new THREE.CircleGeometry(r * 1.5, 48), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: paint('contato', 256, 256, (x) => { const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [at, k] of [[0, 0.9], [0.655, 0.9], [0.69, 0.6], [0.76, 0.28], [0.87, 0.08], [1, 0]]) g.addColorStop(at, `rgb(14 6 2 / ${k})`); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }, true) }));
  o.rotation.x = -Math.PI / 2; o.position.y = 0.003; return o;
}
/** Claridade de uma cúpula acesa: um clarão na altura da lâmpada, que cai para as beiras, atravessando a trama irregular do linho. */
const fade = {};
const veil = () => (fade[simple] ??= (() => {
  const W = simple ? 1024 : 2048, H = simple ? 128 : 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, H, 0, 0);
  for (const [at, v] of [[0, 128], [0.05, 160], [0.24, 226], [0.4, 255], [0.52, 240], [0.75, 165], [0.95, 104], [1, 84]]) g.addColorStop(at, `rgb(${v} ${v} ${v})`);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // Pregas: cada uma sobe clara e termina na dobra, onde o pano é duplo e passa menos luz.
  const FOLDS = 88;
  for (let i = 0; i < FOLDS; i++) {
    const a = (i / FOLDS) * W, w = W / FOLDS, p = x.createLinearGradient(a, 0, a + w, 0), k = 0.2 + rnd() * 0.1;
    for (const [at, v] of [[0, k], [0.2, 0.03], [0.6, 0], [0.88, k * 0.45], [1, k]]) p.addColorStop(at, `rgb(70 32 8 / ${v})`);
    x.fillStyle = p; x.fillRect(a, 0, w + 0.5, H);
  }
  // A trama fina da seda.
  for (let i = 0; i < H; i += 2) { x.fillStyle = `rgb(70 32 8 / ${rnd() * 0.07})`; x.fillRect(0, i, W, 1); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = simple ? 2 : 16;
  return t;
})());
// De raspão, a luz atravessa mais pano: as beiradas da cúpula escurecem e ficam mais quentes.
const EDGE = '{ float f = abs(dot(normalize(vViewPosition), normal)); totalEmissiveRadiance *= mix(vec3(.34, .2, .1), vec3(1.), pow(f, .8)); }';
// Vidro opalino: a claridade se junta na parte de baixo, perto da lâmpada, e o alto fica leitoso.
const OPAL = '{ float up = clamp(normal.y, 0., 1.); totalEmissiveRadiance *= mix(vec3(1.), vec3(.3, .2, .12), smoothstep(.1, 1., up)); }';
const glow = (color, more, code = EDGE) => tweak(new THREE.MeshStandardMaterial({ color: '#d8ccb6', emissive: color, emissiveIntensity: 0, roughness: 0.9, side: THREE.DoubleSide, ...more }), code, 'emissivemap_fragment', code);
/** Corrente de contas para acender: pende reta e termina num pingente. */
function chain(node, metal, x, top, z, long) {
  if (simple) { const o = mesh(new THREE.CylinderGeometry(0.006, 0.006, long, 6), metal, false); o.position.set(x, top - long / 2, z); node.add(o); }
  const n = Math.round(long / 0.026), beads = simple ? null : new THREE.InstancedMesh(whole(new THREE.SphereGeometry(0.0095, 8, 6)), metal, n), m = new THREE.Matrix4();
  if (beads) for (let i = 0; i < n; i++) beads.setMatrixAt(i, m.makeTranslation(x, top - i * 0.026, z));
  const end = mesh(turned([[0, 0], [0.014, 0.008], [0.022, 0.03], [0.018, 0.055], [0.007, 0.075], [0, 0.078]], 20), metal, false); end.position.set(x, top - long - 0.07, z);
  if (beads) node.add(beads); node.add(end);
}
/** Fio encapado em tecido, que some atrás da tábua. */
const cord = (from, side = 1) => mesh(tube([[side * 0.1, 0.03, -from], [side * 0.24, 0.018, -from - 0.2], [side * 0.5, 0.018, -0.74], [side * 0.58, 0.016, -0.94], [side * 0.59, -0.12, -0.965]], 0.014), std('#4a3526', 0.95));


const MAKE = {
  /** Luminária de mesa: pé de pedra, haste torneada em latão e cúpula de seda pregueada, com viés e pináculo. */
  lamp() {
    const node = new THREE.Group(), metal = brass(), shade = glow('#ffc27e', { emissiveMap: veil() });
    // O tampo da pedra tem um degrau e as quinas quebradas.
    if (!simple) node.add(rest(0.405));
    node.add(mesh(cut(turned([[0, 0], [0.37, 0], [0.392, 0.002], [0.403, 0.012], [0.405, 0.022], [0.405, 0.044], [0.402, 0.053], [0.392, 0.058], [0.372, 0.059], [0.364, 0.062], [0.36, 0.07], [0.352, 0.076], [0.335, 0.077], [0, 0.077]], 96)), nero()));
    // De baixo para cima: prato, colo, anel, balaústre, anel, haste, anel e bocal.
    node.add(mesh(turned([[0, 0.076], [0.285, 0.076], [0.297, 0.079], [0.302, 0.088], [0.298, 0.098], [0.286, 0.102], [0.276, 0.101], [0.27, 0.105], [0.266, 0.114], [0.254, 0.119], [0.235, 0.12], [0.17, 0.13], [0.105, 0.156], [0.066, 0.198], [0.05, 0.245], [0.046, 0.268], [0.066, 0.276], [0.074, 0.29], [0.066, 0.304], [0.044, 0.312], [0.036, 0.345], [0.043, 0.42], [0.055, 0.5], [0.058, 0.56], [0.051, 0.63], [0.037, 0.71], [0.028, 0.77], [0.027, 0.79], [0.044, 0.797], [0.05, 0.808], [0.044, 0.819], [0.024, 0.828], [0.021, 0.86], [0.021, 1.13], [0.04, 1.138], [0.046, 1.15], [0.04, 1.162], [0.026, 1.17], [0.05, 1.2], [0.058, 1.22], [0.058, 1.38], [0, 1.4]]), metal));
    // A cúpula abre em curva suave, como pano esticado entre dois aros.
    const LOW = 1.17, HIGH = 1.95, at = (t) => 0.63 - 0.27 * (t + 0.42 * t * (1 - t)), cup = mesh(spin(Array.from({ length: 15 }, (_, i) => [at(i / 14), LOW + (HIGH - LOW) * (i / 14)]), 88), shade); cup.castShadow = false;
    node.add(cup);
    const trim = std('#c9a877', 0.8, 0, { emissive: '#ff9a4a', emissiveIntensity: 0.12 });
    const ring = (r, y, thick, m, tall = 1) => { const o = mesh(new THREE.TorusGeometry(r, thick, simple ? 5 : 10, simple ? 48 : 88), m, false); o.rotation.x = Math.PI / 2; o.scale.z = tall; o.position.y = y; node.add(o); };
    ring(at(0) - 0.003, LOW + 0.012, 0.006, trim, 2.4); ring(at(1), HIGH - 0.01, 0.006, trim, 2.2); // viés
    ring(at(0) - 0.011, LOW + 0.032, 0.004, metal); ring(at(1) + 0.006, HIGH - 0.028, 0.0035, metal); // cordão dourado
    // Aranha que segura a cúpula e o pináculo.
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.4, o = mesh(new THREE.CylinderGeometry(0.006, 0.006, at(1), 8), metal, false); o.rotation.set(0, -a, Math.PI / 2); o.position.set(Math.cos(a) * at(1) / 2, HIGH - 0.03, Math.sin(a) * at(1) / 2); node.add(o); }
    node.add(mesh(turned([[0, 1.9], [0.022, 1.905], [0.024, 1.935], [0.01, 1.945], [0.012, 1.965], [0.03, 1.975], [0.012, 1.988], [0.022, 2.008], [0.028, 2.032], [0.02, 2.058], [0.007, 2.078], [0, 2.082]], 28), metal, false));
    chain(node, metal, 0.13, LOW + 0.02, 0.16, 0.2);
    node.add(cord(0.36));
    return { node, wide: 0.7, shade, dim: 0.64, bulb: [0, 1.5, 0], open: 0.84, rise: 0.46 };
  },
  /** Luminária de biblioteca: cúpula deitada de vidro opalino, com cabeceiras e friso de latão, sobre um arco torneado. */
  banker() {
    const node = new THREE.Group(), metal = brass(), shade = glow('#ffc88c', { color: '#a89a80', roughness: 0.14 }, OPAL);
    if (!simple) node.add(rest(0.5));
    node.add(mesh(turned([[0, 0], [0.48, 0], [0.5, 0.012], [0.5, 0.036], [0.485, 0.05], [0.42, 0.058], [0.405, 0.074], [0.3, 0.086], [0.18, 0.112], [0.105, 0.155], [0.07, 0.21], [0.06, 0.25], [0.082, 0.26], [0.09, 0.275], [0.082, 0.29], [0.05, 0.3], [0, 0.302]], 72), metal));
    node.add(mesh(tube([[0, 0.2, 0], [0, 0.8, -0.12], [0, 1.4, -0.16], [0, 1.74, 0]], 0.026), metal));
    // Meia calha: um perfil em arco esticado na largura.
    const cup = new THREE.Group(), R = 0.36, arch = (r, thin, deep, bevel, m) => {
      const arc = new THREE.Shape(); arc.absarc(0, 0, r, 0.1, Math.PI - 0.1, false); arc.absarc(0, 0, r - thin, Math.PI - 0.1, 0.1, true);
      const g = new THREE.ExtrudeGeometry(arc, { depth: deep, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 40 });
      g.translate(0, 0, -deep / 2); g.rotateY(Math.PI / 2);
      const o = mesh(g, m); o.castShadow = false; cup.add(o); return o;
    };
    arch(R, 0.022, 1.44, 0.008, shade);
    for (const s of [-1, 1]) arch(R + 0.008, 0.04, 0.03, 0.005, metal).position.x = s * 0.735; // cabeceiras
    for (const side of [-1, 1]) { const o = mesh(new THREE.CylinderGeometry(0.009, 0.009, 1.46, 10), metal, false); o.rotation.z = Math.PI / 2; o.position.set(0, R * Math.sin(0.1) - 0.006, side * R * Math.cos(0.1)); cup.add(o); } // friso
    cup.position.set(0, 1.45, 0.06); cup.rotation.x = 0.16; node.add(cup);
    // O parafuso que prende o vidro ao arco.
    const knob = mesh(turned([[0, 0], [0.05, 0], [0.054, 0.012], [0.03, 0.022], [0.018, 0.035], [0.03, 0.055], [0.032, 0.072], [0.018, 0.092], [0, 0.098]], 28), metal, false); knob.position.set(0, 1.805, 0.1); knob.rotation.x = 0.16; node.add(knob);
    chain(node, metal, 0.3, 1.46, 0.2, 0.26);
    node.add(cord(0.46));
    return { node, wide: 0.85, shade, dim: 0.24, bulb: [0, 1.56, 0.08], open: 1.02 };
  },
  plant() {
    const node = new THREE.Group();
    node.add(mesh(spin([[0, 0], [0.27, 0], [0.3, 0.03], [0.4, 0.62], [0.41, 0.68], [0.375, 0.68], [0.365, 0.6], [0, 0.58]]), std('#cfc9be', 0.92)));
    const soil = mesh(new THREE.CircleGeometry(0.37, 32), std('#3d3026', 1), false); soil.rotation.x = -Math.PI / 2; soil.position.y = 0.6; node.add(soil);
    const leaf = new THREE.PlaneGeometry(0.13, 0.42, 4, 8), p = leaf.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = p.getY(i) / 0.42 + 0.5, u = p.getX(i) / 0.065; p.setX(i, u * 0.068 * Math.sin(Math.PI * Math.min(1, v * 0.94 + 0.04)) ** 0.75); p.setY(i, v * 0.42); p.setZ(i, Math.sin(v * 1.9) * 0.085 - (1 - u * u) * 0.014); }
    leaf.computeVertexNormals();
    const spots = [], stem = std('#6d6248', 0.9);
    let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + rnd() * 0.5, out = 0.2 + rnd() * 0.4, up = 0.8 + rnd() * 0.75, c = new THREE.CatmullRomCurve3([[0, 0.58, 0], [Math.cos(a) * out * 0.35, 0.6 + up * 0.5, Math.sin(a) * out * 0.35], [Math.cos(a) * out, 0.6 + up, Math.sin(a) * out]].map((q) => new THREE.Vector3(...q)));
      node.add(mesh(new THREE.TubeGeometry(c, 14, 0.009, 6), stem));
      for (let q = 0.26; q <= 1; q += 0.105) spots.push([c.getPoint(Math.min(1, q)), a + (spots.length % 2 ? 1.25 : -1.25) + rnd() * 0.5, 0.5 + rnd() * 0.5, q > 0.95 ? 0.15 : 0.75 + rnd() * 0.4]);
    }
    const all = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ roughness: 0.72, side: THREE.DoubleSide }), spots.length), o = new THREE.Object3D(), col = new THREE.Color();
    spots.forEach(([at, a, k, lie], i) => { o.position.copy(at); o.rotation.set(0, 0, 0); o.rotateY(-a + Math.PI / 2); o.rotateX(lie); o.scale.setScalar(k * 0.95); o.updateMatrix(); all.setMatrixAt(i, o.matrix); all.setColorAt(i, col.setHSL(0.215 + (i % 5) * 0.006, 0.2, 0.3 + (i % 7) * 0.018)); });
    all.castShadow = all.receiveShadow = true;
    node.add(all);
    return { node, wide: 0.75 };
  },
  glass() {
    const node = new THREE.Group(), wood = std('#77604c', 0.72), sand = std('#dccdb0', 1);
    for (const y of [0, 1.02]) { const o = mesh(spin([[0, 0], [0.29, 0], [0.31, 0.03], [0.29, 0.075], [0, 0.075]]), wood); o.position.y = y; node.add(o); }
    for (let k = 0; k < 3; k++) { const o = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.96, 12), wood); const a = (k / 3) * Math.PI * 2 + 0.5; o.position.set(Math.cos(a) * 0.25, 0.55, Math.sin(a) * 0.25); node.add(o); }
    const bulb = []; for (let i = 0; i <= 32; i++) { const v = i / 32, r = 0.022 + 0.18 * Math.abs(Math.sin((v - 0.5) * Math.PI)) ** 0.62 * (1 - Math.max(0, Math.abs(v - 0.5) * 2 - 0.86) * 2.6); bulb.push([r, 0.075 + v * 0.945]); }
    const clear = mesh(spin(bulb), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false }), false); clear.renderOrder = 3; node.add(clear);
    node.add(mesh(spin([[0, 0.08], [0.165, 0.08], [0.175, 0.13], [0.1, 0.24], [0, 0.32]]), sand), mesh(spin([[0, 0.6], [0.05, 0.63], [0.13, 0.75], [0.125, 0.76], [0, 0.735]]), sand));
    return { node, wide: 0.34 };
  },
  mug() {
    const node = new THREE.Group(), clay = std('#dbd6cc', 0.62);
    node.add(mesh(spin([[0, 0.05], [0.3, 0.05], [0.4, 0.075], [0.52, 0.11], [0.53, 0.095], [0.4, 0.045], [0.28, 0.0], [0, 0.0]]), clay));
    node.add(mesh(spin([[0, 0.06], [0.2, 0.06], [0.27, 0.12], [0.315, 0.3], [0.33, 0.52], [0.322, 0.53], [0.305, 0.52], [0.285, 0.3], [0.24, 0.13], [0, 0.11]]), clay));
    const coffee = mesh(new THREE.CircleGeometry(0.298, 40), std('#3a2215', 0.18), false); coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.44; node.add(coffee);
    const ear = mesh(new THREE.TorusGeometry(0.115, 0.024, 12, 28, Math.PI * 1.25), clay); ear.position.set(0.33, 0.31, 0); ear.rotation.z = -Math.PI * 0.62; node.add(ear);
    return { node, wide: 0.55 };
  },
  bookend() {
    const node = new THREE.Group(), s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(0.62, 0); s.absarc(0, 0, 0.62, 0, Math.PI / 2, false); s.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 32 });
    g.translate(0.012, 0, -0.4); // um triz afundado: nenhuma luz passa por baixo
    node.add(mesh(g, marble()));
    return { node, wide: 0.66, end: true };
  },
};
