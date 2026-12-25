// Backup e restauração: um arquivo só, feito e lido neste aparelho.
import * as db from './db.js';
import * as covers from './covers.js';
import * as vault from './vault.js';
import { zip, unzip, jsonEntry } from './zip.js';
import { cleanDoc, cleanNote, cleanDay, cleanText, plainText, looksLikePdf } from './safe.js';
import { version } from '../package.json';

const FORMAT = 1, INDEX = 'wellread.json', PREFS = ['clareia2', 'clareia-estante'];
const MB = 1024 * 1024, LIMIT = { index: 256 * MB, text: 128 * MB, cover: 16 * MB }; // com folga: um backup legítimo nunca pode ser recusado
const json = async (entry, limit) => JSON.parse(new TextDecoder().decode(await entry.bytes(limit)));
const fileName = (title, used) => {
  const base = plainText(title, 90).replace(/[\\/:*?"<>|]/g, ' ').replace(/^\.+|[. ]+$/g, '').trim() || 'Livro';
  let name = base;
  for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base} (${k})`;
  used.add(name.toLowerCase());
  return `livros/${name}.pdf`;
};

/** `books`: leva também os PDFs. Senhas de PDFs não entram. `on(feito, total)` acompanha. */
export async function makeBackup({ books = true, on = () => {}, signal } = {}) {
  const [docs, notes, history] = await Promise.all(['docs', 'notes', 'history'].map(db.all)), entries = [], files = {}, used = new Set(), absent = [];
  for (const [k, d] of docs.entries()) {
    signal?.throwIfAborted();
    const text = await db.get('texts', d.id), cover = await covers.raw(d.id).catch(() => null);
    if (text) entries.push(jsonEntry(`textos/${d.id}.json`, text));
    if (cover?.full) entries.push({ name: `capas/${d.id}.jpg`, blob: cover.full, crc: await vault.checksum(cover.full) });
    if (books) {
      const got = await vault.read(d.id);
      if (got?.file && got.where !== 'link') {
        const name = fileName(d.title, used);
        files[d.id] = { path: name, name: got.name };
        entries.push({ name, blob: got.file, crc: await vault.checksum(got.file) });
      } else absent.push(d.id);
    }
    on(k + 1, docs.length);
  }
  signal?.throwIfAborted();
  const prefs = Object.fromEntries(PREFS.map((k) => [k, localStorage.getItem(k)]).filter(([, v]) => v));
  entries.unshift(jsonEntry(INDEX, { app: 'wellread', format: FORMAT, version, created: new Date().toISOString(), docs: docs.map(({ password, ...d }) => (password === undefined ? d : { ...d, locked: true })), notes, history, files, prefs }));
  const day = new Date().toLocaleDateString('sv');
  return { blob: zip(entries), name: `wellread-${books ? 'biblioteca' : 'anotacoes'}-${day}.zip`, books: docs.length, absent: absent.length };
}

/** Junta um backup à biblioteca. O que já existe aqui nunca é trocado nem apagado. */
export async function restore(file, { on = () => {}, signal } = {}) {
  const inside = await unzip(file), index = inside.get(INDEX), wrong = () => new Error('Este arquivo não é um backup do Wellread, ou está danificado.');
  if (!index) throw wrong();
  let data;
  try { data = await json(index, LIMIT.index); } catch { throw wrong(); }
  if (data?.app !== 'wellread' || !Array.isArray(data.docs)) throw wrong();
  if (data.format > FORMAT) throw new Error('Este backup foi feito por uma versão mais nova do Wellread. Atualize o aplicativo e tente de novo.');
  const docs = data.docs.map(cleanDoc).filter(Boolean), ids = new Set(docs.map((d) => d.id)), by = (list, clean) => {
    const m = new Map();
    for (const raw of Array.isArray(list) ? list : []) { const n = clean(raw, ids); if (!n) continue; if (m.has(n.doc)) m.get(n.doc).push(n); else m.set(n.doc, [n]); }
    return m;
  };
  const notes = by(data.notes, cleanNote), history = by(data.history, cleanDay), empty = !(await db.keys('docs')).length;
  const got = { added: 0, known: 0, failed: [], fileless: 0 };
  for (const [k, d] of docs.entries()) {
    signal?.throwIfAborted();
    try {
      await vault.working(async () => {
        const known = !!(await db.get('docs', d.id)), entry = inside.get(`${data.files?.[d.id]?.path}`), groups = { docs: [d], notes: notes.get(d.id) || [], history: history.get(d.id) || [] };
        let card = null;
        if (entry && !(await vault.read(d.id))) {
          const pdf = await entry.open();
          // O id é o resumo do conteúdo: um arquivo danificado, ou de outro livro, não passa por aqui.
          if (!(await looksLikePdf(pdf)) || (await vault.fingerprint(pdf)) !== d.id) throw new Error('PDF danificado ou trocado no backup');
          card = await vault.save(d.id, pdf, plainText(data.files[d.id].name) || `${d.title}.pdf`);
          await db.del('files', d.id); // a ficha antiga, se havia, apontava para um arquivo perdido
          groups.files = [card];
        }
        const text = inside.get(`textos/${d.id}.json`);
        if (text && !(await db.get('texts', d.id))) { const t = cleanText(await json(text, LIMIT.text), d.id); if (t) groups.texts = [t]; }
        try { await db.addMissing(groups); } catch (e) { if (card?.where === 'opfs') await vault.dropFile(d.id); throw e; }
        const cover = inside.get(`capas/${d.id}.jpg`);
        if (cover && !(await covers.raw(d.id).catch(() => true))) await cover.bytes(LIMIT.cover).then((b) => covers.save(d.id, new Blob([b], { type: 'image/jpeg' }))).catch(() => {}); // sem ela, o livro fica com capa de tecido
        if (known) got.known++; else got.added++;
        if (!card && !(await db.get('files', d.id))) got.fileless++;
      });
    } catch (e) {
      if (e?.name === 'QuotaExceededError') throw e;
      console.warn(e?.name); got.failed.push(d.title);
    }
    on(k + 1, docs.length);
  }
  // Aparência e prateleiras só voltam numa biblioteca vazia: numa em uso, valem as de agora.
  if (empty && data.prefs) for (const k of PREFS) { try { const v = JSON.parse(data.prefs[k]); if (v && typeof v === 'object' && !Array.isArray(v)) localStorage.setItem(k, JSON.stringify(v)); } catch { /* fica o padrão */ } }
  return { ...got, prefs: empty };
}
