// Copia os recursos do pdf.js (fontes padrão, mapas de caracteres, decodificadores)
// para public/, assim o app funciona sem internet.
// O QuickJS fica de fora: ele só serve para rodar scripts de PDFs, o que o Wellread não faz.
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
rmSync('public/pdfjs', { recursive: true, force: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const from = `node_modules/pdfjs-dist/${dir}`;
  if (existsSync(from)) cpSync(from, `public/pdfjs/${dir}`, { recursive: true, filter: (f) => !/quickjs/i.test(f) });
}
// As licenças do que vai junto no pacote publicado: elas pedem que o aviso acompanhe cada cópia.
for (const name of Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies)) {
  cpSync(`node_modules/${name}/LICENSE`, `public/licenses/LICENSE-${name.split('/').pop()}.txt`);
}
