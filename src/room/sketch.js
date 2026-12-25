// A estante em traço simples, no 2D do navegador: aparece junto com a página, com cada livro já no lugar e na cor em que a cena em 3D
// vai mostrá-lo, e cede a vez a ela. Também é o que se vê enquanto o motor não chega.
import { bulk, toScreen, BOARD, STEP, BACK, FRONT } from './plan.js';
import { coloursOf } from '../spines.js';
import { clothOf } from '../volume.js';
import { ROOMS } from './rooms.js';

const TONES = { walnut: '#7d6655', natural: '#a08c76', oak: '#c4b296', ebony: '#4a4540', stone: '#cfcdc8', plain: '#dedcd8' };

/** `items`: o vão já com o livro escolhido na pose; `index`: qual é ele. */
export function sketch(canvas, { plan, view, items, bay, books, set, index }) {
  const room = ROOMS[set.place], k = Math.min(devicePixelRatio || 1, 1.5), x = canvas.getContext('2d');
  canvas.width = Math.round(view.w * k); canvas.height = Math.round(view.h * k);
  x.scale(k, k);
  const at = (px, py, pz) => toScreen(view, view, 0, { x: px, y: py, z: pz });
  const face = (pts, fill) => { x.fillStyle = fill; x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.closePath(); x.fill(); };
  x.fillStyle = room.paper; x.fillRect(0, 0, view.w, view.h);
  const glow = x.createRadialGradient(view.w * 0.42, view.h * 0.34, 0, view.w / 2, view.h / 2, Math.hypot(view.w, view.h) * 0.56);
  glow.addColorStop(0, 'rgb(255 255 255 / .1)'); glow.addColorStop(1, `rgb(0 0 0 / ${room.vignette * 0.7})`);
  x.fillStyle = glow; x.fillRect(0, 0, view.w, view.h);
  const wood = TONES[set.surface === 'auto' ? room.wood : set.surface], wide = plan.style === 'surface' ? plan.wide * 2 : 0, l = plan.left - wide, r = plan.right + wide;
  const board = (y) => {
    x.save(); x.shadowColor = 'rgb(0 0 0 / .4)'; x.shadowBlur = 22 * k; x.shadowOffsetY = 14 * k; face([at(l, y - BOARD, FRONT), at(r, y - BOARD, FRONT), at(r, y, BACK), at(l, y, BACK)], wood); x.restore();
    face([at(l, y, BACK), at(r, y, BACK), at(r, y, FRONT), at(l, y, FRONT)], wood);
    face([at(l, y, FRONT), at(r, y, FRONT), at(r, y - BOARD, FRONT), at(l, y - BOARD, FRONT)], wood); x.fillStyle = 'rgb(0 0 0 / .16)'; x.fill();
  };
  for (const y of bay.shelves) board(y);
  if (plan.style === 'classic') { const h = plan.rows * STEP; for (const s of [plan.left - BOARD, plan.right]) face([at(s, h, FRONT), at(s + BOARD, h, FRONT), at(s + BOARD, -BOARD, FRONT), at(s, -BOARD, FRONT)], wood); face([at(plan.left - BOARD, h, FRONT), at(plan.right + BOARD, h, FRONT), at(plan.right + BOARD, h - BOARD, FRONT), at(plan.left - BOARD, h - BOARD, FRONT)], wood); }
  for (const it of [...items].sort((a, b) => (a.i === index) - (b.i === index))) {
    const m = bulk(books[it.i]), c = coloursOf(books[it.i]), cloth = c?.main || clothOf(books[it.i])[1];
    if (it.lay) { face([at(it.x - m.h / 2, it.y + m.t, m.w / 2), at(it.x + m.h / 2, it.y + m.t, m.w / 2), at(it.x + m.h / 2, it.y, m.w / 2), at(it.x - m.h / 2, it.y, m.w / 2)], cloth); continue; }
    const sin = Math.sin(it.a), cos = Math.cos(it.a), spot = (u, v, y) => at(it.x + u * cos + v * sin - (it.tilt ? y * Math.sin(it.tilt) : 0), it.y + (it.up || 0) + y, it.z + v * cos - u * sin), side = (u0, v0, u1, v1) => [spot(u0, v0, 0), spot(u1, v1, 0), spot(u1, v1, m.h), spot(u0, v0, m.h)];
    if (it.a) { face(side(m.t / 2, m.w / 2, m.t / 2, -m.w / 2), cloth); x.fillStyle = 'rgb(255 255 255 / .06)'; x.fill(); }
    face(side(-m.t / 2, m.w / 2, m.t / 2, m.w / 2), cloth);
    if (it.a) { x.fillStyle = 'rgb(0 0 0 / .14)'; x.fill(); }
  }
}
