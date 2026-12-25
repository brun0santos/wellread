// Objetos da sala, modelados por conta. Escala: 1 = 10 cm. Cada um devolve { node, wide } e, se acende, { bulb, shade }.
import * as THREE from 'three';

const std = (color, roughness = 0.6, metalness = 0, more) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
const spin = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const mesh = (g, m, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o; };
const tube = (pts, r, seg = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 12);
const brass = () => std('#9d8c6c', 0.42, 0.8);
/** Claridade de uma cúpula acesa: mais forte junto da lâmpada, com a trama do tecido. */
let fade;
const veil = () => (fade ??= (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 128, 0, 0);
  for (const [at, v] of [[0, 150], [0.3, 255], [0.6, 190], [1, 92]]) g.addColorStop(at, `rgb(${v} ${v} ${v})`);
  x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  x.globalAlpha = 0.05; x.fillStyle = '#000';
  for (let i = 0; i < 256; i += 2) x.fillRect(i, 0, 1, 128);
  for (let i = 0; i < 128; i += 2) x.fillRect(0, i, 256, 1);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1); t.colorSpace = THREE.SRGBColorSpace;
  return t;
})());
const glow = (color) => new THREE.MeshStandardMaterial({ color: '#e6e0d4', emissive: color, emissiveMap: veil(), emissiveIntensity: 0, roughness: 0.9, side: THREE.DoubleSide });

export const MAKE = {
  /** Luminária de mesa: base de latão, haste fina e cúpula de linho. */
  lamp() {
    const node = new THREE.Group(), metal = brass(), shade = glow('#ffdcae');
    node.add(mesh(spin([[0, 0], [0.42, 0], [0.43, 0.03], [0.41, 0.06], [0.1, 0.085], [0.045, 0.13], [0.03, 0.22], [0.026, 1.36], [0, 1.36]]), metal));
    const cup = mesh(spin([[0.66, 1.18], [0.43, 1.98]], 64), shade); cup.castShadow = false;
    const rim = std('#8d8069', 0.5, 0.6);
    for (const [r, y] of [[0.66, 1.18], [0.43, 1.98]]) { const o = mesh(new THREE.TorusGeometry(r, 0.009, 8, 64), rim, false); o.rotation.x = Math.PI / 2; o.position.y = y; node.add(o); }
    node.add(cup);
    return { node, wide: 0.7, shade, bulb: [0, 1.5, 0], open: 0.86 };
  },
  /** Luminária de biblioteca: cúpula deitada de vidro opalino, sobre um arco de latão. */
  banker() {
    const node = new THREE.Group(), metal = brass(), shade = new THREE.MeshStandardMaterial({ color: '#e6e0d2', emissive: '#ffd8a6', emissiveIntensity: 0, roughness: 0.28, side: THREE.DoubleSide });
    node.add(mesh(spin([[0, 0], [0.5, 0], [0.52, 0.035], [0.48, 0.08], [0.16, 0.12], [0.08, 0.2], [0.05, 0.3], [0, 0.3]]), metal));
    node.add(mesh(tube([[0, 0.2, 0], [0, 0.8, -0.12], [0, 1.4, -0.16], [0, 1.72, 0]], 0.032), metal));
    // Meia calha: um perfil em arco esticado na largura.
    const arc = new THREE.Shape(); arc.absarc(0, 0, 0.36, 0.12, Math.PI - 0.12, false); arc.absarc(0, 0, 0.335, Math.PI - 0.12, 0.12, true);
    const g = new THREE.ExtrudeGeometry(arc, { depth: 1.5, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 28 });
    g.translate(0, 0, -0.75); g.rotateY(Math.PI / 2);
    const cup = mesh(g, shade); cup.position.set(0, 1.45, 0.06); cup.rotation.x = 0.16; cup.castShadow = false;
    node.add(cup);
    for (const s of [-1, 1]) { const k = mesh(new THREE.SphereGeometry(0.035, 16, 12), metal, false); k.position.set(s * 0.8, 1.76, 0.06); node.add(k); }
    return { node, wide: 0.85, shade, dim: 0.42, bulb: [0, 1.56, 0.08], open: 1.02 };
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
    g.translate(0.012, 0.012, -0.4);
    node.add(mesh(g, std('#bdb7ad', 0.7)));
    return { node, wide: 0.66, end: true };
  },
};
