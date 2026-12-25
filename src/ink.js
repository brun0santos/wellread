import { contrast, hex } from './light.js';
// Traços feitos à mão sobre a página. Pontos em fração da página (0 a 1),
// para que o desenho acompanhe qualquer tamanho de tela.
export const TOOLS = {
  pena: { name: 'Caneta', width: 0.0034 },
  lapis: { name: 'Lápis', width: 0.0034 },
  marca: { name: 'Marca-texto', width: 0.026, marker: true },
  borracha: { name: 'Borracha' },
};
// Tintas: [nome, sobre papel claro, sobre papel escuro].
export const INKS = {
  azul: ['Azul-tinta', '#2f3f68', '#b4c3ea'], grafite: ['Grafite', '#3b3733', '#e4ddd3'], vinho: ['Vinho', '#8a3a35', '#eab0a6'], verde: ['Verde', '#3d6147', '#aad0b3'],
};
// Traços salvos antes de haver cor e espessura.
const OLD = { y: { width: 0.026, marker: true, color: 'y' }, p: { width: 0.026, marker: true, color: 'p' }, pena: { color: 'azul' }, lapis: { color: 'grafite' } };
const toolOf = (stroke) => {
  const t = { ...TOOLS[stroke.tool], ...(stroke.color ? {} : OLD[stroke.tool]) };
  return { ...t, color: stroke.color || t.color, width: t.width * (stroke.size || 1) };
};
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** Marca-texto no papel escuro: clareia só o fundo, e a letra por cima continua inteira. */
export function nightMark(color, { paper, ink }, alpha = 1) {
  const p = rgb(paper), at = (k) => hex(rgb(color).map((v, i) => p[i] + (v - p[i]) * k));
  let k = 0.34 * alpha;
  while (k > 0.08 && contrast(at(k), ink) < 4.5) k -= 0.02; // com pouca luz a letra também baixa: o grifo cede antes dela
  return at(k);
}
export const MARKS = { y: '#f6e191', g: '#c3dfb3', p: '#f3c3d2', b: '#bcd4ea', fala: '#f0cf8c', busca: '#f0b884' };

/** `night` são as cores { paper, ink } quando o papel é escuro; senão, falso. */
export function drawStroke(ctx, stroke, box, night) {
  const alpha = stroke.alpha ?? 1;
  if (alpha === 1 || toolOf(stroke).marker) return paint(ctx, stroke, box, night, alpha);
  // Traço translúcido: desenha inteiro à parte, para as emendas não escurecerem.
  const edge = toolOf(stroke).width * box.w * 2 + 2, xs = stroke.points.map((p) => box.x + p[0] * box.w), ys = stroke.points.map((p) => box.y + p[1] * box.h);
  const x = Math.floor(Math.min(...xs) - edge), y = Math.floor(Math.min(...ys) - edge);
  const layer = document.createElement('canvas');
  layer.width = Math.ceil(Math.max(...xs) + edge - x); layer.height = Math.ceil(Math.max(...ys) + edge - y);
  paint(layer.getContext('2d'), stroke, { ...box, x: box.x - x, y: box.y - y }, night, 1);
  ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(layer, x, y); ctx.restore();
}
function paint(ctx, stroke, box, night, alpha) {
  const tool = toolOf(stroke);
  const pts = stroke.points.map(([x, y]) => [box.x + x * box.w, box.y + y * box.h]);
  if (!pts.length) return;
  const base = tool.width * box.w;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = tool.marker ? (night ? nightMark(MARKS[tool.color], night, alpha) : MARKS[tool.color]) : INKS[tool.color][night ? 2 : 1];
  ctx.lineJoin = 'round';
  ctx.lineCap = tool.marker ? 'butt' : 'round';
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(...pts[0]);
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    }
    ctx.lineTo(...pts.at(-1));
  };
  if (pts.length === 1 && !tool.marker) {
    ctx.beginPath();
    ctx.arc(...pts[0], base * 0.7, 0, 7);
    ctx.fill();
  } else if (tool.marker) {
    ctx.globalCompositeOperation = night ? 'lighten' : 'multiply';
    ctx.globalAlpha = night ? 1 : 0.85 * alpha;
    ctx.lineWidth = base;
    path();
    ctx.stroke();
  } else if (stroke.tool === 'lapis') {
    // Grafite: traços finos sobrepostos, com falhas.
    for (const [shift, alpha, dash] of [[0, 0.6, []], [0.35, 0.35, [base * 2, base * 0.7]], [-0.35, 0.35, [base, base * 0.5]]]) {
      ctx.save();
      ctx.translate(shift * base, shift * base);
      ctx.globalAlpha = alpha; ctx.setLineDash(dash); ctx.lineWidth = base * 0.7;
      path(); ctx.stroke();
      ctx.restore();
    }
  } else {
    // Pena: rápida afina, devagar engrossa.
    let w = base;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      w += (base * (1.45 - Math.min(0.95, (d / box.w) * 45)) - w) * 0.35;
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(...pts[i - 1]); ctx.lineTo(...pts[i]); ctx.stroke();
    }
  }
  ctx.restore();
}

/** O traço passa perto do ponto? `ratio` = altura/largura da página. */
export function touches(stroke, [x, y], ratio) {
  const reach = 0.014 + toolOf(stroke).width / 2;
  const at = ([a, b]) => [a, b * ratio];
  const [px, py] = at([x, y]);
  return stroke.points.some((p, i) => {
    const [ax, ay] = at(stroke.points[Math.max(0, i - 1)]), [bx, by] = at(p);
    const len = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = len ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / len)) : 0;
    return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)) < reach;
  });
}
