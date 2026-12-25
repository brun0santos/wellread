// A marca, num lugar só: nome, textos, desenho, paleta e endereços do projeto.
// Trocou o desenho ou a paleta? `npm run brand` refaz os arquivos de public/ e docs/brand/.
export const NAME = 'Wellread';
export const WORDMARK = 'wellread'; // como o nome aparece desenhado, sempre em minúsculas
export const SLOGAN = 'A better way to read.';
export const DESCRIPTION = 'A thoughtfully designed personal library and immersive reading experience.';

/** Cores de referência, usadas nos arquivos da marca. Dentro do aplicativo valem os temas de tokens.css. */
export const PALETTE = { paper: '#e5ded1', ivory: '#f3ede2', oak: '#c2ab89', walnut: '#776950', ink: '#393329' };

/** O “w” é uma fileira de quatro livros encostados: dois grossos e dois finos, como os traços de uma letra serifada. Quadro de 32 por 32. */
export const MARK = {
  thick: 'M1.200 6.500H6.400L9.600 25.500H4.400zM16.400 6.500H21.600L24.800 25.500H19.600z',
  thin: 'M10.400 25.500H12.400L15.600 6.500H13.600zM25.600 25.500H27.600L30.800 6.500H28.800z',
};

/* ---------- projeto aberto ---------- */

/**
 * Endereço oficial do repositório. Vazio, todo acesso ao GitHub fica oculto.
 * Uma cópia do projeto pode definir o seu em VITE_REPOSITORY, sem mexer aqui.
 */
export const REPOSITORY = 'https://github.com/brun0santos/wellread';
/** Arquivo da licença na raiz do projeto. */
export const LICENSE = 'LICENSE';

/** Os destinos que já existem: { home, contribute, issue, feature, star, license? }. Sem repositório válido, null. */
export function projectLinks(address = REPOSITORY, license = LICENSE) {
  const home = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+?(?=\/?$|\.git$)/.exec((address || '').trim())?.[0];
  if (!home) return null;
  return {
    home, contribute: `${home}/blob/HEAD/CONTRIBUTING.md`,
    issue: `${home}/issues/new?template=bug_report.yml`, feature: `${home}/issues/new?template=feature_request.yml`,
    star: home, // a estrela fica no alto da própria página
    ...(license && { license: `${home}/blob/HEAD/${license}` }),
  };
}
