# Architecture

Wellread is plain JavaScript modules, CSS and browser storage, bundled with Vite. There is no UI framework and no backend. Comments in the code are in Portuguese.

## Code map

Files marked "no DOM" hold only calculations, and most are covered by unit tests.

### App

| File | Role |
| --- | --- |
| `index.html`, `public/theme.js` | The page, and the theme applied before the first paint |
| `src/main.js` | Startup, importing and moving between library and reader |
| `src/ui.js` | Element creation, icons, menus and messages |
| `src/brand.js`, `src/about.js` | Name, texts, symbol, palette and repository address in one place, and the About window |
| `src/settings.js`, `src/prefs.js` | Appearance preferences, and the rules that check every stored preference (no DOM) |
| `src/offline.js`, `scripts/sw.js` | Offline use and app updates |

### PDF and text

| File | Role |
| --- | --- |
| `src/pdf.js` | Bridge to PDF.js |
| `src/extract.js` | Turns PDF geometry into headings, paragraphs, lists, code, quotes, links and footnotes. Tables, equations and drawings become images |
| `src/blocks.worker.js` | Runs the extraction off the main thread, so importing does not freeze the page |
| `src/format.js` | Version of the extracted text. Raise it when extraction improves, and stored books are processed again |
| `src/remap.js` | Finds notes and the reading position again when the extraction changes |
| `src/geometry.js` | Links each letter of the text to its place on the page |
| `src/names.js` | Title, subtitle, author, publisher and year, from the PDF and the file name (no DOM). Corrections made by the reader are kept in `edited` and never replaced |

### Library

| File | Role |
| --- | --- |
| `src/library.js` | The library screen: current book, shelves, filters, search, sorting and selection |
| `src/catalog.js` | Progress, grouping, order, search, time left and dates (no DOM) |
| `src/rows.js` | Where each book goes, so that only the visible rows are drawn (no DOM) |
| `src/covers.js` | Covers and thumbnails, loaded when a book comes near the screen |
| `src/spines.js`, `src/cloth.js` | Spines, and their colours taken from the cover with enough contrast |
| `src/flow.js`, `src/gallery.js` | Gallery: the motion (no DOM), then gestures, keyboard and drawing |
| `src/volume.js`, `src/decor.js` | The book as an object, the passage from shelf to reader, and the vase |
| `src/room/` | The immersive room, described below |

### Reader

| File | Role |
| --- | --- |
| `src/reader.js` | The reading screen, notes, search and panels |
| `src/book.js` | The 3D book: sheets, zoom, lens and bookmark ribbons |
| `src/pages.js` | Reflowed text split into pages |
| `src/chrome.js` | The three immersion levels and full screen |
| `src/light.js`, `src/lamp.js` | Brightness, warmth and contrast, the Light panel and break reminders |
| `src/night.js`, `src/trim.js` | Dark paper, and trimmed margins |
| `src/ink.js`, `src/tools.js` | Pens and strokes |
| `src/marks.js` | Bookmarks |
| `src/speech.js` | Reading aloud |

### Storage and privacy

| File | Role |
| --- | --- |
| `src/place.js`, `src/demo.js` | Which library the page is in, the reader's or the demo; the demo books and their notes |
| `src/db.js` | Records, texts, notes and history in IndexedDB, with versions (`STEPS`) and the barrier for private sessions |
| `src/vault.js`, `src/vault.worker.js`, `src/bytes.js` | The PDFs: checked writes to OPFS, the IndexedDB fallback, linked files, duplicates and leftovers |
| `src/backup.js`, `src/zip.js` | Backup and restore in an ordinary ZIP, without loading the PDFs into memory |
| `src/safe.js` | Checks everything that comes from outside: metadata, links, files and backups |
| `src/privacy.js` | The Privacy & Storage window |

### Styles

`src/styles/tokens.css` defines colours, type, spacing, corners, shadow and motion. `data-theme` sets the surroundings (Suave, Claro or Escuro) and `data-tint` sets the paper. Components use only these variables, never a loose colour. The shelf, the spines and the wall behind them get their wood grain, cloth and plaster from three textures of the immersive room (`--grain`, `--weave` and `--plaster`), in grey, so the theme and the book still choose the colour. `base.css` has the shared controls, and each other file covers the part of the app it is named after.

### Scripts

| File | Role |
| --- | --- |
| `scripts/copy-assets.mjs` | Copies the PDF.js fonts, character maps and decoders to `public/pdfjs/`, and the licenses of the dependencies to `public/licenses/` |
| `scripts/make-brand.mjs` | Rebuilds `public/brand/` and `docs/brand/` from `src/brand.js` |
| `scripts/make-test-pdfs.mjs` | Rebuilds the PDFs in `test/pdfs/` |
| `scripts/matter.mjs` | Rebuilds the textures of the immersive room. Needs ffmpeg |

The symbol is also written in `index.html`, for the opening screen. A test fails if it stops matching `src/brand.js`.

## Storage decisions

- **No IndexedDB library.** `db.js` is already the abstraction, and versions and migrations fit in a few lines.
- **Preferences in localStorage.** The theme must be read before the first paint, and IndexedDB is asynchronous. Backups include the preferences.
- **Order of writes.** Importing writes the file first and then its records, in a single transaction. Removing does the opposite. An interruption leaves at most a loose file, which `tidyUp` collects. A Web Lock stops one tab from collecting what another is writing.
- **Restoring a backup.** `safe.js` rebuilds each record from a list of known fields, so a new stored field must be added there. A PDF is accepted only if its fingerprint is the book's id. The text comes in with `format: 0`: it is never shown, and only helps to find the notes again when the book opens and its text is extracted.
- **Demo library.** `?demo` in the address selects another set of databases, folder and preferences (`src/place.js`), so a demo page cannot reach the reader's books. `src/demo.js` downloads the books in `public/demo` on demand and imports them like any other PDF. They are not in the offline copy of the app. See [Demo books](#demo-books).
- **First book.** A single PDF added to an empty library goes to the shelf. Later ones open directly in the reader.
- **PDF passwords.** `main.js` keeps them in memory. They reach the record only if the reader asks to remember them; `locked` marks the book as protected.
- **Identity.** A book's id is the first 12 bytes of the SHA-256 of its content. The file name does not matter.
- **Bookmarks.** They live in `notes`, with `kind: 'mark'` and one id per book and page. Older ones (`docs.marks`) are converted when the book opens.
- **Private session.** Its ids start with `privada`, and `db.js` keeps everything that belongs to them in memory. No screen has to remember this.
- **Large PDFs.** Above 8 MB, PDF.js receives only the parts it asks for.
- **Security policy.** `vercel.json` is the source of all headers. `vite.config.js` repeats the policy in the page and in `npm start`, and writes `dist/_headers` for Cloudflare. That file is read by the host and never served, so it stays out of the offline list.
- **Missing files.** The host must answer 404, never the home page: the app's addresses come after the `#`, and HTML in the place of a script would break the offline copy.

### Names that must not change

The databases `clareia` and `clareia-capas` and the keys `clareia2` and `clareia-estante` carry the project's former name. They are the addresses of existing readers' books, notes and preferences. Renaming them would make those libraries look empty.

## The immersive room

The main bundle has `view.js` (caption, gestures, keyboard and the passage to the reader), `sketch.js` (the simple drawing shown before the 3D), `plan.js` (where each book goes, no DOM), `rooms.js` (rooms, shelves and preferences) and `panel.js`.

The rest is downloaded with three.js only when the room is used: `engine.js` (books, springs and automatic quality), `stage.js` (shelf, light, shadows and frames), `tome.js` (the book), `things.js` (the objects) and `matter.js` (the textures in `matter/`).

- **Why WebGL.** The gallery's 3D is CSS. It rotates faces, but has no light, shadows between objects or materials. The room needs all three.
- **Drawing on demand.** Nothing runs while the scene is still. When it stops, up to 40 frames (96 in high quality) sample points of the light and directions of the surroundings. Their average gives soft shadows, occlusion and smooth edges.
- **Never empty.** The caption and controls come first, then the picture of the last visit or a simple drawing of the shelf, then the 3D. The other views work while it loads and do not request it.
- **Picture of the shelf.** The last scene at rest is saved in `clareia-capas`. It is used only for the same collection, window size, room and chosen book, and removing a book deletes it. Raise `DRAWING` in `view.js` when the look of the room changes.
- **Cover colours.** Only highlights are compressed, in the final frame (`print`, in `stage.js`). Midtones stay close to the original.
- **Materials.** `tweak` (`matter.js`) adjusts the standard shader: warmer dark grain in the wood, faint stains on the wall, and lampshades that darken towards their edges. What is brighter than white spreads as a soft halo (`smear`, in `stage.js`).
- **Focus.** While the still scene is refined, each frame also looks from a different point of the lens (`LENS`), so only the plane of the spines is perfectly sharp. The low quality level skips this, the halo and the extra lamp light.
- **Brass.** Metal is almost only reflection, so the lamps get their own reflected surroundings (`mirror` in `stage.js`): the lit shade, the board, the wall and a dark room with a window. Turned parts carry darker recesses as vertex colours (`turned` in `things.js`).
- **Memory.** Only the visible section and its neighbours exist. The others' textures and geometry are discarded.
- **Automatic quality.** It starts at balanced or at the level saved on the last visit. It drops if motion stutters, and moves to high on the next visit if the graphics card has room to spare.
- **Without WebGL**, or if the graphics card fails, the gallery takes over and the reader's choice stays saved.
- **Security policy.** The room needs no exception. No file, script or texture comes from outside.

## Demo books

`node scripts/make-demo.mjs` rebuilds the PDFs in `public/demo` (2.8 MB). It needs Chrome and an internet connection.

| Book | Author | Edition | Source text |
| --- | --- | --- | --- |
| Dom Casmurro | Machado de Assis (1839–1908) | 1899 | [55752](https://www.gutenberg.org/ebooks/55752) |
| O Alienista | Machado de Assis (1839–1908) | 1882 | [57001](https://www.gutenberg.org/ebooks/57001) |
| O Mandarim | Eça de Queirós (1845–1900) | 1880 | [16384](https://www.gutenberg.org/ebooks/16384) |
| Cinco Minutos | José de Alencar (1829–1877) | 1894 | [44540](https://www.gutenberg.org/ebooks/44540) |
| Livro de Mágoas | Florbela Espanca (1894–1930) | 1919 | [17610](https://www.gutenberg.org/ebooks/17610) |
| Clepsidra | Camilo Pessanha (1867–1926) | 1920 | [22330](https://www.gutenberg.org/ebooks/22330) |

Every author died more than 70 years ago and every edition is from before 1931, so the works are in the public domain in Brazil, Portugal and the United States. The texts keep the spelling of those editions. The covers and the layout were made for this project and follow its MIT licence. The embedded typeface, Literata, uses the SIL Open Font License.
