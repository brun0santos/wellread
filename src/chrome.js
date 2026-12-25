// A interface em volta da leitura: o que está à vista em cada nível de imersão, o que
// aparece por um instante quando alguém chega à borda, e quando tudo volta a sumir.
import { settings, set, LEVELS } from './settings.js';
import { toast } from './ui.js';

const SOFT = 'cubic-bezier(.22, 1, .36, 1)';
const still = matchMedia('(prefers-reduced-motion: reduce)');
const DWELL = 160; // tempo na borda até revelar: passar por ela não basta
const EDGE = { top: 14, low: 26, under: 12 }; // zonas invisíveis, em px; `under` é a faixa abaixo da barra pequena

export class Chrome {
  /** `busy`: a pessoa está usando algum controle. `move`: executa a troca de espaço, animando o livro. */
  constructor({ root, top, dock, rail, player, signal, busy, armed, move }) {
    Object.assign(this, { root, top, dock, rail, player, busy, armed, move });
    this.extras = [...dock.querySelectorAll('.group:not(.turn)')];
    this.shown = new Set(); // revelado agora: 'top', 'low' ou os dois com 'all'
    this.guest = null; // nível emprestado pela tela cheia; a escolha salva não muda
    this.gone = false; // no nível Completo, sumiu por inatividade
    this.level = null;
    const on = (target, type, fn, opts) => target.addEventListener(type, fn, { signal, ...opts });
    on(document, 'pointermove', (e) => this.#pointer(e));
    on(document.documentElement, 'pointerleave', () => this.#leave());
    on(document, 'focusin', () => this.stir());
    on(document, 'pointerdown', (e) => this.#press(e));
    on(document, 'pointerup', (e) => this.#tap(e));
    // Antes de o Tab agir: os controles precisam existir para receber o foco.
    on(document, 'keydown', (e) => { if (e.key === 'Tab') { if (this.quiet) this.reveal('all'); else this.stir(); } }, { capture: true });
    on(document, 'fullscreenchange', () => this.#screen());
    on(matchMedia('(display-mode: fullscreen)'), 'change', () => this.#screen());
    signal.addEventListener('abort', () => { clearTimeout(this.timer); clearTimeout(this.waiting); clearTimeout(this.idle); });
    this.apply();
  }

  get quiet() { return this.level !== 'completo'; }
  get hidden() { return this.quiet ? !this.shown.size : this.gone; }

  /** Escolha feita no painel ou por atalho. */
  choose() { this.guest = null; this.shown.clear(); this.apply(); this.#teach(); }
  toggle() {
    if (this.level === 'imersivo') {
      set('immersion', settings.beforeF === 'imersivo' ? 'completo' : settings.beforeF);
      this.wasFull = false;
      return this.#screen(); // em tela cheia, volta ao Minimalista emprestado
    }
    settings.beforeF = settings.immersion;
    set('immersion', 'imersivo');
  }
  /** Esc sem nada aberto: primeiro mostra os controles; de novo, volta ao Completo. */
  escape() {
    if (!this.quiet) return this.stir();
    if (this.shown.has('all')) return set('immersion', 'completo');
    this.reveal('all');
  }

  apply() {
    const level = this.guest || settings.immersion, before = this.level;
    this.level = LEVELS[level] ? level : 'completo';
    this.gone = false;
    if (before !== this.level) {
      const change = () => { this.root.dataset.immersion = this.level; };
      if (before) this.move(change); else change();
    }
    this.#paint(!!before);
    this.stir();
  }

  reveal(what) {
    clearTimeout(this.waiting); this.waiting = null;
    if (this.quiet) this.shown.add(what); else this.gone = false;
    this.#paint();
    this.stir();
  }
  conceal() {
    clearTimeout(this.timer);
    if (this.quiet) this.shown.clear(); else this.gone = true;
    this.#paint();
  }
  /** Alguém mexeu em algo: recomeça a contagem para esconder. */
  stir() {
    clearTimeout(this.timer);
    if (!this.quiet && this.gone) { this.gone = false; this.#paint(); }
    if (settings.calm !== 'sim' || (this.quiet && !this.shown.size)) return;
    this.timer = setTimeout(() => (this.busy() ? this.stir() : this.conceal()), settings.hideAfter * 1000);
  }
  refresh() { this.#paint(); this.stir(); }

  /* ---------- o que está à vista ---------- */

  #paint(animate = true) {
    const { shown, quiet } = this, all = shown.has('all'), pen = quiet && this.armed();
    const top = quiet ? all || shown.has('top') : !this.gone;
    const full = quiet ? all || pen || (shown.has('low') && this.level === 'minimalista') : !this.gone;
    const dock = full ? 'full' : this.level === 'minimalista' || shown.has('low') ? 'mini' : 'off';
    const put = (el, open) => { el.inert = !open; el.dataset.on = open ? 'sim' : 'nao'; };
    put(this.top, top); put(this.rail, full); put(this.dock, dock !== 'off');
    if (quiet) put(this.player, full || dock === 'mini' && this.level === 'imersivo'); else put(this.player, true);
    // Escondida, a barra guarda a forma: muda só o que se vê.
    if (dock !== 'off') this.#shape(dock, animate && this.root.dataset.dock !== undefined);
    this.root.classList.toggle('calm', quiet ? !top && !full && this.asleep : this.gone);
  }

  // Da barra completa à pequena: largura e altura encolhem com a navegação presa à esquerda,
  // e as outras ferramentas se apagam no caminho.
  #shape(form, animate) {
    const { dock, root } = this;
    if (root.dataset.dock === form) return;
    const box = () => { const s = getComputedStyle(dock); return { width: `${dock.offsetWidth}px`, height: `${dock.offsetHeight}px`, bottom: s.bottom }; };
    const visible = +getComputedStyle(dock).opacity > 0.05;
    const from = box();
    this.morph?.cancel(); this.morph = null;
    const mini = form === 'mini';
    root.dataset.dock = form;
    for (const el of this.extras) el.inert = mini;
    if (!animate || !visible || still.matches) return;
    const to = box();
    dock.dataset.morph = '';
    this.morph = dock.animate([from, to], { duration: 280, easing: SOFT });
    for (const el of this.extras) el.animate([{ opacity: mini ? 1 : 0 }, { opacity: mini ? 0 : 1 }], { duration: mini ? 160 : 260, easing: 'ease', fill: mini ? 'both' : 'backwards' });
    const mine = this.morph, done = () => { if (this.morph !== mine && this.morph) return; this.morph = null; delete dock.dataset.morph; for (const el of this.extras) el.getAnimations().forEach((a) => a.cancel()); };
    mine.finished.then(done, () => {});
  }

  /* ---------- mouse e toque ---------- */

  #zone(e) {
    const panel = this.root.dataset.panel && this.root.querySelector('aside').getBoundingClientRect();
    if (panel && e.clientX >= panel.left && e.clientX <= panel.right) return null;
    if (e.clientY <= EDGE.top) return 'top';
    if (e.clientY >= innerHeight - (this.level === 'minimalista' ? EDGE.under : EDGE.low)) return 'low';
    return null;
  }
  #pointer(e) {
    if (e.pointerType === 'touch') return;
    const spot = `${e.screenX},${e.screenY}`;
    if (spot === this.spot) return; // o navegador repete o evento quando a tela muda sob um mouse parado
    this.spot = spot;
    if (!this.quiet) return this.#nudge(e);
    this.#wake();
    // Sobre a página nada aparece nem é adiado; sobre um controle, a contagem recomeça.
    if (this.shown.size && e.target.closest?.('.top, .dock, .progress, .player')) this.stir();
    const zone = settings.edges && !e.buttons ? this.#zone(e) : null;
    if (zone === this.at) return;
    this.at = zone;
    clearTimeout(this.waiting);
    this.waiting = zone && !this.shown.has(zone) && !this.shown.has('all') ? setTimeout(() => this.reveal(zone), DWELL) : null;
  }
  #leave() { clearTimeout(this.waiting); this.waiting = null; this.at = null; }
  // Nível Completo: escondidos, eles só voltam com um movimento de verdade; um esbarrão na mesa não conta.
  #nudge(e) {
    const before = this.was;
    this.was = { x: e.screenX, y: e.screenY };
    if (!this.gone) { this.from = null; return this.stir(); }
    if (!this.from || e.timeStamp - this.from.t > 400) this.from = { ...(before || this.was), t: e.timeStamp };
    if (Math.hypot(e.screenX - this.from.x, e.screenY - this.from.y) > 10) { this.from = null; this.stir(); }
  }
  // Mouse parado sobre o livro também some.
  #wake() {
    clearTimeout(this.idle);
    if (this.asleep) { this.asleep = false; this.root.classList.remove('calm'); }
    this.idle = setTimeout(() => { this.asleep = true; this.#paint(); }, settings.hideAfter * 1000);
  }
  #press(e) {
    if (!this.quiet) return this.stir();
    this.down = { x: e.clientX, y: e.clientY, t: e.timeStamp, shown: this.shown.size };
    if (e.pointerType !== 'touch' && this.shown.size && e.target.closest('main')) this.conceal();
  }
  // No toque não há borda para se aproximar: um toque simples na página mostra e esconde.
  #tap(e) {
    const d = this.down;
    if (!this.quiet || e.pointerType !== 'touch' || !d || !e.target.closest('main') || e.target.closest('a, button, mark') || this.armed()) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || e.timeStamp - d.t > 350 || !getSelection().isCollapsed) return;
    if (d.shown) this.conceal(); else this.reveal('all');
  }

  /* ---------- tela cheia ---------- */

  get full() { return !!document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches; }
  /** Devolve true se cuidou da tecla; senão o navegador faz a dele. */
  toggleFull() {
    if (document.fullscreenElement) { document.exitFullscreen(); return true; }
    if (this.full || !document.fullscreenEnabled) return false;
    document.documentElement.requestFullscreen().catch(() => {});
    return true;
  }
  #screen() {
    const full = this.full;
    if (full === this.wasFull) return;
    this.wasFull = full;
    if (full && settings.fullMinimal && settings.immersion === 'completo') this.guest = 'minimalista';
    else if (!full && this.guest) this.guest = null;
    else return;
    this.shown.clear();
    this.apply();
  }

  // Uma vez só: quem fica sem menu precisa saber como trazê-lo de volta.
  #teach() {
    if (!this.quiet || settings.immersionSeen) return;
    set('immersionSeen', true);
    toast(matchMedia('(pointer: coarse)').matches ? 'Toque na página para mostrar os controles.' : 'Esc mostra os controles. F entra e sai do modo imersivo.');
  }
}
