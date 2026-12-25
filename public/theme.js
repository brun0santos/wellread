// Aplica tema e cor antes do primeiro desenho, para a tela não piscar. Fica num arquivo à parte porque a política de segurança recusa scripts dentro da página.
(() => {
  // 'clareia2' é a chave de sempre, de antes de o aplicativo se chamar Wellread: trocá-la perderia as preferências.
  let s = {};
  try { s = JSON.parse(/[?&]demo\b/.test(location.search) ? localStorage.getItem('wellread-demo-clareia2') : localStorage.getItem('clareia2')) || {}; } catch { /* usa o padrão */ }
  const tint = (s.tint === 'lampada' ? '' : s.tint) || 'linho', d = document.documentElement.dataset;
  d.tint = tint;
  d.theme = tint === 'contraste' ? 'contraste' : (s.theme === 'lampiao' ? 'suave' : s.theme) || (tint === 'noite' ? 'escuro' : 'suave');
})();

// Vigia da abertura. Fica aqui porque precisa funcionar mesmo quando o aplicativo não carrega. Nada disto toca nos livros.
(() => {
  const DONE = 'wellread-reparo';
  /** Joga fora só a cópia dos arquivos do aplicativo e busca outra. Sem servidor, não mexe em nada. */
  const repair = async () => {
    // HEAD passa direto pelo service worker: um GET seria respondido pela cópia guardada, e sem internet pareceria haver servidor.
    const r = await fetch('theme.js', { method: 'HEAD', cache: 'no-store' }).catch(() => null);
    if (!r?.ok) return location.reload();
    for (const reg of await navigator.serviceWorker?.getRegistrations() || []) await reg.unregister();
    if (window.caches) for (const k of await caches.keys()) if (k.startsWith('wellread-app-')) await caches.delete(k);
    location.reload();
  };
  const stuck = () => {
    const splash = document.querySelector('.splash');
    if (!splash) return;
    const main = document.createElement('main'), put = (tag, text) => { const e = document.createElement(tag); e.textContent = text; main.append(e); return e; };
    main.className = 'blocked';
    put('h1', 'O Wellread está demorando para abrir');
    put('p', 'Feche as outras abas do Wellread e tente de novo. Seus livros e notas continuam guardados neste navegador.');
    const go = put('button', 'Tentar de novo'); go.className = 'primary'; go.onclick = () => { go.disabled = true; repair().catch(() => location.reload()); };
    splash.replaceWith(main);
  };
  addEventListener('error', (e) => {
    if (e.target?.tagName !== 'SCRIPT') return;
    let tried = true;
    try { tried = !!sessionStorage.getItem(DONE); sessionStorage.setItem(DONE, '1'); } catch { /* sem como lembrar: não tenta sozinho */ }
    if (tried) stuck(); else repair().catch(stuck);
  }, true);
  setTimeout(() => { if (document.querySelector('.splash')) stuck(); else try { sessionStorage.removeItem(DONE); } catch { /* nada a limpar */ } }, 8000);
})();
