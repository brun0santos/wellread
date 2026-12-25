// Leitura em voz alta, frase por frase. Frases curtas evitam o corte que o
// Chrome faz em falas longas e permitem marcar na tela o trecho falado.
const synth = window.speechSynthesis;

export const speechSupported = !!synth;

export function voicesFor(lang) {
  const base = lang.slice(0, 2);
  return (synth?.getVoices() || [])
    // Só vozes instaladas no aparelho. As online, como as do Google no Chrome, enviam o texto do livro ao fornecedor.
    .filter((v) => v.localService && v.lang.toLowerCase().startsWith(base))
    .sort((a, b) => (b.lang.replace('_', '-') === lang) - (a.lang.replace('_', '-') === lang));
}

export function sentences(text, lang) {
  const out = [];
  for (const { segment, index } of new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(text)) {
    let from = 0;
    while (segment.length - from > 240) {
      const slice = segment.slice(from, from + 240);
      const cut = Math.max(slice.lastIndexOf(', '), slice.lastIndexOf('; ')) + 1 || slice.lastIndexOf(' ') + 1 || 240;
      out.push([index + from, index + from + cut]);
      from += cut;
    }
    out.push([index + from, index + segment.length]);
  }
  return out.filter(([s, e]) => /[\p{L}\d]/u.test(text.slice(s, e)));
}

export class Speaker {
  constructor({ blocks, lang, options, onSentence, onState }) {
    Object.assign(this, { blocks, lang, options, onSentence, onState });
    this.block = 0; this.part = 0; this.playing = false; this.run = 0;
  }
  play(block = this.block, offset) {
    if (block !== this.block) this.part = 0;
    this.block = block;
    if (offset !== undefined) {
      const parts = sentences(this.blocks[block].text, this.lang);
      this.part = Math.max(0, parts.findIndex(([, e]) => e > offset));
    }
    this.playing = true;
    this.onState();
    this.#next(++this.run);
  }
  // Pausar cancela e guarda a frase: o pause() nativo falha com algumas vozes.
  pause() { this.playing = false; this.run++; synth.cancel(); this.onState(); }
  stop() { this.pause(); this.onSentence(null); }
  skip(step) {
    let i = this.block + step;
    while (this.blocks[i] && !this.#readable(i)) i += step;
    if (this.blocks[i]) this.play(i, 0);
  }
  #readable(i) { return this.blocks[i].kind !== 'fig' && this.blocks[i].text; }
  #next(run) {
    synth.cancel();
    const step = () => {
      if (run !== this.run) return;
      while (this.blocks[this.block] && !this.#readable(this.block)) { this.block++; this.part = 0; }
      const b = this.blocks[this.block];
      if (!b) { this.block = 0; this.part = 0; return this.stop(); }
      const range = sentences(b.text, this.lang)[this.part];
      if (!range) { this.block++; this.part = 0; return step(); }
      const u = new SpeechSynthesisUtterance(b.text.slice(...range));
      const { rate, voice } = this.options();
      const list = voicesFor(this.lang);
      const chosen = list.find((v) => v.voiceURI === voice) || list[0];
      // Sem voz definida, o navegador poderia escolher uma online.
      if (!chosen) { this.pause(); return this.onState('sem-voz'); }
      u.voice = chosen;
      u.lang = chosen.lang;
      u.rate = rate;
      u.onend = () => { if (run === this.run) { this.part++; step(); } };
      u.onerror = (e) => {
        if (run !== this.run || e.error === 'canceled' || e.error === 'interrupted') return;
        this.pause();
        this.onState(e.error);
      };
      this.utterance = u; // referência evita que o coletor de lixo apague o onend
      this.onSentence({ block: this.block, start: range[0], end: range[1] });
      synth.speak(u);
    };
    step();
  }
}
