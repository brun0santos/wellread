import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ask } from './ui.js';
import { readPage, buildBlocks, guessLang } from './extract.js';
import { edgeNumbers, measure, pack } from './folios.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const assets = new URL(`${import.meta.env.BASE_URL}pdfjs/`, location.href).href;

const SMALL = 8 * 1024 * 1024;
/** Entrega ao pdf.js só os trechos que ele pede: um PDF grande não entra inteiro na memória. */
class Slices extends pdfjs.PDFDataRangeTransport {
  constructor(file) { super(file.size, null); this.file = file; }
  requestDataRange(from, to) {
    this.file.slice(from, to).arrayBuffer().then((b) => { if (this.file) this.onDataRange(from, new Uint8Array(b)); }, (e) => { console.warn('O arquivo deixou de responder', e?.name); this.lost?.(e); });
  }
  abort() { this.file = null; }
}

// O pdf.js só desenha: scripts, formulários e ações automáticas do PDF não são executados. Links são lidos à parte (extract.js).
/** `remember`: oferece guardar a senha. `quiet`: sem ninguém para responder, um PDF com senha só falha. `keep` só existe quando a senha foi pedida: diz se a pessoa quis guardá-la. */
export async function openPdf(file, password, { remember = false, quiet = false } = {}) {
  const range = file.size > SMALL ? new Slices(file) : null;
  const task = pdfjs.getDocument({
    ...(range ? { range, disableAutoFetch: true, disableStream: true } : { data: new Uint8Array(await file.arrayBuffer()) }),
    enableXfa: false,
    password,
    fontExtraProperties: true,
    cMapUrl: `${assets}cmaps/`,
    standardFontDataUrl: `${assets}standard_fonts/`,
    wasmUrl: `${assets}wasm/`,
    iccUrl: `${assets}iccs/`,
  });
  if (range) range.lost = () => task.destroy();
  task.onPassword = async (retry, reason) => {
    if (quiet) return task.destroy();
    const again = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
    const pass = await ask({ title: again ? 'Senha incorreta' : 'Este PDF tem senha', text: again ? 'Confira a senha e tente de novo.' : 'Digite a senha para abrir o arquivo.', ok: 'Abrir', input: 'password', check: remember && 'Lembrar a senha neste navegador, sem criptografia' });
    if (pass === null) return task.destroy();
    task.usedPassword = pass?.value ?? pass; task.keep = !!pass?.checked;
    retry(task.usedPassword);
  };
  const pdf = await task.promise;
  return { pdf, password: task.usedPassword ?? password, keep: task.keep, close: () => task.destroy() };
}

/** O número impresso em cada folha, no formato que a ficha do livro guarda (folios.js). */
export async function foliosOf(pdf) {
  const labels = await pdf.getPageLabels().catch(() => null);
  return pack(await measure(pdf.numPages, async (no) => {
    const page = await pdf.getPage(no);
    return edgeNumbers((await page.getTextContent()).items, page.view);
  }, labels));
}

/** Desenha a página inteira, ou só o recorte `box` (em pontos do PDF). */
export async function draw(pdf, pageNo, canvas, cssWidth, box) {
  const page = await pdf.getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  const area = box || { x: 0, y: 0, w: base.width, h: base.height };
  const scale = Math.min((cssWidth * (devicePixelRatio || 1)) / area.w, 6000 / Math.max(area.w, area.h));
  const viewport = page.getViewport({ scale, offsetX: -area.x * scale, offsetY: -area.y * scale });
  canvas.width = Math.round(area.w * scale);
  canvas.height = Math.round(area.h * scale);
  await page.render({ canvas, viewport }).promise;
}

export async function extract(pdf, onProgress, signal) {
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    signal?.throwIfAborted();
    const page = await pdf.getPage(i);
    pages.push(await readPage(page, pdfjs, pdf));
    page.cleanup();
    onProgress(i, pdf.numPages);
  }
  return assemble(pages).catch((e) => {
    console.warn(e);
    const blocks = buildBlocks(pages);
    return { blocks, lang: guessLang(blocks) };
  });
}

// Um só ajudante para todos os livros; ele descansa quando não há o que montar.
let helper = null, asked = 0;
/** Encerra o ajudante, com tudo o que ele tinha na memória. */
export const restHelper = () => { helper?.terminate(); helper = null; };
function assemble(pages) {
  return new Promise((ok, no) => {
    helper ||= new Worker(new URL('./blocks.worker.js', import.meta.url), { type: 'module' });
    const id = ++asked, mine = helper;
    const end = () => { mine.removeEventListener('message', heard); mine.removeEventListener('error', broke); };
    const heard = ({ data }) => { if (data.id !== id) return; end(); if (data.error) no(new Error(data.error)); else ok({ blocks: data.blocks, lang: data.lang }); };
    const broke = (e) => { end(); helper = null; no(new Error(e.message || 'ajudante indisponível')); };
    mine.addEventListener('message', heard); mine.addEventListener('error', broke);
    mine.postMessage({ id, pages });
  });
}
