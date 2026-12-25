// Gera os PDFs usados nos testes (precisa do Google Chrome instalado).
// node scripts/make-test-pdfs.mjs [nome] refaz todos ou só um.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'wellread-'));
const P = [
  'A leitura prolongada em telas exige esforço contínuo dos músculos que ajustam o foco. Quando a letra é pequena e o contraste é baixo, esse esforço cresce e o leitor passa a perder a linha com frequência.',
  'Pesquisadores observaram que aumentar o espaço entre as linhas ajuda mais do que aumentar apenas o tamanho da letra. O efeito é maior em pessoas com baixa visão, que dependem de pistas visuais para encontrar o começo da linha seguinte.',
  'O comprimento da linha também importa. Linhas longas obrigam os olhos a percorrer grandes distâncias, e o retorno à margem esquerda se torna impreciso. Entre cinquenta e setenta caracteres por linha há conforto para a maioria.',
  'As lâminas coloridas, usadas há décadas em escolas, reduzem o ofuscamento do papel branco. Cada leitor prefere uma cor, e por isso a escolha deve ficar sempre nas mãos de quem lê.',
];
const img = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><rect width="600" height="300" fill="#2b6f8a"/><circle cx="300" cy="150" r="90" fill="#ffd84d"/></svg>`;
const paras = (n) => Array.from({ length: n }, (_, i) => `<p>${P[i % 4]}</p>`).join('');
const base = `body{font:10pt/1.3 "Liberation Serif",serif;margin:0;text-align:justify;hyphens:auto}p{margin:0;text-indent:1.2em}
 h1{font-size:20pt;text-align:center;margin:0 0 8pt;line-height:1.2}h2{font-size:13pt;margin:10pt 0 4pt;text-align:left}td,th{padding:2pt 14pt;text-align:left}ul{margin:4pt 0;padding-left:14pt}`;
const page = (css, body) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>t</title><style>@page{size:A4;margin:14mm 18mm}${base}${css}</style>${body}`;

const TREE = `<p>As árvores organizam os dados em níveis, e cada nível reduz pela metade o que ainda falta procurar. Por isso a busca em uma árvore equilibrada continua rápida mesmo quando o conjunto cresce muito, desde que as inserções mantenham o equilíbrio entre os dois lados de cada nó interno.</p>`;
const LONG = Array.from({ length: 45 }, (_, k) => `${'    '.repeat(k % 4)}linha_${k} = calcula(${k}, 'valor')`).join('\n');
// Livro técnico: código, diagrama vetorial, notas, citação, links e índices.
const tecnico = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>t</title><style>
@page{size:170mm 240mm;margin:18mm 20mm;@bottom-center{content:counter(page);font-size:8pt}}
body{font:10.5pt/1.4 "Liberation Serif",serif;margin:0}p{margin:0 0 6pt;text-align:justify}
.n{font-size:13pt;color:#777;margin:20pt 0 2pt}.h1{font-size:24pt;line-height:1.15;margin:0 0 16pt;font-weight:bold}h2{font-size:15pt;margin:14pt 0 5pt}h3{font-size:10.5pt;margin:10pt 0 3pt}
pre{font:8.5pt/1.25 "Liberation Mono",monospace;background:#f3f3f3;padding:6pt;margin:6pt 0}code{font:9.5pt "Liberation Mono",monospace}
blockquote{margin:8pt 24pt}.cap{font-size:9pt;text-align:center;margin:4pt 0 10pt}.fn{font-size:8pt;margin-top:6pt}ul,ol{margin:4pt 0;padding-left:18pt}td,th{padding:2pt 14pt;text-align:left;border-bottom:.5pt solid #999}sup,sub{font-size:7pt}.ch{break-before:page}</style><div class="n">Capítulo 1</div><div class="h1">Fundamentos de estruturas de dados</div>
<p>Uma lista ligada guarda cada elemento em um nó, e cada nó aponta para o próximo da sequência.<sup>1</sup> A função <code>insere()</code> custa O(n<sup>2</sup>) no pior caso, e a água é H<sub>2</sub>O. Veja o <a href="https://example.com/guia">guia do projeto</a> para detalhes ou pule para o <a href="#cap2">segundo capítulo</a>.</p>
<h2>1.1 Implementação em Python</h2><p>O código a seguir cria a classe e percorre todos os nós, um de cada vez, até o fim da lista:</p>
<pre>class No:
    def __init__(self, valor):
        self.valor = valor      # conteúdo
        self.prox = None

def percorre(no):
    while no:
        if no.valor &gt; 10:
            print(no.valor)
        no = no.prox</pre><p class="cap">Listagem 1.1: percorrendo a lista ligada</p>
<blockquote><p>Programas devem ser escritos para que pessoas os leiam e, apenas de forma secundária, para que máquinas os executem com a rapidez necessária.</p></blockquote>
<p>Depois da citação, o texto normal volta a ocupar a largura inteira da coluna, como se espera de um livro técnico bem composto.</p>
<ul><li>Primeiro item, curto<ul><li>Subitem com recuo maior</li></ul></li><li>Segundo item da mesma lista</li></ul><h3>Um subtítulo em negrito</h3><p>Texto depois do subtítulo, com algumas palavras a mais para formar um parágrafo de verdade.</p>
<div class="fn">1. Esta é uma nota de rodapé, em letra pequena, no fim da página.</div>
<div class="ch"><h2>1.2 Um diagrama vetorial</h2><p>O desenho abaixo é feito de linhas e caixas, sem nenhuma imagem embutida no arquivo, e precisa continuar visível.</p>
<svg width="380" height="150" viewBox="0 0 380 150" style="display:block;margin:auto"><g fill="#dbe7f5" stroke="#1d4e89"><rect x="10" y="50" width="90" height="46" rx="8"/><rect x="145" y="50" width="90" height="46" rx="8"/><rect x="280" y="50" width="90" height="46" rx="8"/><path d="M100 73H145M235 73H280M55 50C55 5 325 5 325 50" fill="none"/><circle cx="190" cy="125" r="14"/></g><g font-size="13" font-family="Liberation Sans"><text x="38" y="77">Nó A</text><text x="173" y="77">Nó B</text><text x="308" y="77">Nó C</text></g></svg>
<p class="cap">Figura 1.1: três nós ligados em sequência</p>
<p>A tabela resume os custos de cada operação e deve aparecer inteira, com as colunas alinhadas.</p><table><tr><th>Operação</th><th>Lista</th><th>Vetor</th></tr><tr><td>Acesso</td><td>O(n)</td><td>O(1)</td></tr><tr><td>Inserção</td><td>O(1)</td><td>O(n)</td></tr></table>
${TREE.repeat(9)}</div>
<div class="ch" id="cap2"><div class="n">Capítulo 2</div><div class="h1">Árvores e buscas</div>${TREE.repeat(9)}<h2>2.1 Seção final</h2>${TREE.repeat(9)}<pre>${LONG}</pre>${TREE.repeat(9)}</div></html>`;

const docs = {
  tecnico,
  colunas: page(`.c{columns:2;column-gap:16pt}ul{list-style-type:'•  '}@page{@top-left{content:"Revista Brasileira de Leitura, vol. 12";font-size:8pt}@bottom-center{content:counter(page);font-size:8pt}}`, `<div class="c"><h1 style="column-span:all">Conforto visual na leitura de documentos digitais</h1>
   <h2>1. Introdução</h2>${paras(8)}<h2>2. Método</h2>${paras(12)}
   <h2>3. Resultados</h2>${paras(4)}<ul><li>Letra maior e linhas mais curtas;</li><li>Mais espaço entre as linhas, sobretudo para quem perde o lugar durante a leitura;</li><li>Fundo colorido.</li></ul>${paras(14)}<h2>4. Conclusão</h2>${paras(6)}</div>`),
  relatorio: page('p{margin:0 0 8pt;text-indent:0}body{font-size:11pt}', `<h1>Relatório de acessibilidade</h1><p>Este relatório traz um <b>resumo importante</b> e uma <i>observação</i> sobre leitura.</p>${paras(3)}
   <h2>Medidas</h2><table><tr><th>Tamanho</th><th>Palavras por minuto</th><th>Erros</th></tr><tr><td>10 pt</td><td>142</td><td>9</td></tr><tr><td>14 pt</td><td>188</td><td>4</td></tr><tr><td>18 pt</td><td>201</td><td>2</td></tr></table>
   <h2>Figura</h2><img style="width:100mm" src="IMG"><p>Depois da figura o texto continua normalmente.</p>${paras(8)}`),
};
// A imagem precisa ser bitmap para virar um objeto de imagem no PDF.
const chrome = (args) => execFileSync('google-chrome', ['--headless=new', '--disable-gpu', `--user-data-dir=${dir}/profile`, ...args], { stdio: 'ignore' });
writeFileSync(join(dir, 'img.html'), `<style>body{margin:0}</style>${img}`);
chrome([`--screenshot=${dir}/img.png`, '--window-size=600,300', `file://${dir}/img.html`]);
for (const [name, html] of Object.entries(docs)) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  writeFileSync(join(dir, `${name}.html`), html.replace('IMG', `file://${dir}/img.png`));
  chrome(['--no-pdf-header-footer', `--print-to-pdf=${resolve('test/pdfs', name + '.pdf')}`, `file://${dir}/${name}.html`]);
}
