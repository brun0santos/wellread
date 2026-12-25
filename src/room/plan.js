// Onde cada livro fica na sala, sem tela. Uma unidade vale 10 cm.
// A sala é uma parede com prateleiras. Cada “vão” é um conjunto delas e ocupa a tela; a câmera anda de um a outro.
import { hash, ratio } from '../rows.js';

export const FEW = 6; // até aqui os livros ficam de pé mostrando a capa
export const STEP = 2.92, BOARD = 0.11; // altura de uma prateleira e da tábua
export const BACK = -0.98, FRONT = 0.98; // da parede à borda da tábua
export const NOOK = 1.5; // lugar de um objeto ao lado dos livros
export const FOV = 17, Z = 0.55; // campo de visão e plano que a câmera enquadra
const EDGE = 0.26; // sobra da tábua depois do último livro
const FOOT = 0.5, HIGH = [0, 3.35, 6.5, 9.4]; // folga sob a prateleira de baixo; altura do quadro com uma, duas e três
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Curva da lombada mais o vinco da capa. */
export const hinge = (t) => Math.min(0.11, t * 0.3) + 0.12;
/** Medidas do livro: espessura pelas páginas, altura variada mas sempre a mesma para o mesmo livro. */
export function bulk(d) {
  const r = ratio(d), seed = hash(`${d.id}m`);
  let h = 2.08 + (seed % 9) * 0.055, w = h / r;
  if (w > 1.85) { w = 1.85; h = w * r; }
  const t = clamp(0.12 + (d.pages || 100) * 0.00058, 0.17, 0.8);
  return { t, h, w: w + hinge(t) }; // a faixa do vinco se soma à capa: a arte fica inteira
}

const angleFor = (n) => -[0, 52, 46, 40, 35, 31, 28][n] * Math.PI / 180;
const TURN = -0.78; // giro do livro escolhido na fileira: a capa à mostra, a lombada ainda à vista
const SHOWN = (n) => (n === 1 ? -0.98 : -1.1); // quanto o escolhido, entre poucos, vira a capa para a pessoa
const wide = (m, a) => Math.abs(m.w * Math.sin(a)) + Math.abs(m.t * Math.cos(a));
const roomy = (m) => wide(m, TURN) + 0.12;

/**
 * `aspect`: largura sobre altura da área livre com a legenda ao lado; `low`: com a legenda embaixo.
 * `narrow`: tela estreita, a legenda fica sempre embaixo. `column`: parte da largura que a legenda ao lado ocupa.
 * `things`: os objetos que a pessoa quer; cada fileira leva no máximo um (dois, quando há uma fileira só).
 * Devolve { rows, facing, below, style, high, wide, pitch, left, right, text, bays: [{ items, shelves, ends }] }.
 * item: { i, x, y, z, a, tilt, lay, row }; ends[fileira]: { y, x, from, nook }, onde terminam e começam os livros.
 */
export function furnish(books, { aspect, low = aspect, narrow = false, column = 0.26, style = 'floating', things = [] }) {
  const n = books.length, size = books.map(bulk), pad = narrow ? 0.18 : 0.4;
  const at = (rows, high = HIGH[rows] + (style === 'classic' ? 0.22 : 0), most = 2) => {
    const below = narrow || rows === 1, w = high * (below ? low : aspect), text = below ? 0 : w * column;
    return { rows, below, high, most, wide: w, text, free: w - text - pad * 2 - (style === 'classic' ? 0.24 : 0) };
  };
  /** Centraliza o conjunto, legenda e prateleiras, na largura da tela. */
  const centred = (r, plank) => { const start = -(r.text + plank) / 2; return { style, below: r.below, high: r.high, wide: r.wide, foot: FOOT, text: start, left: start + r.text, right: start + r.text + plank, pitch: r.wide * 1.12 }; };

  if (n <= FEW) {
    const a = angleFor(n), widths = size.map((m) => wide(m, a)), gap = n > 1 ? 0.2 : 0, own = widths.reduce((s, x) => s + x, 0) + gap * (n - 1), grow = Math.max(...size.map((m, i) => wide(m, SHOWN(n)) - widths[i]));
    const need = own + grow + 2 * EDGE;
    let r = at(1);
    while (need > r.free && r.high < 14) r = at(1, r.high + 0.15);
    const sides = Math.min(things.filter((t) => t !== 'bookend').length, 2, Math.max(0, Math.floor((r.free - need) / NOOK))), plank = Math.min(r.free, need + sides * NOOK + 0.5), c = centred(r, plank), mid = (c.left + c.right) / 2 - (sides === 1 ? NOOK / 2 : 0);
    let x = mid - own / 2;
    const items = widths.map((w, i) => { const it = { i, x: x + w / 2, y: 0, z: 0.1, a, tilt: 0, row: 0 }; x += w + gap; return it; });
    return { rows: 1, facing: true, ...c, open: grow, bays: [{ items, shelves: [0], ends: [{ y: 0, x: mid + own / 2, from: mid - own / 2, nook: sides > 0, other: sides > 1 }] }] };
  }

  // Folga de cada fileira para o livro escolhido se virar: a do mais largo da coleção.
  const OPEN = Math.max(...size.map((m) => roomy(m) - m.t)), total = size.reduce((s, m) => s + m.t + 0.012, 0);
  const objects = (r) => Math.min(things.length, r.rows === 1 ? r.most : r.rows), full = (r) => r.free - OPEN - 2 * EDGE;
  /** Um objeto só entra onde sobra bastante lugar para os livros. */
  const nooks = (r) => (full(r) - NOOK > 3.2 ? objects(r) : 0);
  const holds = (r) => full(r) * r.rows - nooks(r) * NOOK;
  const picks = [at(1), at(1, undefined, 1), ...(style === 'surface' ? [] : [at(2), at(3)])];
  // Uma linha só e muitos livros: ela se afasta um pouco, para mostrar mais de cada vez.
  const r = picks.find((q) => total * 1.04 <= holds(q)) || (style === 'surface' ? at(1, narrow ? HIGH[1] : 4.3, 1) : picks[n < 160 ? 2 : 3]), rows = r.rows;

  /** Enche `count` vãos por igual: nenhuma fileira fica quase vazia. */
  function fill(count) {
    const bays = [], kept = nooks(r);
    let k = 0, rest = total;
    for (let b = 0; b < count && k < n; b++) {
      const bay = { items: [], shelves: [], ends: [] };
      for (let q = 0; q < rows && k < n; q++) {
        const lines = (count - b) * rows - q, spare = [], line = [], from = k, y = (rows - 1 - q) * STEP;
        // As fileiras com objeto levam menos livros. A primeira é a de baixo.
        for (let u = 0; u < lines; u++) { const row = (q + u) % rows; spare.push(rows === 1 ? kept * NOOK : row >= rows - kept ? NOOK : 0); }
        const share = (rest + spare.reduce((s, v) => s + v, 0)) / lines, most = full(r) - spare[0], target = Math.min(most, share - spare[0]);
        let x = 0, laid = false;
        const pileAt = 5 + hash(`${books[k].id}p`) % 5;
        while (k < n) {
          const m = size[k];
          // Uma pilha deitada por fileira quebra a repetição, como numa estante de verdade.
          if (!laid && rows > 1 && k - from === pileAt && n - k > 6 && target - x > 4.2) {
            const pile = [0, 1, 2].map((v) => k + v), base = Math.max(...pile.map((v) => size[v].h));
            if (pile.every((v) => size[v].h > 1.6 && roomy(size[v]) <= OPEN + 0.12) && pile.reduce((s, v) => s + size[v].t, 0) < 1.7) {
              let up = 0;
              // A primeira da ordem fica em cima.
              for (const v of [...pile].reverse()) { line.push({ i: v, x: x + base / 2 + 0.06 + ((hash(books[v].id) % 5) - 2) * 0.018, y: y + up, z: 0, a: 0, tilt: 0, lay: true, pile: from }); up += size[v].t + 0.004; }
              x += base + 0.14; k += 3; laid = true;
              continue;
            }
          }
          if (line.length && (x + m.t > most || x + m.t / 2 > target)) break;
          line.push({ i: k, x: x + m.t / 2, y, z: ((hash(books[k].id) % 7) - 3) * 0.012, a: 0, tilt: 0 });
          x += m.t + 0.012;
          k++;
        }
        // O último livro da fileira descansa sobre o vizinho, quando há espaço.
        const last = line.at(-1), before = line.at(-2);
        if (last && before && !last.lay && !before.lay && most - x > 0.4) {
          const m = size[last.i], p = size[before.i], tilt = 0.12, touch = Math.min(m.h, p.h / Math.cos(tilt)), corner = before.x + p.t / 2 + touch * Math.sin(tilt) + 0.01;
          Object.assign(last, { tilt, x: corner + (m.t / 2) * Math.cos(tilt), up: (m.t / 2) * Math.sin(tilt) });
          x = corner + m.t;
        }
        for (const it of line) { it.row = q; rest -= size[it.i].t + 0.012; }
        bay.items.push(...line); bay.shelves.push(y);
        const nook = rows === 1 ? kept > 0 : q >= rows - kept;
        bay.ends.push({ y, x, from: 0, nook, other: rows === 1 && kept > 1 });
      }
      bays.push(bay);
    }
    return k < n ? null : bays;
  }
  let count = Math.max(1, Math.ceil((total * 1.02) / holds(r))), bays;
  while (!(bays = fill(count))) count++;

  // As tábuas têm o tamanho do que levam; os livros ficam no meio delas.
  const long = (e) => e.x + (e.nook ? NOOK : 0) + (e.other ? NOOK : 0), plank = Math.min(r.free, Math.max(...bays.flatMap((b) => b.ends.map(long))) + OPEN + 2 * EDGE), c = centred(r, plank);
  for (const bay of bays) {
    bay.ends.forEach((e, row) => {
      const shift = (c.left + c.right) / 2 - long(e) / 2 + (e.other ? NOOK : 0);
      for (const it of bay.items) if (it.row === row) it.x += shift;
      e.from = shift; e.x += shift;
    });
  }
  return { rows, facing: false, open: OPEN, ...c, bays };
}

/** O vão com um livro escolhido (`sel`, índice na lista): a fileira cede um pouco para cada lado e ele se vira, um passo à frente. Devolve { items, ends }. */
export function pose(plan, bay, books, sel) {
  const at = bay.items.findIndex((it) => it.i === sel), ends = bay.ends.map((e) => ({ ...e }));
  if (at < 0) return { items: bay.items, ends };
  const me = bay.items[at], m = bulk(books[sel]);
  if (plan.facing) {
    const n = bay.items.length, a = SHOWN(n), grow = n > 1 ? Math.max(0, wide(m, a) - wide(m, me.a)) / 2 : 0;
    return { items: bay.items.map((it, q) => (it === me ? { ...it, a, z: it.z + (n > 1 ? 0.26 : 0) } : { ...it, x: it.x + Math.sign(q - at) * grow })), ends: ends.map((e) => ({ ...e, x: e.x + grow, from: e.from - grow })) };
  }
  const room = roomy(m);
  let from, base, shift;
  if (me.lay) { // sai da pilha e fica de pé ao lado dela
    const pile = bay.items.filter((it) => it.lay && it.pile === me.pile), edge = Math.max(...pile.map((it) => it.x + bulk(books[it.i]).h / 2));
    from = edge; base = edge + 0.06; shift = room;
  } else { from = me.x + 0.001; base = me.x - m.t / 2 + (me.tilt ? 0.12 : 0.02); shift = room - m.t; }
  const half = shift / 2;
  const items = bay.items.map((it) => {
    if (it === me) return { ...it, x: base + room / 2 - 0.02 - half, y: bay.ends[me.row].y, up: 0, z: 0.36, a: TURN, tilt: 0, lay: false };
    if (it.row !== me.row) return it;
    if (it.lay && me.lay && it.pile === me.pile) return { ...it, x: it.x - half, y: it.y > me.y ? it.y - m.t - 0.004 : it.y };
    if (it.x < from) return { ...it, x: it.x - half };
    // Quem descansava no escolhido fica em pé.
    return { ...it, x: it.x + half, ...(it.tilt && bay.items[at + 1] === it ? { tilt: 0, up: 0 } : {}) };
  });
  ends[me.row].x += half; ends[me.row].from -= half;
  return { items, ends };
}

/** A câmera para uma área de `w` por `h` pontos com `head` e `foot` ocupados por textos. O desenho simples e a cena em 3D usam a mesma conta. */
export function viewOf(plan, { w, h, head, foot }) {
  const unit = plan.high / Math.max(120, h - foot - head), tall = h * unit, far = tall / 2 / Math.tan((FOV * Math.PI) / 360);
  return { unit, tall, far, y: -plan.foot - foot * unit + tall / 2, lift: plan.high * 0.13 };
}
/** De um ponto da sala à tela. `x` é a posição da câmera. */
export function toScreen(v, size, x, p) {
  const len = Math.hypot(v.far, v.lift), c = v.far / len, s = v.lift / len, dy = p.y - v.y, dz = p.z - Z, depth = len - (dz * c + dy * s), k = (len / depth) * (v.far / len) / v.unit;
  return [size.w / 2 + (p.x - x) * k, size.h / 2 - (dy * c - dz * s) * k];
}
