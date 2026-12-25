// A luz da luminária, em números. Papel, tema, intensidade e calor são coisas separadas:
// aqui entra uma cor de papel ou de tema e sai a mesma cor sob a luz escolhida.
export const SCENES = {
  natural: ['Natural', { light: 100, warmth: 0 }, 'Luz neutra, para ambientes bem iluminados.'],
  conforto: ['Conforto', { light: 85, warmth: 30 }, 'Luz suave e um pouco quente, para ler por bastante tempo.'],
  noturno: ['Noturno', { light: 50, warmth: 70 }, 'Luz mais quente e mais baixa, para a noite.'],
  penumbra: ['Penumbra', { light: 20, warmth: 50 }, 'Pouca luz, com o texto ainda bem legível.'],
};
export const LIGHT = { min: 20, max: 100, step: 5 };

const WARM = [1, 0.93, 0.8]; // o ponto mais quente: creme, nunca laranja
export const TEXT = 7; // contraste mínimo do texto sobre o papel
const FLOOR = 0.34; // luminância mínima de um papel claro: com menos, nem o preto se lê bem

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const hex = (v) => `#${v.map((n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0')).join('')}`;
const luminance = (c) => { const [r, g, b] = rgb(c).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

export const shade = (color, tone) => hex(rgb(color).map((v, i) => v * tone[i]));

/** Leva a letra para o preto ou o branco só o necessário para ser lida sobre todos os fundos. */
export function legible(color, grounds, min) {
  const worst = (c) => Math.min(...grounds.map((g) => contrast(c, g)));
  if (worst(color) >= min) return color;
  const from = rgb(color), to = worst('#000000') > worst('#ffffff') ? 0 : 255;
  for (let k = 0.05; k < 1; k += 0.05) { const c = hex(from.map((v) => v + (to - v) * k)); if (worst(c) >= min) return c; }
  return to ? '#ffffff' : '#000000';
}

/** Quanto de cada cor primária a luz deixa passar. O mínimo depende do papel: a escala
    inteira do controle faz efeito, e o fim dela é onde o texto ainda se lê bem. */
export function toneOf({ light, warmth }, paper, ink) {
  const warm = WARM.map((v) => 1 - (1 - v) * (warmth / 100)), at = (f) => warm.map((v) => v * f);
  const dark = luminance(paper) < luminance(ink);
  const ok = (f) => (dark ? contrast(shade(ink, at(f)), shade(paper, at(f))) >= TEXT : luminance(shade(paper, at(f))) >= FLOOR);
  let low = 1;
  while (low > 0.3 && ok(low - 0.01)) low -= 0.01;
  return at(low + (1 - low) * ((light - LIGHT.min) / (LIGHT.max - LIGHT.min)));
}

/** O ambiente do leitor sob a luz: cada fundo escurece junto, cada letra continua legível. */
export function illuminate(base, tone) {
  const out = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, shade(v, tone)]));
  const keep = (name, grounds, min) => { if (out[name]) out[name] = legible(out[name], grounds.map((g) => out[g]).filter(Boolean), min); };
  keep('ink', ['paper'], TEXT); keep('soft', ['paper'], 4.5);
  keep('text', ['bg', 'surface', 'elevated', 'tone'], 4.5); keep('muted', ['bg', 'surface', 'elevated'], 4.5); keep('danger', ['surface', 'elevated'], 4.5); keep('ribbon', ['paper'], 3);
  keep('rule', ['surface'], 3); keep('accent', ['surface'], 3.2); keep('on-accent', ['accent', 'accent-hover'], 4.5); keep('on-inverse', ['inverse'], 4.5);
  return out;
}

/* ---------- lembrete de pausa ---------- */

export const REST = [20, 30, 45, 60], SNOOZE = 5;
const AWAY = 5 * 60000; // tanto tempo longe já é uma pausa

/** Conta só o tempo lendo. `tick` recebe a hora e se há alguém lendo; devolve true na hora da pausa. */
export class ReadingClock {
  constructor(minutes) { this.every = minutes * 60000; this.reset(); }
  reset() { this.read = 0; this.gone = 0; this.last = null; this.due = false; }
  snooze() { this.read = this.every - SNOOZE * 60000; this.due = false; }
  get left() { return Math.max(0, Math.ceil((this.every - this.read) / 60000)); }
  tick(now, active) {
    const step = this.last === null ? 0 : now - this.last;
    this.last = now;
    // Um salto no relógio é o computador que dormiu, não leitura.
    if (!active || step > 10000) { this.gone += step; if (this.gone >= AWAY && !this.due) this.read = 0; return false; }
    this.gone = 0;
    if (this.due) return false;
    this.read += step;
    return (this.due = this.read >= this.every);
  }
}
