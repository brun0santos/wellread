// Contas sobre bytes, sem tela: resumo SHA-256 e CRC-32 feitos aos pedaços, para nenhum PDF grande entrar inteiro na memória.
const K = new Uint32Array(64), H0 = new Uint32Array(8);
{
  // As constantes do SHA-256 são as partes fracionárias das raízes dos primeiros primos.
  const part = (x) => ((x - Math.floor(x)) * 2 ** 32) | 0;
  for (let n = 2, k = 0; k < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (k < 8) H0[k] = part(Math.sqrt(n));
    K[k++] = part(Math.cbrt(n));
  }
}

export class Sha256 {
  constructor() { this.h = H0.slice(); this.rest = new Uint8Array(64); this.held = 0; this.size = 0; this.w = new Uint32Array(64); }
  update(bytes) {
    this.size += bytes.length;
    let at = 0;
    if (this.held) {
      at = Math.min(64 - this.held, bytes.length);
      this.rest.set(bytes.subarray(0, at), this.held);
      this.held += at;
      if (this.held < 64) return this;
      this.#block(this.rest, 0);
      this.held = 0;
    }
    for (; at + 64 <= bytes.length; at += 64) this.#block(bytes, at);
    this.rest.set(bytes.subarray(at));
    this.held = bytes.length - at;
    return this;
  }
  #block(m, o) {
    const { w, h } = this;
    for (let i = 0; i < 16; i++, o += 4) w[i] = (m[o] << 24) | (m[o + 1] << 16) | (m[o + 2] << 8) | m[o + 3];
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      w[i] = w[i - 16] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + w[i - 7] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10));
    }
    let [a, b, c, d, e, f, g, z] = h;
    for (let i = 0; i < 64; i++) {
      const t = (z + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const u = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      z = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += z;
  }
  hex() {
    const size = this.size, end = new Uint8Array(this.held < 56 ? 64 - this.held : 128 - this.held), view = new DataView(end.buffer);
    end[0] = 0x80;
    view.setUint32(end.length - 8, Math.floor(size / 2 ** 29));
    view.setUint32(end.length - 4, (size * 8) >>> 0);
    this.update(end);
    return [...this.h].map((x) => x.toString(16).padStart(8, '0')).join('');
  }
}

const TABLE = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
/** CRC-32 parcial: comece com 0 e passe o resultado anterior. */
export function crc32(bytes, crc = 0) {
  crc = ~crc;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ TABLE[(crc ^ bytes[i]) & 255];
  return ~crc >>> 0;
}

const STEP = 4 * 1024 * 1024;
/** Lê um arquivo aos pedaços. */
export async function eachChunk(file, fn) {
  for (let at = 0; at < file.size; at += STEP) await fn(new Uint8Array(await file.slice(at, at + STEP).arrayBuffer()), at);
}
/** A identidade de um PDF: 12 bytes do SHA-256 do conteúdo. O nome do arquivo não conta. */
export async function fingerprint(file) {
  const sum = new Sha256();
  await eachChunk(file, (b) => { sum.update(b); });
  return sum.hex().slice(0, 24);
}
