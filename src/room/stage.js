// O palco: câmera, luzes, sombras e o quadro final. Só desenha quando algo muda.
// Parada, a cena é refinada: cada quadro sorteia um ponto da fonte de luz e uma direção do ambiente, e a média deles
// dá penumbra de área, oclusão e bordas lisas de verdade. É a luz pré-calculada desta sala: feita uma vez por mudança, no
// aparelho, e guardada numa imagem. Chegando ao fim, o desenho para e a placa de vídeo descansa.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { board, wallOf, windowLight } from './matter.js';
import { ROOMS, thingsOf } from './rooms.js';
import { make } from './things.js';
import { BOARD, STEP, BACK, FRONT, NOOK, FOV, Z, viewOf } from './plan.js';

// `dome`: luzes de ambiente com sombra; `takes`: quadros somados com a cena parada; `plain`: materiais sem relevo.
const LEVELS = {
  low: { dpr: 1, dome: 1, map: 1024, takes: 10, msaa: 2, plain: true, soot: true },
  balanced: { dpr: 1.5, dome: 2, map: 2048, takes: 40, msaa: 4 },
  high: { dpr: 2, dome: 4, map: 4096, takes: 96, msaa: 4 },
};
const LENS = 0.006; // abertura, em relação à distância até os livros
const PATIENCE = 2200; // ms: numa placa lenta, o refino para antes de juntar todos os quadros
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export function makeStage(canvas, { tick, lost, drawn, settled }) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl.extensions.has('EXT_color_buffer_float') && !gl.extensions.has('EXT_color_buffer_half_float')) { gl.dispose(); throw new Error('Sem quadros de luz'); }
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false;
  gl.toneMapping = THREE.NoToneMapping; // a curva fica no quadro final (`print`)
  gl.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 1, 120), world = new THREE.Group();
  scene.add(world);

  /* ---------- luzes ---------- */
  const sun = new THREE.DirectionalLight(), beam = new THREE.SpotLight(), lampDown = new THREE.SpotLight('#fff', 0, 9, 1.05, 0.9, 2), lampUp = new THREE.SpotLight('#fff', 0, 7, 0.6, 0.85, 2), lampGlow = new THREE.PointLight('#fff', 0, 7, 2), accent = new THREE.SpotLight('#fffaf2', 0, 0, 0.13, 1, 0);
  const dome = Array.from({ length: 4 }, () => new THREE.DirectionalLight());
  const casters = [sun, beam, lampDown, lampUp, ...dome];
  for (const l of [...casters, accent]) scene.add(l, l.target);
  const air = new THREE.HemisphereLight(); // no modo Desempenho, faz as vezes da claridade refletida
  scene.add(lampGlow, air);
  let level = LEVELS.balanced, room = ROOMS.study, set = null, plan = null, view = { w: 1, h: 1, foot: 0, head: 0 };
  const frame = { x: 0 }, lit = { now: 1 };

  /* ---------- quadros ---------- */
  const rt = (samples) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: true });
  let base = rt(4); const take = rt(0), pool = [rt(0), rt(0)], haze = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), screen = new THREE.Scene(); screen.add(quad); quad.frustumCulled = false;
  const vertexShader = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const blend = new THREE.ShaderMaterial({ uniforms: { a: { value: null }, b: { value: null }, k: { value: 1 } }, vertexShader, toneMapped: false, depthTest: false, depthWrite: false,
    fragmentShader: 'uniform sampler2D a, b; uniform float k; varying vec2 u; void main(){ gl_FragColor = mix(texture2D(a, u), texture2D(b, u), k); }' });
  // O halo de uma luz forte na lente: só o que passa do branco se espalha, num quadro pequeno e borrado.
  const smear = new THREE.ShaderMaterial({ uniforms: { a: { value: null }, b: { value: null }, k: { value: 0 }, first: { value: 1 }, way: { value: new THREE.Vector2() } }, vertexShader, toneMapped: false, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D a, b; uniform float k, first; uniform vec2 way; varying vec2 u;
      vec3 at(vec2 p){ vec3 c = texture2D(a, p).rgb; if (first < .5) return c; c = mix(c, texture2D(b, p).rgb, k); float m = max(c.r, max(c.g, c.b)); return min(c * max(m - .95, 0.) / max(m, 1e-4), vec3(3.)); }
      void main(){ vec3 s = vec3(0.); float n = 0.; for (int i = -12; i <= 12; i++) { float w = exp(-float(i * i) / 50.); s += at(u + way * float(i)) * w; n += w; } gl_FragColor = vec4(s / n, 1.); }` });
  const print = new THREE.ShaderMaterial({ uniforms: { halo: { value: null }, spill: { value: 0 }, a: { value: null }, b: { value: null }, k: { value: 0 }, dark: { value: 0.3 }, exposure: { value: 1 } }, vertexShader, toneMapped: false, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D a, b, halo; uniform float k, dark, exposure, spill; varying vec2 u;
      float dust(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec3 c = mix(texture2D(a, u).rgb, texture2D(b, u).rgb, k);
        if (spill > 0.) c += texture2D(halo, u).rgb * spill;
        vec2 q = (u - vec2(.5, .52)) * vec2(1.05, 1.); float v = smoothstep(.25, .95, length(q) * 1.25);
        c *= 1. - dark * v;
        // Só os realces são comprimidos. Meios-tons e escuros saem como entraram: as capas conservam a cor que têm.
        c *= exposure;
        // O brilho difuso do papel soma um véu cinza às cores escuras: ele é descontado aqui.
        float low = min(c.r, min(c.g, c.b)), veil = .012;
        c -= low < 2. * veil ? max(low, 0.) - low * low / (4. * veil) : veil;
        float peak = max(c.r, max(c.g, c.b)), start = .76;
        if (peak > start) { float d = 1. - start, soft = 1. - d * d / (peak + d - start); c *= soft / peak; c = mix(vec3(soft), c, 1. / (.15 * (peak - soft) + 1.)); }
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (dust(gl_FragCoord.xy) - .5) * 2.4 / 255.; // grão de filme, que também desfaz as faixas nos degradês
      }` });
  const pass = (mat, to) => { quad.material = mat; gl.setRenderTarget(to); gl.render(screen, flat); };
  /** O quadro final na tela, com o halo. */
  function show() {
    const from = print.uniforms, to = smear.uniforms; from.halo.value = haze[1].texture; from.spill.value = level.plain ? 0 : 0.55;
    if (level.plain) return pass(print, null);
    for (const n of ['a', 'b', 'k']) to[n].value = from[n].value;
    to.first.value = 1; to.way.value.set(1 / haze[0].width, 0); pass(smear, haze[0]);
    to.a.value = haze[0].texture; to.first.value = 0; to.way.value.set(0, 1 / haze[0].height); pass(smear, haze[1]);
    return pass(print, null);
  }

  /* ---------- móveis ---------- */
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1)); wall.receiveShadow = true;
  const joinery = new THREE.Group(), decor = new THREE.Group();
  world.add(wall, joinery, decor);
  let wood = null, shades = [];
  const loose = (x) => { const v = Math.sin(x * 127.1) * 43758.5; return v - Math.floor(v); };
  /** Peça de madeira com as quinas quebradas. O veio corre no comprimento, no tamanho real, e cada peça usa um trecho diferente da figura. */
  function plank(x, y, z, sx, sy, sz, tall = false) {
    const g = new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(sx, sy) * 0.13), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, a = loose(x + y * 3.7), b = loose(y + x * 1.9 + 0.5);
    for (let i = 0; i < p.count; i++) {
      const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), long = tall ? p.getY(i) : p.getX(i), cross = tall ? (nx > 0.6 ? p.getZ(i) : p.getX(i)) : ny > 0.6 ? p.getZ(i) : nx > 0.6 ? p.getY(i) : p.getY(i) + 1.3;
      uv.setXY(i, (nx > 0.6 && !tall ? p.getZ(i) * 0.12 : long) / 9.5 + a, cross / 2.4 + b);
    }
    const m = new THREE.Mesh(g, wood); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    joinery.add(m);
  }

  const hasLamp = () => thingsOf(set).some((t) => t === 'lamp' || t === 'banker');
  let mirror = null; // o que o metal da luminária vê em volta
  let env = null, lived = '', mixture = '', due = false; // due: falta pintar o ambiente refletido
  /** Monta parede, prateleiras e luzes. Os objetos entram depois, em `furnish`. */
  function dress(next, nextPlan) {
    set = next; plan = nextPlan; room = ROOMS[set.place]; level = LEVELS[set.level];
    const glow = level.plain ? 'simples' : `${set.place} ${hasLamp()}`;
    if (lived !== glow) { lived = glow; if (level.plain) { env?.dispose(); mirror?.dispose(); env = mirror = null; scene.environment = null; due = false; } else due = true; }
    air.visible = !!level.plain;
    wood = board(set.surface === 'auto' ? room.wood : set.surface, level.plain);
    const long = plan.bays.length * plan.pitch + plan.wide * 3, mid = ((plan.bays.length - 1) * plan.pitch) / 2, high = plan.high * 3;
    wall.material = wallOf(room.wall, level.plain); wall.position.set(mid, plan.high / 2, BACK); wall.scale.set(long, high, 1);
    { const uv = wall.geometry.attributes.uv; [[0, 1], [1, 1], [0, 0], [1, 0]].forEach(([u, v], i) => uv.setXY(i, (u * long) / 5, (v * high) / 5)); uv.needsUpdate = true; }
    for (const m of [...joinery.children]) { m.geometry.dispose(); joinery.remove(m); }
    const deep = FRONT - BACK - 0.01, cz = (FRONT + BACK) / 2;
    if (plan.style === 'surface') plank(mid, -BOARD / 2, cz, long, BOARD, deep);
    else plan.bays.forEach((bay, b) => {
      const cx = b * plan.pitch + (plan.left + plan.right) / 2, w = plan.right - plan.left;
      for (const y of bay.shelves) plank(cx, y - BOARD / 2, cz, w, BOARD, deep);
      if (plan.style === 'classic') { // um móvel esguio: laterais e tampo da mesma espessura das prateleiras
        const h = plan.rows * STEP;
        plank(cx, h - BOARD / 2, cz, w + BOARD * 2, BOARD, deep);
        for (const s of [-1, 1]) plank(cx + s * (w / 2 + BOARD / 2), h / 2 - BOARD, cz, BOARD, h, deep, true);
      }
    });
    sun.visible = !room.key.window && !room.key.cone; beam.visible = !sun.visible;
    lampUp.visible = !level.plain && thingsOf(set).includes('lamp'); // uma luz a mais pesa: só onde há quem a use
    beam.map = room.key.window ? windowLight() : null;
    beam.penumbra = room.key.window ? 0 : 1; beam.decay = room.key.window ? 0 : 2;
    dome.forEach((l, i) => { l.visible = i < level.dome; });
    for (const l of casters) {
      l.castShadow = !(level.plain && (l === lampDown || l === lampUp));
      const s = l === sun || l === beam ? level.map : level.map / 2;
      if (l.shadow.mapSize.x !== s) { l.shadow.mapSize.set(s, s); l.shadow.map?.dispose(); l.shadow.map = null; }
      l.shadow.bias = -0.0005; l.shadow.normalBias = 0.014; l.shadow.radius = l === sun || l === beam ? 3 : 4.5;
    }
    // Outra combinação de luzes pede outros shaders: o último quadro fica na tela enquanto eles são preparados.
    const now = `${sun.visible} ${!!beam.map} ${lampUp.visible} ${set.level}`;
    if (mixture !== now) { mixture = now; cold = true; }
    if (due && !cold) paintDome(); // senão, fica para `warm`, num passo só dela
    for (const m of [...decor.children]) { m.traverse((o) => { o.geometry?.dispose(); if (o.material?.isMaterial) o.material.dispose(); }); decor.remove(m); }
    shades = [];
  }
  /** O ambiente que se reflete nas coisas: um cômodo simples, com a claridade do lugar. */
  function paintDome() {
    due = false; env?.dispose(); mirror?.dispose(); mirror = null;
    const pm = new THREE.PMREMGenerator(gl), s = new THREE.Scene(), made = [], panel = (c, k, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); made.push(m); };
    s.background = new THREE.Color(room.dome.ground).lerp(new THREE.Color(room.dome.sky), 0.45).multiplyScalar(0.8);
    panel(room.dome.sky, 1.4, 0, 9, 3, 12, 8); panel(room.key.color, room.key.window ? 4 : 2.6, -8, 4, 6, 4, 6); panel(room.dome.ground, 0.6, 0, -8, 0, 20, 20);
    env = pm.fromScene(s, 0.05, 0.1, 100, { size: 256 });
    // Metal é quase só reflexo. O da luminária mostra o que está à sua volta: a cúpula acesa em cima, a tábua embaixo, a parede clara atrás,
    // os livros de um lado e, na frente, a sala escura com uma fresta de janela. É o contraste entre eles que faz o brilho do latão.
    if (hasLamp()) {
      s.clear(); s.background = new THREE.Color('#1a130d').multiplyScalar(0.5);
      const slab = (c, k, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); made.push(m); };
      slab('#8a7050', 0.3, 0, 0.6, -1.5, 9, 5, 0.1); slab('#d9ac74', 0.5, 0, 0.3, -1.44, 1.8, 2, 0.02); // parede e o clarão nela
      slab('#a8683a', 0.32, 0, -0.62, -0.3, 8, 0.1, 2.3); slab('#d0905a', 0.5, 0, -0.565, -0.1, 1.5, 0.02, 1.4); // tábua e a luz que cai nela
      slab('#2a1a10', 0.5, 0, 1.75, -0.3, 8, 0.1, 2.3); // tábua de cima
      slab('#6b5a4a', 0.35, -1.1, 0.3, -0.1, 0.3, 1.8, 1.2); slab('#4a1f1a', 0.4, -1.6, 0.4, 0, 0.4, 2, 1.2); // livros
      slab('#e0b27a', 0.42, 0, 0.74, 0, 1.05, 0.02, 1.05); slab('#ffe2b8', 7, 0.02, 0.72, 0.02, 0.2, 0.02, 0.2); // a boca da cúpula e a lâmpada dentro dela
      panel(room.key.color, 5, -4.2, 2.2, 5, 1.1, 5); panel(room.dome.sky, 1.1, -2.7, 1.8, 6, 0.5, 4); panel('#ffc48a', 0.9, 5.5, 1.2, 3.5, 1.6, 3.4); // janela, seu reflexo e outra luz da casa
      mirror = pm.fromScene(s, 0, 0.05, 100, { size: 512 });
    }
    pm.dispose(); for (const m of made) { m.geometry.dispose(); m.material.dispose(); }
    scene.environment = env.texture; gild();
  }

  /* ---------- objetos ---------- */
  /** Um objeto por fileira, encostado nos livros: complementa, não disputa. */
  function furnish() {
    const list = thingsOf(set).filter((t) => !(plan.facing && t === 'bookend')); // sem fileira não há o que apoiar
    if (!list.length) return;
    let k = 0;
    plan.bays.forEach((bay, b) => {
      let lamp = false;
      const spots = bay.ends.flatMap((e, row) => [e.nook && { row, x: e.x, y: e.y, side: 1 }, e.other && { row, x: e.from, y: e.y, side: -1 }]).filter(Boolean).reverse(), used = new Set();
      if (plan.rows === 1) spots.reverse();
      for (const spot of spots) for (let tried = 0; tried < list.length; tried++) {
        const name = list[k++ % list.length], isLamp = name === 'lamp' || name === 'banker';
        if ((isLamp && lamp) || used.has(name)) continue;
        const thing = make(name, level.plain), size = thing.scale || 1, w = thing.wide * size;
        // O apoio encosta no último livro; os demais ficam no meio do lugar que lhes cabe.
        const x = spot.x + spot.side * (thing.end && !plan.facing ? 0.02 : Math.max(w + 0.14, NOOK / 2));
        thing.node.scale.setScalar(size); if (spot.side < 0 && thing.end) thing.node.rotation.y = Math.PI;
        thing.node.position.set(b * plan.pitch + x, spot.y, thing.z ?? 0);
        thing.node.userData = { thing: name, lamp: isLamp, bay: b, row: spot.row, side: spot.side, off: x - spot.x, x };
        decor.add(thing.node); used.add(name);
        if (isLamp) { lamp = true; shades.push({ bay: b, node: thing.node, size, ...thing }); }
        break;
      }
    });
    gild();
  }

  /** Metal só parece metal quando reflete o cômodo com força. */
  function gild() { for (const node of decor.children) node.traverse((o) => { if (o.material?.metalness > 0.5 || o.material?.userData?.gloss) { o.material.envMap = (mirror || env)?.texture || null; o.material.envMapIntensity = 1; o.material.needsUpdate = true; } }); }

  /* ---------- medidas ---------- */
  function resize() {
    if (!plan || !view.w) return;
    const dpr = Math.min(devicePixelRatio || 1, level.dpr), w = Math.max(2, Math.round(view.w * dpr)), h = Math.max(2, Math.round(view.h * dpr));
    if (canvas.width !== w || canvas.height !== h) { gl.setPixelRatio(1); gl.setSize(w, h, false); }
    if (base.samples !== level.msaa) { base.dispose(); base = rt(level.msaa); }
    for (const t of [base, take, ...pool]) if (t.width !== w || t.height !== h) t.setSize(w, h);
    for (const t of haze) { const hw = Math.max(2, Math.round((view.w / view.h) * 200)); if (t.width !== hw) t.setSize(hw, 200); }
    const v = viewOf(plan, view);
    camera.aspect = view.w / view.h; frame.y = v.y; frame.far = v.far; frame.lift = v.lift;
    camera.near = v.far * 0.2; camera.far = v.far * 2 + 20;
    aim();
    camera.updateProjectionMatrix();
    const r = Math.max(plan.wide, plan.high) * 0.6 + 1;
    for (const l of [sun, ...dome]) { const c = l.shadow.camera; c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 0.5; c.far = 60; c.updateProjectionMatrix(); }
    beam.shadow.camera.near = 1; beam.shadow.camera.far = 60; lampDown.shadow.camera.near = lampUp.shadow.camera.near = 0.3;
  }
  /** `lens`: ponto da lente por onde este quadro olha. Na média, só o plano das lombadas fica em foco, como numa foto. */
  function aim(lens = [0, 0]) {
    camera.position.set(frame.x + lens[0], frame.y + frame.lift + lens[1], Z + frame.far); // olhos um pouco acima: vê-se o topo dos livros de baixo
    camera.lookAt(frame.x, frame.y, Z);
  }

  /* ---------- luz de um quadro ---------- */
  const gel = new THREE.Color(), tint = (light, color, power) => {
    light.color.set(color);
    // Temperatura: um filtro sobre a luz, como uma gelatina no refletor.
    const t = set.warmth; gel.setRGB(1 + t * 0.1, 1 + t * 0.01, 1 - t * 0.24); light.color.multiply(gel); light.intensity = power;
  };
  const sky = new THREE.Color(), ground = new THREE.Color(), hue = new THREE.Color();
  function shine(n) {
    const { key } = room, s = Math.max(plan.high, plan.wide * 0.5) / 5, cx = frame.x, cy = plan.high * 0.42, j = n ? [halton(n, 2) - 0.5, halton(n, 3) - 0.5] : [0, 0];
    const soft = set.shadow, main = sun.visible ? sun : beam;
    const a = j[0] * Math.PI * 2, rad = Math.sqrt(j[1] + 0.5) * key.size * 1.1 * s;
    main.position.set(cx + key.from[0] * s + Math.cos(a) * rad, cy + key.from[1] * s + Math.sin(a) * rad, key.from[2] * s);
    main.target.position.set(cx + (key.window ? -0.4 * s : 0), key.cone ? plan.high * 0.36 : cy, 0);
    if (main === beam) { const d = beam.position.distanceTo(beam.target.position); beam.angle = key.window ? Math.atan((plan.wide * 0.4) / d) : key.cone * 1.25; beam.distance = 0; }
    // Sombras mais leves: parte da luz principal passa a vir do ambiente.
    tint(main, key.color, key.power * set.light * (key.cone ? s * s : 1) * mix(0.72, 1, soft));
    const ambient = room.dome.power * set.light * mix(1.25, 1, soft), count = level.dome;
    scene.environmentIntensity = ambient * mix(0.62, 0.32, soft);
    sky.set(room.dome.sky); ground.set(room.dome.ground);
    if (air.visible) { tint(air, room.dome.sky, scene.environmentIntensity * Math.PI * 0.9); air.groundColor.copy(ground); }
    for (let i = 0; i < count; i++) {
      const at = n ? n * count + i : 0, u = n ? halton(at, 2) : count === 1 ? 0.42 : [0.22, 0.78, 0.5, 0.5][i], v = n ? halton(at, 3) : [0.62, 0.55, 0.9, 0.2][i];
      // Meia esfera diante da parede, mais densa de frente e de cima.
      const az = (u - 0.5) * Math.PI * 0.94, el = mix(-0.12, 1.42, v), l = dome[i];
      l.position.set(cx + Math.sin(az) * Math.cos(el) * 26, cy + Math.sin(el) * 26, Math.cos(az) * Math.cos(el) * 26); l.target.position.set(cx, cy, 0);
      tint(l, '#fff', (ambient * 2.1) / count);
      l.color.multiply(hue.copy(ground).lerp(sky, clamp(v * 1.3, 0, 1)));
    }
    // Luminária do vão mais próximo: ilumina o que está perto e só isso.
    const near = shades.length && shades.reduce((x, y) => (Math.abs(y.bay * plan.pitch - frame.x) < Math.abs(x.bay * plan.pitch - frame.x) ? y : x));
    const on = near ? lit.now * clamp(1.35 - Math.abs(near.bay - frame.x / plan.pitch) * 1.7, 0, 1) * room.lamp : 0;
    if (near) {
      const p = near.node.position, [bx, by, bz] = near.bulb.map((v) => v * near.size);
      lampDown.position.set(p.x + bx + j[0] * 0.24, p.y + by, p.z + bz + j[1] * 0.24); lampDown.target.position.set(p.x + bx, p.y - 1, p.z + bz); lampDown.angle = near.open;
      // Pela boca de cima, a luz sobe rente à parede e bate embaixo da prateleira.
      lampUp.position.set(p.x + bx + j[0] * 0.2, p.y + by, p.z + bz + j[1] * 0.2); lampUp.target.position.set(p.x + bx, p.y + 5, p.z + bz); if (near.rise) lampUp.angle = near.rise * 1.5;
      lampGlow.position.set(p.x + bx, p.y + by + 0.1, p.z + bz + 0.2);
    }
    tint(lampDown, '#ffc98c', 32 * on * set.light); tint(lampUp, '#ffc98c', near?.rise ? 21 * on * set.light : 0); tint(lampGlow, '#ffbd7a', 8 * on * set.light);
    for (const x of shades) x.shade.emissiveIntensity = lit.now * mix(0.7, 1.75, room.lamp) * (x.dim || 1);
    for (const x of shades) x.node.traverse((o) => { if (mirror && (o.material?.metalness > 0.5 || o.material?.userData?.gloss)) o.material.envMapIntensity = mix(0.3, 1, Math.min(1, lit.now)); }); // apagada, há menos o que refletir
    accent.intensity = accent.userData.on ? 0.42 * set.light * (room.dome.power < 0.9 ? 1 : 0.5) : 0;
    print.uniforms.dark.value = room.vignette;
    print.uniforms.exposure.value = room.exposure;
  }
  /** A luz sutil do livro escolhido. */
  function spot(x, y, on) { accent.userData.on = on; accent.position.set(x + 1.2, y + 7, 14); accent.target.position.set(x, y, 0.4); accent.angle = Math.atan(1.8 / 15); }

  /* ---------- laço ---------- */
  // Quanto a placa de vídeo leva por quadro, quando o navegador conta.
  const clock = gl.extensions.has('EXT_disjoint_timer_query_webgl2') && gl.extensions.get('EXT_disjoint_timer_query_webgl2'), c2 = gl.getContext(), times = [];
  let asking = null;
  function timed(work) {
    if (!clock || times.length > 11) return work();
    if (asking) { if (c2.getQueryParameter(asking, c2.QUERY_RESULT_AVAILABLE)) { if (!c2.getParameter(clock.GPU_DISJOINT_EXT)) times.push(c2.getQueryParameter(asking, c2.QUERY_RESULT) / 1e6); c2.deleteQuery(asking); asking = null; } return work(); }
    asking = c2.createQuery(); c2.beginQuery(clock.TIME_ELAPSED_EXT, asking); work(); c2.endQuery(clock.TIME_ELAPSED_EXT);
    return undefined;
  }
  let raf = 0, last = 0, takes = 0, slow = 0, seen = 0, dead = false, held = false, since = 0, cold = true, calls = 0, quiet = 0, nap = 0;
  const shoot = (target) => { gl.shadowMap.needsUpdate = true; gl.setRenderTarget(target); gl.info.reset(); gl.render(scene, camera); calls = gl.info.render.calls; };
  function loop(now) {
    raf = 0;
    if (dead || cold || !plan || !view.w) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60, raw = last ? now - last : 16, busy = tick(dt);
    if (cold) return;
    last = now;
    if (busy || !takes) {
      aim(); shine(0); shoot(base);
      print.uniforms.a.value = base.texture; print.uniforms.b.value = base.texture; print.uniforms.k.value = 0; show();
      if (busy) { seen++; slow = slow * 0.9 + raw * 0.1; } // média dos quadros em movimento
      takes = busy ? 0 : 1; since = now;
      drawn(busy);
      // Durante a passagem do desenho para a cena, a placa de vídeo fica livre: o refino espera.
      const left = quiet - performance.now();
      if (busy || !takes || left <= 0) wake(); else { last = 0; clearTimeout(nap); nap = setTimeout(() => { since = performance.now(); wake(); }, left); }
      return;
    }
    // Refino: um quadro por vez, até a média se firmar.
    const n = takes++, last_ = n >= level.takes || (now - since > PATIENCE && n > 8);
    shine(n);
    if (!level.plain) { const r = Math.sqrt(halton(n, 11)) * frame.far * LENS, a = halton(n, 13) * Math.PI * 2; aim([Math.cos(a) * r, Math.sin(a) * r]); }
    camera.setViewOffset(canvas.width, canvas.height, halton(n, 5) - 0.5, halton(n, 7) - 0.5, canvas.width, canvas.height);
    timed(() => shoot(take));
    camera.clearViewOffset(); aim();
    blend.uniforms.a.value = pool[0].texture; blend.uniforms.b.value = take.texture; blend.uniforms.k.value = 1 / n; pass(blend, pool[1]); pool.reverse();
    const t = last_ ? 1 : Math.min(1, n / Math.min(24, level.takes));
    print.uniforms.a.value = base.texture; print.uniforms.b.value = pool[0].texture; print.uniforms.k.value = t * t * (3 - 2 * t); show();
    if (!last_) wake(); else { last = 0; held = true; settled(); }
  }
  const wake = () => { if (!raf && !dead && !cold) raf = requestAnimationFrame(loop); };
  const again = () => { takes = 0; held = false; wake(); };
  /** Compila os materiais sem travar a página; o desenho só começa quando estão prontos. */
  let warming = 0;
  const breath = () => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
  async function warm() {
    const mine = ++warming;
    const stale = () => dead || mine !== warming;
    if (cold) {
      // Em passos curtos, para a página responder entre um e outro.
      if (due) { await breath(); if (stale()) return; paintDome(); await breath(); if (stale()) return; }
      shine(0); gl.setRenderTarget(base); await gl.compileAsync(scene, camera).catch(() => {});
      for (let until = performance.now() + 8, k = 0; !stale() && k < gl.info.programs.length; k++) { gl.info.programs[k].getUniforms(); if (performance.now() > until) { await breath(); until = performance.now() + 8; } }
    }
    if (stale()) return;
    cold = false; last = 0; again();
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!dead) { dead = true; lost(); } });

  const ray = new THREE.Raycaster(), point = new THREE.Vector2();
  return {
    gl, scene, world, frame, lit, decor, dress, again, spot, warm,
    /** Os objetos chegam depois dos livros, e também sem travar. */
    async furnish() { furnish(); if (!decor.children.length || cold) return; decor.visible = false; again(); const at = decor.children.length; const hidden = decor.children[0]; gl.setRenderTarget(base); await gl.compileAsync(decor, camera, scene).catch(() => {}); if (dead || !at || decor.children[0] !== hidden) return; decor.visible = true; again(); },
    /** A imagem que está na tela, já refinada. Só vale em repouso. */
    photo() { show(); return new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92)); },
    /** Por `ms`, desenha só o que se mexer; nada de refino. */
    hush(ms) { quiet = performance.now() + ms; }, get hushed() { return performance.now() < quiet; },
    rest() { clearTimeout(nap); cancelAnimationFrame(raf); raf = 0; last = 0; plan = null; },
    /** Só a luz mudou: nada é refeito. */
    relight(next) { set = next; again(); },
    size(w, h, foot, head) { view = { w, h, foot, head }; resize(); again(); },
    /** O que está sob o ponteiro: devolve o livro ou o objeto. */
    at(x, y, tomes) {
      point.set((x / view.w) * 2 - 1, 1 - (y / view.h) * 2);
      camera.updateMatrixWorld(); ray.setFromCamera(point, camera);
      const [hit] = ray.intersectObjects([...tomes, ...decor.children, ...joinery.children], true);
      for (let o = hit?.object; o; o = o.parent) { if (o.userData.tome) return { tome: o.userData.tome }; if (o.userData.thing) return { thing: o }; }
      return null;
    },
    /** Retângulo na tela de uma caixa do mundo. */
    screen(box) { camera.updateMatrixWorld(); const p = new THREE.Vector3(), xs = [], ys = []; for (let i = 0; i < 8; i++) { p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera); xs.push((p.x + 1) / 2 * view.w); ys.push((1 - p.y) / 2 * view.h); } return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }; },
    get pace() { return seen > 24 ? slow : 0; }, resetPace() { seen = 0; slow = 0; }, get level() { return level; }, get cold() { return cold; },
    /** Milésimos de placa de vídeo por quadro, ou 0 se não se sabe. */
    get gpu() { return times.length > 5 ? [...times].sort((a, b) => a - b)[times.length >> 1] : 0; }, retime() { times.length = 0; },
    get rested() { return held; }, get info() { return { calls, textures: gl.info.memory.textures, geometries: gl.info.memory.geometries, programs: gl.info.programs.length, takes, dpr: canvas.width / view.w }; },
    perRow: () => (plan.high ? (view.h * Math.min(devicePixelRatio || 1, level.dpr)) / plan.high : 200),
    end() { dead = true; clearTimeout(nap); cancelAnimationFrame(raf); env?.dispose(); mirror?.dispose(); gl.dispose(); gl.forceContextLoss(); },
  };
}
