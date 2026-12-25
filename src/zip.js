// O backup é um ZIP comum, sem compressão: abre em qualquer computador e os PDFs saem dele mesmo sem o Wellread.
// Nada passa inteiro pela memória: na escrita, os arquivos entram por referência; na leitura, saem por fatias.
import { crc32 } from './bytes.js';

const MAX = 0xffffffff;
const le = (...fields) => { // [bytes, valor]…
  const out = new DataView(new ArrayBuffer(fields.reduce((n, [b]) => n + b, 0)));
  let at = 0;
  for (const [b, v] of fields) { if (b === 2) out.setUint16(at, v, true); else out.setUint32(at, v, true); at += b; }
  return new Uint8Array(out.buffer);
};
const stamp = (d) => [[2, (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)], [2, ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]];

/** entries: [{ name, blob, crc }]. */
export function zip(entries, date = new Date()) {
  const parts = [], index = [];
  let at = 0;
  for (const { name, blob, crc } of entries) {
    const label = new TextEncoder().encode(name), same = [[2, 0x800], [2, 0], ...stamp(date), [4, crc], [4, blob.size], [4, blob.size], [2, label.length], [2, 0]];
    if (at + blob.size > MAX) throw new RangeError('grande demais');
    const head = le([4, 0x04034b50], [2, 20], ...same);
    index.push(le([4, 0x02014b50], [2, 20], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), label);
    parts.push(head, label, blob);
    at += head.length + label.length + blob.size;
  }
  const size = index.reduce((n, x) => n + x.length, 0);
  if (entries.length > 0xfffe || at + size > MAX) throw new RangeError('grande demais');
  return new Blob([...parts, ...index, le([4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, size], [4, at], [2, 0])], { type: 'application/zip' });
}

const INDEX = 32 * 1024 * 1024; // o índice de um ZIP com o máximo de arquivos cabe com folga
/** Devolve Map(nome → { size, crc, open(), bytes(limite) }). Só lê o formato que `zip` escreve; o resto é recusado. */
export async function unzip(file) {
  const bad = () => new Error('Este arquivo não é um backup do Wellread, ou está danificado.');
  const tailAt = Math.max(0, file.size - 65557), tail = new DataView(await file.slice(tailAt).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  const count = tail.getUint16(end + 10, true), size = tail.getUint32(end + 12, true), start = tail.getUint32(end + 16, true);
  if (start + size > file.size || size > INDEX) throw bad();
  const dir = new DataView(await file.slice(start, start + size).arrayBuffer()), out = new Map(), spans = [];
  for (let k = 0, at = 0; k < count; k++) {
    if (at + 46 > dir.byteLength || dir.getUint32(at, true) !== 0x02014b50) throw bad();
    const method = dir.getUint16(at + 10, true), crc = dir.getUint32(at + 16, true), bytes = dir.getUint32(at + 24, true), n = dir.getUint16(at + 28, true), skip = dir.getUint16(at + 30, true) + dir.getUint16(at + 32, true), from = dir.getUint32(at + 42, true);
    if (method !== 0 || at + 46 + n > dir.byteLength || from + 30 + n + bytes > start) throw bad();
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, at + 46, n));
    if (out.has(name)) throw bad();
    spans.push([from, from + 30 + n + bytes]);
    const open = async () => {
      const head = new DataView(await file.slice(from, from + 30).arrayBuffer());
      if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw bad();
      const data = from + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      if (data + bytes > start) throw bad();
      return file.slice(data, data + bytes);
    };
    out.set(name, { size: bytes, crc, open,
      /** O conteúdo inteiro, conferido. Só para arquivos pequenos: PDFs são lidos por `open`. */
      async bytes(limit) {
        if (bytes > limit) throw bad();
        const got = new Uint8Array(await (await open()).arrayBuffer());
        if (crc32(got) !== crc) throw bad();
        return got;
      } });
    at += 46 + n + skip;
  }
  // Dois nomes para os mesmos bytes fariam um arquivo pequeno ocupar muito espaço ao ser restaurado.
  spans.sort((a, b) => a[0] - b[0]);
  if (spans.some(([from], k) => k && from < spans[k - 1][1])) throw bad();
  return out;
}
export const jsonEntry = (name, value) => { const bytes = new TextEncoder().encode(JSON.stringify(value)); return { name, blob: new Blob([bytes]), crc: crc32(bytes) }; };
