// Os cinco ambientes. Cada um é uma iluminação, uma matéria e uma composição, não uma cor de fundo.
// `ui`: tema dos textos sobre a cena; `paper`: a parede já iluminada, para o desenho simples que antecede o 3D. `key`: a luz principal (posição em relação ao centro do vão; `size`: tamanho da fonte, que dá a penumbra).
// `dome`: a luz do ambiente, que vem de todos os lados e desenha a oclusão entre os livros.
export const ROOMS = {
  study: {
    name: 'The Study', told: 'Parede escura, nogueira e um ponto de luz quente', ui: 'escuro', wood: 'walnut', paper: '#4a4640',
    wall: { color: '#7d7a74', bump: 0.6 }, swatch: ['#55514c', '#8a6f58', '#f1dcbd'],
    key: { color: '#f2ede8', power: 1.5, from: [8, 9, 10], size: 2.3 }, dome: { sky: '#d3def0', ground: '#c9b79f', power: 0.36 },
    lamp: 1, exposure: 1.2, vignette: 0.42, things: ['lamp', 'bookend'],
  },
  morning: {
    name: 'Morning Light', told: 'Madeira clara e o sol pela janela', ui: 'claro', wood: 'oak', paper: '#dcd9d2',
    wall: { color: '#e9e6df', bump: 0.6 }, swatch: ['#e6e3dc', '#c9b08c', '#fffaf0'],
    key: { color: '#fff6e9', power: 2.3, from: [10, 7, 13], size: 0.65, window: true }, dome: { sky: '#e9f0fb', ground: '#dedbd5', power: 1.25 },
    lamp: 0.3, exposure: 0.96, vignette: 0.08, things: ['plant', 'mug'],
  },
  midnight: {
    name: 'Midnight', told: 'Grafite e uma luz só', ui: 'escuro', wood: 'ebony', paper: '#35383c',
    wall: { color: '#555b63', bump: 0.5 }, swatch: ['#2b2e32', '#4a4541', '#efe0c8'],
    key: { color: '#fff6ec', power: 640, from: [1.8, 10, 10], size: 0.9, cone: 0.5 }, dome: { sky: '#c3d2ea', ground: '#a9a59f', power: 0.4 },
    lamp: 1, exposure: 1.02, vignette: 0.36, things: ['banker'],
  },
  archive: {
    name: 'The Archive', told: 'Cinza de pedra, luz de museu', ui: 'claro', wood: 'natural', paper: '#c3c2bb',
    wall: { color: '#d2d1cd', bump: 0.45 }, swatch: ['#c6c4bc', '#a08a6e', '#fffaf2'],
    key: { color: '#fffaf3', power: 2, from: [5, 12, 10], size: 2.8 }, dome: { sky: '#f7f8fa', ground: '#dad8d3', power: 1.35 },
    lamp: 0.35, exposure: 0.98, vignette: 0.1, things: ['glass', 'bookend'],
  },
  minimal: {
    name: 'Minimal', told: 'Só os livros', ui: 'claro', wood: 'plain', paper: '#e4e3e0',
    wall: { color: '#efeeeb', bump: 0.12 }, swatch: ['#ecebe8', '#e2e0dc', '#ffffff'],
    key: { color: '#fffdf9', power: 1.55, from: [5, 11, 13], size: 4.5 }, dome: { sky: '#fbfcff', ground: '#eae9e6', power: 1.5 },
    lamp: 0.3, exposure: 0.94, vignette: 0.05, things: [], bare: true,
  },
};
/** Como os livros são sustentados. Os nomes, como os dos ambientes, ficam no original. */
export const SHELVES = { floating: ['Floating Shelves', 'Tábuas presas à parede, sem moldura'], classic: ['Classic Bookshelf', 'Um móvel esguio, com laterais e tampo'], surface: ['Minimal Surface', 'Uma linha só, de ponta a ponta'] };
export const SURFACES = { auto: 'Do ambiente', walnut: 'Nogueira', natural: 'Madeira natural', oak: 'Carvalho claro', ebony: 'Madeira escura', stone: 'Pedra', plain: 'Lisa' };
export const THINGS = { lamp: 'Luminária de mesa', banker: 'Luminária de biblioteca', plant: 'Planta', glass: 'Ampulheta', mug: 'Xícara de café', bookend: 'Apoio para livros' };
export const QUALITY = { auto: 'Automática', low: 'Desempenho', balanced: 'Equilibrada', high: 'Alta' };
/** `things`: null segue o ambiente; uma lista é a escolha da pessoa. `gauge`: o nível que a qualidade automática encontrou neste aparelho. */
export const ROOM = { place: 'study', shelf: 'floating', light: 1, warmth: 0, shadow: 1, surface: 'auto', things: null, lit: true, motion: true, quality: 'auto', gauge: null };
export const thingsOf = (set) => (ROOMS[set.place].bare ? [] : set.things || ROOMS[set.place].things);

/** Preferências lidas do disco: o que não for reconhecido volta ao padrão. */
export function tidyRoom(saved) {
  const s = { ...ROOM, ...(saved && typeof saved === 'object' ? saved : {}) }, num = (k, a, b) => { if (!(s[k] >= a && s[k] <= b)) s[k] = ROOM[k]; };
  if (!Object.hasOwn(ROOMS, s.place)) s.place = ROOM.place;
  if (!Object.hasOwn(SHELVES, s.shelf)) s.shelf = ROOM.shelf;
  if (!['low', 'balanced', 'high'].includes(s.gauge)) s.gauge = null;
  if (!Object.hasOwn(SURFACES, s.surface)) s.surface = 'auto';
  if (!Object.hasOwn(QUALITY, s.quality)) s.quality = 'auto';
  num('light', 0.4, 1.6); num('warmth', -1, 1); num('shadow', 0, 1);
  s.things = Array.isArray(s.things) ? s.things.filter((t) => Object.hasOwn(THINGS, t)) : null;
  s.lit = s.lit !== false; s.motion = s.motion !== false;
  return s;
}
