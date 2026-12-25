// Marcadores de página: o que cada um guarda, a coleção de um livro e a lista que o leitor e a biblioteca mostram.
import * as db from './db.js';
import { h, icon, menuButton, toast, ask } from './ui.js';
import { newMark, markTitle, pageText, pickMarks, whenOf, count } from './catalog.js';

export const MARK_SORTS = { page: 'Ordem do livro', recent: 'Mais recentes' };

/** Os marcadores de um livro. Toda mudança é gravada na hora e avisada a quem ouve. */
export class Marks {
  constructor(doc, list, onChange = () => {}) { Object.assign(this, { doc, list: [...list], onChange }); }
  of(page) { return this.list.find((m) => m.page === page); }
  has(page) { return !!this.of(page); }
  add(page, more) { if (!this.has(page)) this.put(newMark(this.doc, page, more)); }
  put(m) {
    this.list = [...this.list.filter((x) => x.id !== m.id), m];
    this.#keep(db.put('notes', m));
    this.onChange();
  }
  remove(m) {
    this.list = this.list.filter((x) => x.id !== m.id);
    this.#keep(db.del('notes', m.id));
    this.onChange();
  }
  /** O índice do PDF e a numeração impressa chegam depois de abrir: completa o que faltava, sem contar como edição. */
  complete(info) {
    let some = false;
    for (const m of this.list) {
      const next = info(m.page);
      if (Object.entries(next).every(([k, v]) => m[k] === v)) continue;
      Object.assign(m, next);
      this.#keep(db.put('notes', m));
      some = true;
    }
    if (some) this.onChange();
  }
  /** Tirar pela lista, ou perder um nome escolhido, pode ser engano: oferece a volta. */
  removeWithUndo(m) {
    this.remove(m);
    toast('Marcador removido', 'Desfazer', () => { if (!this.has(m.page)) this.put(m); });
  }
  async rename(m) {
    const name = await ask({ title: 'Nome do marcador', text: `${pageText(m)}. Deixe em branco para usar o número da página.`, ok: 'Salvar', input: 'text', value: m.name });
    if (name !== null && this.has(m.page)) this.put({ ...this.of(m.page), name: name.trim().slice(0, 200), updated: Date.now() });
  }
  #keep(saving) { saving.catch((e) => { console.error(e); toast('Não foi possível guardar o marcador. O navegador pode estar sem espaço.'); }); }
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const SOFT = { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' };

/**
 * A lista com busca e ordem. `go(mark)`: abrir a página; `pages()`: as que estão à vista agora;
 * `sort` e `onSort`: a ordem lembrada. Devolve { el, draw, here }.
 */
export function markList({ marks, go, pages = () => [], sort = 'page', onSort }) {
  let query = '';
  const list = h('ul', { class: 'marks' }), state = h('p', { class: 'sr-only', role: 'status' });
  const search = h('input', { type: 'search', placeholder: 'Nome, capítulo ou página', 'aria-label': 'Buscar nos marcadores', oninput: () => { query = search.value; draw(false); } });
  const order = h('fieldset', { class: 'choice guides', 'aria-label': 'Ordem dos marcadores' }, h('div', { class: 'rail' }, Object.entries(MARK_SORTS).map(([k, label]) =>
    h('label', {}, h('input', { type: 'radio', name: 'mark-sort', checked: k === sort, onchange: () => { sort = k; onSort?.(k); draw(); } }), h('span', {}, label)))));
  const tools = h('div', { class: 'mark-tools' }, search, order), blank = h('div', { class: 'mark-blank' });
  const el = h('div', { class: 'mark-box' }, tools, state, list, blank);

  const row = (m) => {
    const where = m.name ? `${pageText(m)}${m.chapter ? `, ${m.chapter}` : ''}` : m.chapter;
    return h('li', { data: { id: m.id, page: m.page } },
      h('button', { class: 'to', onclick: () => go(m) }, icon('mark'),
        h('span', {}, h('b', { title: markTitle(m) }, markTitle(m)), where && h('span', { title: where }, where), m.created && h('small', {}, `Marcada ${whenOf(m.created, { hour: true })}`))),
      menuButton({ class: 'more', 'aria-label': `Opções do marcador: ${markTitle(m)}` }, icon('more'), () => [
        { label: 'Ir para a página', icon: 'book', run: () => go(m) },
        { label: m.name ? 'Mudar o nome' : 'Dar um nome', icon: 'pen', run: async () => { await marks.rename(m); list.querySelector(`[data-id="${m.id}"] .to`)?.focus({ preventScroll: true }); } },
        { label: 'Remover', icon: 'trash', danger: true, run: () => {
          const next = list.querySelector(`[data-id="${m.id}"]`), to = next?.nextElementSibling || next?.previousElementSibling, id = to?.dataset.id;
          marks.removeWithUndo(m);
          (list.querySelector(`[data-id="${id}"] .to`) || (tools.hidden ? null : search))?.focus({ preventScroll: true });
        } },
      ]));
  };

  /** Refaz a lista. As linhas que continuam deslizam para o novo lugar; as novas aparecem. */
  function draw(animate = true) {
    const shown = pickMarks(marks.list, { query, sort }), total = marks.list.length;
    const move = animate && !calm.matches && list.isConnected && list.childElementCount > 0 && shown.length < 120;
    const was = new Map(move ? [...list.children].map((x) => [x.dataset.id, x.offsetTop]) : []);
    const focus = list.contains(document.activeElement) && document.activeElement.closest('li').dataset.id;
    list.replaceChildren(...shown.map(row));
    if (move) for (const x of list.children) {
      const from = was.get(x.dataset.id);
      if (from === undefined) x.animate([{ opacity: 0, transform: 'translateY(-.375rem)' }, { opacity: 1, transform: 'none' }], SOFT);
      else if (from !== x.offsetTop) x.animate([{ transform: `translateY(${from - x.offsetTop}px)` }, { transform: 'none' }], SOFT);
    }
    if (focus) list.querySelector(`[data-id="${focus}"] .to`)?.focus({ preventScroll: true });
    tools.hidden = !total;
    blank.hidden = !!shown.length;
    blank.replaceChildren(...(shown.length ? [] : total
      ? [h('b', {}, 'Nenhum marcador encontrado.'), h('p', {}, 'Procure pelo nome, pelo capítulo ou pelo número da página.')]
      : [icon('mark'), h('b', {}, 'Nenhuma página marcada ainda.'), h('p', {}, 'Marque as páginas que deseja revisitar durante a leitura.')]));
    state.textContent = query.trim() ? count(shown.length, 'marcador encontrado', 'marcadores encontrados') : '';
    here();
  }
  /** Realça os marcadores das páginas abertas agora. */
  function here() {
    const open = pages();
    for (const x of list.children) if (open.includes(+x.dataset.page)) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
  }
  draw(false);
  return { el, draw, here };
}
