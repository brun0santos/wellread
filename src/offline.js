// Funcionamento sem internet. O service worker (sw.js) guarda só os arquivos do próprio aplicativo; livros nunca passam por ele.
import { toast } from './ui.js';

export function stayOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  let mine = false;
  const had = !!navigator.serviceWorker.controller;
  const offer = (reg) => { if (reg.waiting && navigator.serviceWorker.controller) toast('Há uma versão nova do Wellread. Sua biblioteca continua como está.', 'Atualizar', () => { mine = true; reg.waiting.postMessage('trocar'); }, 0); };
  // Só recarrega a aba em que a pessoa pediu: outra pode estar no meio de uma anotação.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (mine) location.reload(); else if (had) toast('O Wellread foi atualizado em outra aba. Recarregue esta quando puder.', 'Recarregar', () => location.reload(), 0); });
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).then((reg) => {
    offer(reg);
    reg.addEventListener('updatefound', () => { const next = reg.installing; next?.addEventListener('statechange', () => { if (next.state === 'installed') offer(reg); }); });
  }).catch((e) => console.warn('Sem uso offline', e?.name));
}
