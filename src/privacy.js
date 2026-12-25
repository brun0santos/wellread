// Privacy & Storage: o que o Wellread promete, quanto a biblioteca ocupa, e as saídas (backup, restauração, exclusão).
// Uma promessa só entra na lista se o código a cumpre; test/e2e confere as de rede.
import { h, icon, toast, ask } from './ui.js';
import { NAME } from './brand.js';
import { openSource } from './about.js';
import * as vault from './vault.js';
import { forgetDemo } from './place.js';
import { makeBackup, restore } from './backup.js';

const PROMISES = ['Your documents stay on your device.', 'No document uploads.', 'No cloud storage.', 'No tracking.', 'No account required.', openSource && 'Open-source and transparent.'].filter(Boolean);
const sizeText = (n) => { const u = ['bytes', 'KB', 'MB', 'GB', 'TB']; let k = 0; while (n >= 1000 && k < 4) { n /= 1000; k++; } return `${n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 && k ? 1 : 0 })} ${u[k]}`; };
const books = (n) => `${n} ${n === 1 ? 'livro' : 'livros'}`;

export function privacy(back, reload) {
  let busy = null;
  const row = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
  const facts = h('dl'), bar = h('progress', { max: '1', value: '0', 'aria-label': 'Andamento' }), said = h('p', { role: 'status' });
  const stop = h('button', { onclick: () => busy?.abort() }, 'Cancelar'), doing = h('div', { class: 'doing', hidden: true }, said, bar, stop);
  const picker = h('input', { type: 'file', accept: '.zip,application/zip', hidden: true, onchange: () => { const f = picker.files[0]; picker.value = ''; if (f) bring(f); } });

  async function draw() {
    const s = await vault.space();
    facts.replaceChildren(
      row('Livros guardados', s.links ? `${s.copies + s.links}, sendo ${s.links} ${s.links === 1 ? 'vinculado' : 'vinculados'}` : `${s.copies}`),
      row('Espaço ocupado pelos PDFs', sizeText(s.library)),
      ...(s.quota ? [row('Espaço ainda disponível (estimativa do navegador)', sizeText(Math.max(0, s.quota - s.used)))] : []),
      row('Proteção contra limpeza automática', s.kept ? 'Ativada pelo navegador' : h('span', {}, 'Não ativada ', navigator.storage?.persist && h('button', { onclick: protect }, 'Pedir ao navegador'))));
  }
  async function protect() {
    const ok = await navigator.storage.persist().catch(() => false);
    toast(ok ? 'O navegador vai evitar apagar sua biblioteca quando faltar espaço.' : 'O navegador não ativou a proteção agora. Usar o Wellread com frequência ou instalá-lo costuma ajudar.');
    draw();
  }
  /** Uma tarefa por vez, com andamento e cancelamento. */
  async function run(text, work) {
    if (busy) return;
    busy = new AbortController();
    said.textContent = text; bar.value = 0; doing.hidden = false; buttons.disabled = true;
    try { await work((n, all) => { bar.value = all ? n / all : 1; }, busy.signal); }
    catch (e) {
      if (e?.name === 'AbortError') toast('Operação cancelada.');
      else toast(e?.name === 'QuotaExceededError' ? 'Falta espaço no navegador. O que já tinha sido restaurado continua aqui.' : e instanceof RangeError ? 'A biblioteca passa de 4 GB e não cabe num backup só. Faça o backup sem os PDFs.' : e?.message || 'Algo deu errado.');
    } finally { busy = null; doing.hidden = true; buttons.disabled = false; draw(); }
  }
  const backup = (all) => run('Montando o backup', async (on, signal) => {
    const out = await makeBackup({ books: all, on, signal }), url = URL.createObjectURL(out.blob);
    h('a', { href: url, download: out.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 600000); // o navegador ainda pode estar copiando um arquivo grande
    toast(`Backup de ${books(out.books)} pronto.${all && out.absent ? ` ${out.absent} sem o PDF, por estarem vinculados ou indisponíveis.` : ''}`);
  });
  const bring = (file) => run('Restaurando', async (on, signal) => {
    let got;
    try { got = await restore(file, { on, signal }); } finally { await reload(); }
    toast([`${books(got.added)} ${got.added === 1 ? 'restaurado' : 'restaurados'}`, got.known && `${got.known} já ${got.known === 1 ? 'estava' : 'estavam'} aqui`, got.fileless && `${got.fileless} sem o PDF: abra o livro para escolher o arquivo`, got.failed.length && `não voltaram: ${got.failed.slice(0, 3).join(', ')}${got.failed.length > 3 ? '…' : ''}`].filter(Boolean).join('; '));
    if (got.prefs && got.added) setTimeout(() => location.reload(), 1800); // aparência e prateleiras do backup
  });
  async function erase() {
    const yes = await ask({ title: 'Apagar toda a biblioteca?', text: 'Livros, anotações, marcadores, progresso e preferências saem deste navegador, sem volta. Os PDFs originais no seu computador continuam lá. Para guardar uma cópia, cancele e faça um backup antes.', ok: 'Apagar tudo' });
    if (!yes) return;
    await vault.eraseAll();
    for (const k of ['clareia', 'clareia2', 'clareia-estante']) localStorage.removeItem(k);
    await forgetDemo();
    location.reload();
  }
  const buttons = h('fieldset', { class: 'acts' },
    h('button', { class: 'primary', onclick: () => backup(true) }, 'Fazer backup'),
    h('button', { onclick: () => backup(false) }, 'Backup sem os PDFs'),
    h('button', { onclick: () => picker.click() }, 'Restaurar backup'),
    h('button', { class: 'danger', onclick: erase }, icon('trash'), 'Apagar toda a biblioteca'));
  const box = h('dialog', { class: 'about privacy', 'aria-label': 'Privacy & Storage' },
    h('button', { class: 'shut', 'aria-label': 'Fechar', onclick: () => box.close() }, icon('close')),
    h('header', { lang: 'en' }, h('h2', {}, 'Privacy & Storage'), h('p', { class: 'slogan' }, 'Your books. Your device. Your privacy.')),
    h('div', {},
      h('ul', { lang: 'en' }, PROMISES.map((p) => h('li', {}, icon('tick'), p))),
      h('p', {}, `Seus livros e anotações ficam guardados neste navegador, neste aparelho. O ${NAME} não os envia a lugar nenhum e não os sincroniza com outros aparelhos.`),
      h('p', {}, h('b', {}, 'Limpar os dados do navegador pode apagar a biblioteca.'), ' O navegador também pode liberar espaço por conta própria. Faça backups do que for importante. O arquivo de backup não é criptografado: guarde-o em lugar seguro.'),
      h('h3', {}, 'Armazenamento'), facts, buttons, doing, picker));
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => { busy?.abort(); box.remove(); back?.focus({ preventScroll: true }); });
  document.body.append(box);
  box.showModal();
  draw();
}
