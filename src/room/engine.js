// O motor da sala: põe os livros no palco e os move. É a parte pesada (three.js), buscada só quando alguém escolhe a vista imersiva.
// Quem decide o que mostrar é view.js; aqui não há seleção, texto nem gesto.
import * as THREE from 'three';
import { h } from '../ui.js';
import * as covers from '../covers.js';
import { dyed, coloursOf } from '../spines.js';
import { settled, clothOf } from '../volume.js';
import { pose, bulk } from './plan.js';
import { onMatter, matterReady, cover, leaves, soot, forget } from './matter.js';
import { makeStage } from './stage.js';
import { shell, blockSize, castSize, bandSize, block, plainBook, plate, binding, blank, spineArt, letters } from './tome.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const LAY = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), UP = new THREE.Vector3(0, 1, 0), OUT = new THREE.Vector3(0, 0, 1);
const LOWER = { high: 'balanced', balanced: 'low' };

/**
 * `room()`: preferências do ambiente; `calm()`: sem animações; `found(d)`: há cores novas a guardar; `lost()`: a placa de vídeo falhou;
 * `shown()`: o primeiro quadro completo está na tela; `gauged(nível)`: a qualidade automática mudou de ideia; `settled()`: a luz terminou de se refinar.
 */
export function makeEngine(canvas, { room: set, calm, found, lost, shown, gauged, settled }) {
  let books = [], plan = null, index = -1, over = -1, goalX = 0, speed = 0, auto = null, gone = false, leaving = false, closing = false, unveiled = false, since = 0, dressed = 0, beat = 0, calmly = 0, awaited = 0;
  const scene = makeStage(canvas, { tick, lost, drawn, settled: () => { if (unveiled && !leaving) settled(); } });
  const built = new Map(); // vão → { group, tomes, crowd }
  onMatter(() => { if (!gone) scene.again(); });

  /* ---------- qualidade ---------- */
  function guess() {
    const gl = scene.gl.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), name = ext ? `${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)}` : '';
    return /swiftshader|llvmpipe|software|basic render/i.test(name) || navigator.hardwareConcurrency <= 2 ? 'low' : 'balanced';
  }
  const level = () => { const { quality, gauge } = set(); return quality === 'auto' ? (auto ??= gauge || guess()) : quality; };
  /** Automática: cede quando o movimento engasga; sobe, da próxima vez, se a placa trabalha com muita folga. */
  function pace() {
    if (set().quality !== 'auto' || !LOWER[auto] || scene.pace < 30) return;
    auto = LOWER[auto]; scene.resetPace(); gauged(auto); queueMicrotask(redress);
  }
  function measure() { if (set().quality === 'auto' && !set().gauge && scene.gpu) { const ms = scene.gpu; if (auto === 'balanced') gauged(ms < 2.5 ? 'high' : 'balanced'); else gauged(auto); } }

  /* ---------- livros ---------- */
  const plain = () => scene.level.plain;
  const guessed = (d) => coloursOf(d)?.main || clothOf(d)[1];
  function tomeOf(d, k) {
    const m = bulk(d), group = new THREE.Group(), body = new THREE.Mesh(shell(m), binding(d, m, guessed(d), plain()));
    body.receiveShadow = true; group.add(body);
    const front = new THREE.Mesh(plate(m), new THREE.MeshStandardMaterial({ map: blank(), roughness: 0.6, ...(plain() ? {} : { bumpMap: cover(), bumpScale: 0.6 }) })); front.receiveShadow = true; front.visible = false; group.add(front);
    const t = { d, m, k, group, body, front, now: null, goal: null, v: {}, cover: 0, inked: false, sizes: [blockSize(m), castSize(m), bandSize(m)] };
    group.userData.tome = t;
    dyed(d, () => alive(t), found).then(async (c) => { await lettered; if (alive(t)) { chores.push(() => alive(t) && ink(t, c)); scene.again(); } });
    return t;
  }
  const alive = (t) => !gone && built.get(t.bay)?.tomes.includes(t);
  const chores = []; // trabalho miúdo que espera a vez: cada quadro cuida de poucos milésimos
  function ink(t, c) {
    const px = t.m.h * scene.perRow(), mat = t.body.material;
    if (mat.map !== blank()) mat.map.dispose();
    mat.map = spineArt(t.d, t.m, c, px > 560 ? 1 : px > 300 ? 0.7 : 0.45); scene.gl.initTexture(mat.map);
    mat.color.set('#fff'); t.plain = c; t.inked = true; t.crowd.tint(t.k, c.second);
    if (t.bare) bare(t);
  }
  /** A capa entra em dois tempos: a miniatura e, para quem está perto dos olhos, a inteira. */
  function face(t, big) { awaited++; return dressFace(t, big).catch(console.warn).finally(() => { awaited--; }); }
  async function dressFace(t, big) {
    const want = big ? 2 : 1;
    if (t.cover >= want) return;
    t.cover = want;
    let img = null;
    const src = t.d.cover || await covers.load(t.d.id, big, () => alive(t));
    if (src) { img = h('img', { src }); await img.decode().catch(() => { img = null; }); }
    if (!alive(t)) return;
    if (!img) { if (t.front.material.map === blank()) { t.bare = true; bare(t); } return; }
    // Capas grandes demais não acrescentam nada na sala: cabem em 1024 pontos.
    const k = Math.min(1, (big ? 1024 : 420) / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), tall = Math.max(1, Math.round(img.naturalHeight * k));
    // Fora da linha principal quando o navegador sabe; senão, na tela de rascunho.
    let c = await createImageBitmap(img, { resizeWidth: w, resizeHeight: tall, resizeQuality: 'high' }).catch(() => null);
    if (!alive(t)) return void c?.close();
    { const flat = document.createElement('canvas'); flat.width = w; flat.height = tall; flat.getContext('2d').drawImage(c || img, 0, 0, w, tall); c?.close(); c = flat; }
    chores.push(() => alive(t) && wear(t, c)); scene.again(); // uma por vez: cada uma ainda sobe para a placa de vídeo
  }
  /** Sem imagem: capa de tecido com o título impresso. */
  function bare(t) {
    const c = document.createElement('canvas'), x = c.getContext('2d'), k = t.plain || { main: '#8d8272', ink: '#f7f1e4', second: '#d9cbb0' };
    c.height = 768; c.width = Math.round((768 * t.m.w) / t.m.h);
    x.fillStyle = k.main; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = k.second; x.lineWidth = 2; x.strokeRect(c.width * 0.09, c.width * 0.09, c.width * 0.82, c.height - c.width * 0.18);
    x.fillStyle = k.ink; x.textAlign = 'center';
    let s = 62, lines;
    do { x.font = `500 ${s}px "Newsreader Variable", Georgia, serif`; lines = ['']; for (const w of t.d.title.split(' ')) { const l = `${lines.at(-1)} ${w}`.trim(); if (x.measureText(l).width > c.width * 0.68 && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = l; } s -= 4; } while ((lines.length * s * 1.14 > c.height * 0.5 || lines.some((l) => x.measureText(l).width > c.width * 0.72)) && s > 20);
    lines.forEach((l, i) => x.fillText(l, c.width / 2, c.height * 0.27 + i * (s + 4) * 1.14));
    x.font = 'italic 400 28px "Newsreader Variable", Georgia, serif'; x.fillText((t.d.author || '').slice(0, 34), c.width / 2, c.height * 0.86, c.width * 0.72);
    wear(t, c);
  }
  function wear(t, canvas2d) {
    const mat = t.front.material;
    if (mat.map !== blank()) mat.map.dispose();
    mat.map = new THREE.CanvasTexture(canvas2d); mat.map.colorSpace = THREE.SRGBColorSpace; mat.map.anisotropy = 8;
    scene.gl.initTexture(mat.map); // sobe já, dentro do tempo que o quadro reserva; senão todas subiriam juntas
    t.front.visible = shows(t);
    scene.again();
  }
  const shows = (t) => t.front.material.map !== blank() && !!t.now && (Math.abs(t.now.a) > 0.02 || t.now.lie > 0.02 || t.goal.a !== 0);

  const mat = new THREE.Matrix4(), vec = new THREE.Vector3(), sca = new THREE.Vector3(), one = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  /** O que se repete em todos os livros de um vão, desenhado de uma vez: folhas, cabeceado e o volume que faz sombra. */
  function crowdOf(n) {
    const group = new THREE.Group(), make = (geometry, material, cast) => { const o = new THREE.InstancedMesh(geometry, material, n); o.castShadow = cast; o.receiveShadow = !cast; o.frustumCulled = false; group.add(o); return o; };
    const pages = make(block(), leaves(), false), shade = make(plainBook(), unseen, true), band = plain() ? null : make(cube, cotton, false), dark = plain() ? make(pane, soot(), false) : null, colour = new THREE.Color();
    if (band) for (let k = 0; k < n; k++) band.setColorAt(k, colour.set('#b9ada0'));
    return {
      group, count(k) { for (const o of group.children) o.count = k; },
      tint(k, c) { if (band) { band.setColorAt(k, colour.set(c)); band.instanceColor.needsUpdate = true; } },
      put(t) {
        [pages, shade, band].forEach((o, i) => {
          if (!o) return;
          const b = t.sizes[i];
          mat.compose(vec.set(0, b.y, b.z), one, sca.set(b.sx, b.sy, b.sz)).premultiply(t.group.matrix);
          o.setMatrixAt(t.k, mat); o.instanceMatrix.needsUpdate = true;
        });
        if (dark) { const lie = t.now.lie > 0.5; mat.compose(vec.set(0, 0.006, 0), one, sca.set(t.m.t * 1.7 + 0.12, 1, t.m.w * 1.65)).premultiply(t.group.matrix); if (lie) mat.makeScale(0, 0, 0); dark.setMatrixAt(t.k, mat); dark.instanceMatrix.needsUpdate = true; }
      },
      drop() { for (const o of group.children) o.dispose(); },
    };
  }
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), cotton = new THREE.MeshStandardMaterial({ roughness: 0.95 }), cube = new THREE.BoxGeometry(1, 1, 1), pane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  function put(t) {
    const p = t.now, g = t.group, flat = p.lie;
    q1.setFromAxisAngle(UP, p.a).premultiply(q2.setFromAxisAngle(OUT, p.tilt));
    if (flat > 0) q1.slerp(LAY, flat);
    g.quaternion.copy(q1);
    // Deitado, o centro da base vira o meio da pilha; no caminho os dois pontos se misturam.
    g.position.set(p.x + (t.m.h / 2) * flat, p.y + p.up + (t.m.t / 2) * flat, p.z);
    g.updateMatrix();
    t.crowd.put(t);
    t.front.visible = shows(t);
  }
  const target = (it) => ({ x: it.x, y: it.y, z: it.z, a: it.a, tilt: it.tilt || 0, up: it.up || 0, lie: it.lay ? 1 : 0 });

  function build(b) {
    const bay = plan.bays[b], group = new THREE.Group(), crowd = crowdOf(bay.items.length);
    group.position.x = b * plan.pitch; group.add(crowd.group);
    built.set(b, { group, crowd, tomes: [] });
    scene.world.add(group);
  }
  /** Põe até `most` livros no vão. Devolve true quando ele está completo. */
  function fill(b, most) {
    const here = built.get(b), bay = plan.bays[b], from = here.tomes.length;
    if (from === bay.items.length) return true;
    const posed = pose(plan, bay, books, index).items;
    bay.items.slice(from, from + most).forEach((it, q) => {
      const k = from + q, t = tomeOf(books[it.i], k);
      Object.assign(t, { i: it.i, bay: b, crowd: here.crowd }); here.tomes.push(t); here.group.add(t.group);
      t.goal = target(posed[k]); t.now = { ...t.goal }; put(t);
      if (it.lay || plan.facing || it.i === index) face(t, plan.facing || it.i === index);
    });
    here.crowd.count(here.tomes.length);
    return here.tomes.length === bay.items.length;
  }
  function unbuild(b) {
    const here = built.get(b);
    built.delete(b);
    if (!here) return;
    scene.world.remove(here.group);
    for (const t of here.tomes) for (const o of [t.body, t.front]) { o.geometry.dispose(); if (o.material.map !== blank()) o.material.map.dispose(); o.material.dispose(); }
    here.crowd.drop();
  }
  const clear = () => { for (const b of [...built.keys()]) unbuild(b); };
  /** Só existem o vão à vista e os vizinhos imediatos. */
  function near() {
    const last = plan.bays.length - 1, at = clamp(Math.round(goalX / plan.pitch), 0, last), eye = clamp(Math.round(scene.frame.x / plan.pitch), 0, last), need = new Set([at, eye]);
    if (unveiled && !scene.hushed && (scene.rested || Math.abs(scene.frame.x - goalX) < 0.01)) for (const b of [at - 1, at + 1]) if (plan.bays[b]) need.add(b);
    for (const b of [...built.keys()]) if (!need.has(b)) unbuild(b);
    for (const b of need) { // o vão pedido vem inteiro; os vizinhos, aos poucos
      if (!built.has(b)) build(b);
      if (!fill(b, b === at ? Infinity : 3)) return false;
    }
    return true;
  }
  const all = function* () { for (const x of built.values()) yield* x.tomes; };
  const tomeAt = (i) => { for (const t of all()) if (t.i === i) return t; return null; };

  /* ---------- movimento ---------- */
  /** Mola quase sem balanço: aceita um destino novo no meio do caminho sem tranco. */
  function spring(t, key, dt, stiff) {
    const now = t.now[key], goal = t.goal[key], v = t.v[key] || 0;
    if (now === goal && !v) return false;
    const n = Math.max(1, Math.ceil(dt / 0.009)), s = dt / n; let x = now, w = v;
    for (let i = 0; i < n; i++) { w += (stiff * (goal - x) - 2 * Math.sqrt(stiff) * 0.96 * w) * s; x += w * s; }
    if (Math.abs(x - goal) < 0.0006 && Math.abs(w) < 0.006) { t.now[key] = goal; t.v[key] = 0; return false; }
    t.now[key] = x; t.v[key] = w; return true;
  }
  const STIFF = { z: 130, a: 72, x: 92 }; // primeiro ele vem à frente, depois se vira
  let glowing = 1;
  function tick(dt) {
    if (!plan) return false;
    let busy = false;
    const jump = calm(), f = scene.frame, gap = goalX - f.x;
    if (jump) { f.x = goalX; speed = 0; } else if (Math.abs(gap) > 0.002 || Math.abs(speed) > 0.01) {
      const n = Math.ceil(dt / 0.009); for (let i = 0; i < n; i++) { speed += (52 * (goalX - f.x) - 14.2 * speed) * (dt / n); f.x += speed * (dt / n); } busy = true;
    } else { f.x = goalX; speed = 0; }
    if (!near()) busy = true;
    for (const t of all()) {
      let stirred = false;
      if (jump) { if (Object.keys(t.goal).some((k) => t.now[k] !== t.goal[k])) { Object.assign(t.now, t.goal); t.v = {}; stirred = true; } } else for (const k in t.goal) stirred = spring(t, k, dt, STIFF[k] || 100) || stirred;
      if (stirred || t.touch) { put(t); t.touch = stirred; busy ||= stirred; }
    }
    // Os objetos acompanham o fim da fileira.
    for (const node of scene.decor.children) { const u = node.userData, want = u.bay * plan.pitch + (u.goal ?? u.x), d = want - node.position.x; if (Math.abs(d) > 0.001 && !jump) { node.position.x += d * (1 - Math.exp(-dt * 9)); busy = true; } else node.position.x = want; }
    const on = set().lit ? 1 : 0;
    if (glowing !== on) { glowing = jump || Math.abs(on - glowing) < 0.01 ? on : glowing + (on - glowing) * (1 - Math.exp(-dt * 9)); scene.lit.now = glowing; busy = true; }
    if (leaving) busy = leaving(dt) || busy;
    for (const until = performance.now() + (unveiled ? 5 : 8); chores.length && performance.now() < until;) chores.shift()();
    if (chores.length) busy = true;
    pace();
    if (!busy && scene.gpu) measure();
    return busy;
  }
  /** Um quadro ficou pronto, ainda atrás do desenho simples. A cena só aparece completa (lombadas, capas e objetos) e quando os quadros já saem sem engasgo.
      Num aparelho lento não se espera para sempre. */
  function drawn() {
    if (unveiled || !plan) return;
    const now = performance.now(), late = now - since;
    calmly = now - beat < 24 ? calmly + 1 : 0; beat = now;
    if (!dressed && ((!chores.length && !awaited && matterReady() && [...all()].every((t) => t.inked)) || late > 700)) {
      dressed = 1;
      scene.furnish().finally(() => { if (gone || !plan) return; dressed = 2; calmly = 0; settle(); });
      settle();
    }
    if (dressed === 2 && !chores.length && (calmly > 2 || late > 1100)) { unveiled = true; scene.hush(520); shown(); } else scene.again();
  }

  function settle() {
    if (!plan) return;
    for (const [b, here] of built) {
      const p = pose(plan, plan.bays[b], books, index);
      here.tomes.forEach((t, k) => {
        const g = target(p.items[k]);
        if (t.i === over && t.i !== index) { if (plan.facing) { g.z += 0.1; g.a *= 0.9; } else { g.z += 0.16; if (!g.lie) g.a = -0.06; } }
        t.goal = g; t.touch = true;
        if (t.i === index || plan.facing) face(t, true);
      });
      for (const { userData: u } of scene.decor.children) if (u.bay === b) u.goal = (u.side > 0 ? p.ends[u.row].x : p.ends[u.row].from) + u.off;
    }
    const b = plan.bays.findIndex((bay) => bay.items.some((it) => it.i === index)), it = b >= 0 && pose(plan, plan.bays[b], books, index).items.find((x) => x.i === index);
    if (it) scene.spot(b * plan.pitch + it.x, it.y + 1.2, true);
    scene.again();
  }
  const decorate = () => { scene.furnish(); settle(); };
  let size = null;
  /** `again`: os próprios livros precisam ser refeitos. */
  function redress() { if (plan && !leaving && !gone) { clear(); raise({ books, plan, size, index }); } }
  function raise(next) {
    const was = scene.level, old = plan, same = next.books.length === books.length && next.books.every((d, i) => d === books[i]);
    ({ books, plan, size, index } = next); over = -1; since = performance.now(); if (!unveiled) dressed = 0;
    scene.dress({ ...set(), level: level() }, plan);
    // Mudou só o ambiente: os livros continuam os mesmos e deslizam para o lugar novo, em vez de serem refeitos.
    const stay = same && old?.bays.length === plan.bays.length && was === scene.level && [...built.keys()].every((b) => old.bays[b].items.length === plan.bays[b].items.length && old.bays[b].items.every((it, k) => it.i === plan.bays[b].items[k].i));
    if (!stay) { clear(); chores.length = 0; } else for (const [b, x] of built) x.group.position.x = b * plan.pitch;
    goalX = scene.frame.x = Math.max(0, plan.bays.findIndex((b) => b.items.some((it) => it.i === index))) * plan.pitch; speed = 0;
    scene.size(size.w, size.h, size.foot, size.head);
    near(); settle();
    if (scene.cold) scene.warm();
    if (unveiled) decorate();
  }
  const lettered = letters();

  /** Do livro na estante à página: ele vem até a frente, a capa se abre e o leitor aparece por baixo. Devolve false se não houver livro à mão. */
  function depart(d, home) {
    const t = tomeAt(index);
    if (!t || t.d !== d || !unveiled) return false;
    const from = canvas.getBoundingClientRect(), layer = h('div', { class: 'passage deep', 'aria-hidden': 'true' }), veil = h('i');
    Object.assign(canvas.style, { position: 'absolute', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    layer.append(canvas, veil); document.body.append(layer);
    // A capa vira uma peça à parte, presa pelo vinco.
    const { m } = t, hinge = new THREE.Group(), lid = new THREE.Mesh(shell(m, 'front'), t.body.material), rest = shell(m, 'body');
    const hz = m.w / 2 - 0.14 - Math.min(0.11, m.t * 0.3) + 0.05;
    t.body.geometry.dispose(); t.body.geometry = rest;
    lid.castShadow = lid.receiveShadow = true;
    hinge.position.set(m.t / 2 - 0.017, 0, hz); lid.position.set(-hinge.position.x, 0, -hz);
    t.group.remove(t.front); t.front.position.copy(lid.position); hinge.add(lid, t.front); t.group.add(hinge);
    const page = new THREE.Mesh(new THREE.PlaneGeometry(m.w - 0.24, m.h - 0.12), new THREE.MeshStandardMaterial({ color: '#f3efe4', roughness: 0.95 }));
    page.rotation.y = Math.PI / 2; page.position.set(m.t / 2 - 0.03, m.h / 2, -0.01); page.receiveShadow = true; t.group.add(page);
    const x = scene.frame.x, y = scene.frame.y - m.h / 2, z = scene.frame.far * 0.3;
    t.goal = { ...t.goal, x: x - t.bay * plan.pitch, y, z, a: -Math.PI / 2 + 0.06, tilt: 0, up: 0, lie: 0 };
    let clock = 0;
    leaving = (dt) => { clock += dt; const k = clamp((clock - 0.2) / 0.62, 0, 1); hinge.rotation.y = -2.5 * k * k * (3 - 2 * k); t.touch = true; return clock < 1.4; };
    scene.again();
    setTimeout(() => { location.hash = `#/ler/${d.id}`; }, 430);
    veil.animate([{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: 900, fill: 'forwards' });
    const late = performance.now() + 2600, soonest = performance.now() + 900;
    (function wait() {
      if (performance.now() < soonest || (!settled() && performance.now() < late)) return requestAnimationFrame(wait);
      layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease', fill: 'forwards' }).finished.catch(() => {}).then(() => { layer.remove(); leaving = false; finish(); if (!gone) { home(canvas); redress(); } });
    })();
    return true;
  }
  function finish() { if (!closing || leaving || gone) return; gone = true; clear(); onMatter(() => {}); forget(); scene.end(); }
  const boxOf = (o) => new THREE.Box3().setFromObject(o);

  return {
    raise, depart, redress,
    relight() { if (plan) scene.relight({ ...set(), level: level() }); },
    /** O escolhido e o que está sob o ponteiro mudaram. */
    choose(i) { index = i; if (!plan) return; /* a sala ainda vai ser montada, já com este livro */ const b = plan.bays.findIndex((bay) => bay.items.some((it) => it.i === i)); goalX = b * plan.pitch; near(); settle(); },
    hover(i) { if (over !== i) { over = i; settle(); } },
    walk(x) { goalX = x; scene.again(); }, get goal() { return goalX; },
    forgetGauge() { auto = null; scene.retime(); },
    at(x, y) { const hit = scene.at(x, y, [...all()].map((t) => t.group)); return hit?.tome ? { i: hit.tome.i } : hit?.thing?.userData.lamp ? { lamp: hit.thing } : null; },
    rect(what) { return scene.screen(boxOf(typeof what === 'number' ? tomeAt(what)?.body || canvas : what)); },
    has: (i) => !!tomeAt(i), photo: () => scene.photo(),
    rest() { clear(); chores.length = 0; books = []; index = -1; plan = null; scene.rest(); },
    close() { closing = true; finish(); },
    get rested() { return scene.rested; }, get unveiled() { return unveiled; },
    get info() { return { ...scene.info, level: level(), built: built.size, pace: scene.pace, gpu: scene.gpu }; },
  };
}
