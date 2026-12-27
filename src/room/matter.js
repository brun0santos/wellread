// A matéria da sala: madeira, reboco, tecido, couro e papel. As texturas são desenhadas por scripts/matter.mjs e vão junto do aplicativo;
// nenhuma imagem vem de fora. Cada material nasce já com a cor certa e uma textura lisa; a figura entra quando termina de ser lida.
import * as THREE from 'three';
import larga from './matter/madeira-larga.webp';
import fina from './matter/madeira-fina.webp';
import pedra from './matter/pedra.webp';
import reboco from './matter/reboco.webp';
import trama from './matter/trama.webp';
import couro from './matter/couro.webp';
import folhas from './matter/folhas.webp';

const kept = new Map(), once = (key, make) => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key); };
const flat = (v) => { const c = document.createElement('canvas'); c.width = c.height = 2; const x = c.getContext('2d'); x.fillStyle = `rgb(${v} ${v} ${v})`; x.fillRect(0, 0, 2, 2); return c; };
let fresh = () => {}, waiting = 0;
/** `fn` é chamada a cada textura que chega. */
export const onMatter = (fn) => { fresh = fn; };
export const matterReady = () => !waiting;

function load(url, { srgb = false, repeat = [1, 1] } = {}) {
  return once(`${url} ${srgb}`, () => {
    const t = new THREE.Texture(flat(srgb ? 214 : 128));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8; t.needsUpdate = true;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    const img = new Image();
    img.src = url; waiting++;
    img.decode().then(() => createImageBitmap(img, { imageOrientation: 'flipY' })).then((b) => { if (kept.size) { t.dispose(); t.flipY = false; t.image = b; t.needsUpdate = true; } }).catch((e) => console.warn(e)).then(() => { waiting--; fresh(); });
    return t;
  });
}

/** Muda a conta da cor de um material padrão, logo depois de `after`. `key` separa os programas na placa de vídeo. */
export function tweak(m, key, after, code) {
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace(`#include <${after}>`, `#include <${after}>\n${code}`); };
  m.customProgramCacheKey = () => key;
  return m;
}
// O veio escuro da madeira é também mais quente que o claro: cada cor cai numa velocidade.
const RICH = '{ vec3 g = clamp(sampledDiffuseColor.rgb / .62, 0., 1.3); diffuseColor.rgb = diffuse * pow(g, vec3(2.3, 2.75, 3.1)); }';
// A pintura da parede não é igual em toda parte: manchas largas, quase invisíveis.
const AGED = '{ float g = texture2D(bumpMap, vBumpMapUv * .37).r - .5, f = texture2D(bumpMap, vBumpMapUv).r - .5; diffuseColor.rgb *= 1. + g * .2 + f * .1; }';

// Cor da parte clara de cada madeira, figura do veio e aspereza. O verniz acetinado pega a luz de raspão.
const WOODS = { walnut: ['#86654e', larga, 0.52], natural: ['#b99a78', larga, 0.6], oak: ['#dcbf96', fina, 0.7], ebony: ['#5d4d42', fina, 0.55] };
/** Tábua. `plain`: material simplificado, sem relevo. */
export function board(kind, plain) {
  return once(`tabua ${kind} ${plain}`, () => {
    if (kind === 'plain') return new THREE.MeshStandardMaterial({ color: '#efedea', roughness: 0.88 });
    if (kind === 'stone') return new THREE.MeshStandardMaterial({ map: load(pedra, { srgb: true }), color: '#f2f0ec', roughness: 0.62 });
    const [color, figure, roughness] = WOODS[kind];
    // Sem placa de vídeo, cada conta diferente custa a preparar: a tábua usa a mesma dos livros, com a cor clareada para dar no mesmo tom.
    if (plain) return new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(1.5), map: load(figure, { srgb: true }), roughness });
    return tweak(new THREE.MeshStandardMaterial({ color, map: load(figure, { srgb: true }), roughness, bumpMap: load(figure), bumpScale: 0.9 }), 'madeira', 'map_fragment', RICH);
  });
}
/** Parede de reboco. O mesmo material serve a todos os ambientes: só a cor e o relevo mudam. */
export function wallOf({ color, bump }, plain) {
  const m = once(`parede ${plain}`, () => (plain ? new THREE.MeshStandardMaterial({ roughness: 0.96 }) : tweak(new THREE.MeshStandardMaterial({ roughness: 0.94, bumpMap: load(reboco) }), 'parede', 'color_fragment', AGED)));
  m.color.set(color); m.bumpScale = bump * 2.6;
  return m;
}
export const weave = () => load(trama, { repeat: [1.5, 1.5] });
/** O pano da capa da frente, na medida da textura da capa. */
export const cover = () => once('pano da capa', () => { const t = load(trama).clone(); t.repeat.set(3, 4.4); return t; });
export const grain = () => load(couro, { repeat: [1.9, 1.9] });
/** Pedra polida, para o apoio de livros e o pé da luminária. Quem usa descarta. */
export const marble = (color = '#d8d0c4', roughness = 0.42) => new THREE.MeshStandardMaterial({ map: load(pedra, { srgb: true }), color, roughness });
/** Folhas vistas de lado. */
export const leaves = () => once('folhas', () => new THREE.MeshStandardMaterial({ map: load(folhas, { srgb: true }), color: '#fff1d6', roughness: 0.96 }));
/** A sombra dos caixilhos de uma janela, já desfocada pela distância. */
export const windowLight = () => once('janela', () => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256);
  x.filter = 'blur(4px)'; x.fillStyle = '#fff';
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) x.fillRect(33 + i * 65, 20 + j * 74, 58, 67);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
});
/** Sombra de contato, para quando a oclusão de verdade não é calculada. */
export const soot = () => once('contato', () => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.filter = 'blur(5px)'; x.fillStyle = '#000'; x.fillRect(14, 14, 36, 36);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: '#000', transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
});
export function forget() {
  for (const x of kept.values()) { x.image?.close?.(); x.dispose(); }
  kept.clear();
}
