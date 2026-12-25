// Trabalho pesado com arquivos, fora da tela: identidade, conferência e gravação no espaço privado do navegador (OPFS).
import { crc32, eachChunk, fingerprint, Sha256 } from './bytes.js';

const JOBS = {
  id: ({ file }) => fingerprint(file),
  async crc({ file }) { let c = 0; await eachChunk(file, (b) => { c = crc32(b, c); }); return c; },
  /** Grava e relê: só devolve sucesso se o que está no disco é igual ao original. */
  async write({ folder, name, file }) {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true });
    const handle = await dir.getFileHandle(name, { create: true });
    let out, whole = false;
    try {
      out = await handle.createSyncAccessHandle();
      const before = new Sha256(), after = new Sha256();
      out.truncate(0);
      await eachChunk(file, (b, at) => {
        before.update(b);
        if (out.write(b, { at }) !== b.length) throw new DOMException('Sem espaço', 'QuotaExceededError');
      });
      out.flush();
      const back = new Uint8Array(4 * 1024 * 1024);
      for (let at = 0; at < file.size;) {
        const n = out.read(back, { at });
        if (!n) break;
        after.update(back.subarray(0, n));
        at += n;
      }
      whole = out.getSize() === file.size && before.hex() === after.hex();
      if (!whole) throw new DOMException('A cópia não confere com o original', 'DataError');
    } finally {
      out?.close();
      if (out && !whole) await dir.removeEntry(name).catch(() => {});
    }
  },
};

addEventListener('message', async ({ data }) => {
  try { postMessage({ id: data.id, value: await JOBS[data.job](data) }); }
  catch (e) { postMessage({ id: data.id, error: { name: e?.name || 'Error', message: `${e?.message || e}` } }); }
});
