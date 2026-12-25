// Em qual biblioteca esta página está: a da pessoa ou a de demonstração (“?demo” no endereço).
// As duas têm bancos, pastas e preferências com nomes diferentes. Uma página da demonstração não abre o que é da pessoa em momento nenhum.
const PREFIX = 'wellread-demo-';
export const DEMO = new URLSearchParams(globalThis.location?.search || '').has('demo');
/** O nome de um armazém nesta biblioteca. */
export const own = (name) => (DEMO ? PREFIX + name : name);

/** Vai para a demonstração, com o tema que a pessoa já usa. */
export function enterDemo() {
  try { const look = localStorage.getItem('clareia2'); if (look && !localStorage.getItem(`${PREFIX}clareia2`)) localStorage.setItem(`${PREFIX}clareia2`, look); } catch { /* abre com o tema padrão */ }
  location.href = `${location.pathname}?demo`;
}
export const dropPrefs = () => { for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k); };
export const goHome = () => location.replace(location.pathname);

/** Apaga, a partir da biblioteca da pessoa, o que uma demonstração fechada sem sair tenha deixado. */
export async function forgetDemo() {
  dropPrefs();
  for (const name of ['clareia', 'clareia-capas']) indexedDB.deleteDatabase(PREFIX + name);
  try { await (await navigator.storage.getDirectory()).removeEntry(`${PREFIX}wellread-livros`, { recursive: true }); } catch { /* não havia, ou o navegador não tem OPFS */ }
}
