<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/wellread-dark.png">
    <img src="docs/brand/wellread-light.png" width="420" alt="wellread. A better way to read.">
  </picture>
</p>

<p align="center">
  A personal library for your PDFs that opens them as books.<br>
  It runs in your browser, and your files stay on your device.
</p>

<p align="center">
  <a href="https://github.com/brun0santos/wellread/actions/workflows/ci.yml"><img src="https://github.com/brun0santos/wellread/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-776950" alt="License: MIT"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/contributions-welcome-776950" alt="Contributions welcome"></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#using-wellread">Using Wellread</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <img src="docs/screenshots/room-morning.webp" width="960" alt="A Wellread library on two wooden shelves in morning light, with a button to continue reading">
</p>

## What is Wellread?

Wellread is a free, open-source PDF reader for people who read for hours and whose eyes get tired. It keeps your PDFs on a shelf, remembers where you stopped, and opens each one as a book, with turning pages, warm light and room for notes.

It is a web app with no server behind it. Your books are stored by your own browser, so there is no account to create and nothing to upload. After the first visit it also works offline.

The interface is in Brazilian Portuguese.

## Features

<table>
<tr>
<td width="50%" valign="middle">

### A library that feels like one

Six views: shelves, grid, list, gallery, spines and an immersive 3D room. Group, sort, filter and search your books, and pick up where you stopped.

</td>
<td width="50%"><img src="docs/screenshots/library.webp" alt="Fifty books standing on shelves in spine view"></td>
</tr>
<tr>
<td width="50%" valign="middle">

### A room of your own

Choose from five rooms, three kinds of shelf and the objects beside your books. The light and shadows follow the room you pick.

</td>
<td width="50%"><img src="docs/screenshots/room.webp" alt="The immersive room The Study, with three shelves lit by a small table lamp"></td>
</tr>
<tr>
<td width="50%" valign="middle">

### Reading as an open book

Turn the pages of the original PDF, or switch to reflowed text and choose the typeface, size, spacing and line width. Hide the controls when you want only the book.

</td>
<td width="50%"><img src="docs/screenshots/reader.webp" alt="Dom Casmurro open as a book, with pens and page controls below"></td>
</tr>
<tr>
<td width="50%" valign="middle">

### Notes that stay with the book

Write with a pen or pencil, highlight in four colours, add notes and bookmark pages. The original PDF is never changed.

</td>
<td width="50%"><img src="docs/screenshots/notes.webp" alt="A highlighted sentence, an underline in ink and a bookmark ribbon on an open book"></td>
</tr>
<tr>
<td width="50%" valign="middle">

### Light that suits your eyes

Set the brightness and warmth of the page. Pick a theme, a paper colour or high contrast, and ask for a reminder to take breaks.

</td>
<td width="50%"><img src="docs/screenshots/light.webp" alt="The Light panel beside a book on warm paper"></td>
</tr>
</table>

Wellread also:

- **Reads aloud**, using only voices installed on your device.
- **Works offline** after the first visit, and can be installed as an app.
- **Works from the keyboard.** See the [shortcuts](#keyboard-shortcuts).
- **Backs up your library** to an ordinary ZIP file that you can open without Wellread.

## Getting started

### Run it on your computer

1. Install [Node.js](https://nodejs.org) 22.19 or newer. Run `node --version` to check which one you have.
2. Download the project and install its dependencies:

   ```sh
   git clone https://github.com/brun0santos/wellread.git
   cd wellread
   npm install
   ```

3. Start Wellread:

   ```sh
   npm start
   ```

It builds the app and opens http://localhost:4173 in your browser. Press `Ctrl`+`C` in the terminal to stop it. Next time, you only need `npm start`.

No PDF at hand? Choose **Explorar biblioteca de demonstração** on the first screen. It opens six public-domain books in a separate library, and leaving it does not change yours.

> [!IMPORTANT]
> The browser stores your library for this exact address. If you clear the site data or change the port, the library will look empty. [Make backups](docs/privacy.md#backups).

Browsers that support it can also install Wellread from that page as an app.

### Update it

```sh
git pull
npm install
npm start
```

Your library stays in the browser and is not touched by an update.

### If something goes wrong

| Problem | What to do |
| --- | --- |
| `npm install` warns about the engine, or the build fails at once | Update Node.js to 22.19 or newer |
| It opens at another address, such as http://localhost:4174 | Port 4173 is in use. Stop the other program and run `npm start` again, or your library will look empty |
| The page still shows the previous version | Choose **Atualizar** in the message that appears. Your library stays as it is |

### Change the code, or publish it

To work on the code, use `npm run dev`. See [Development](#development). To put your own copy online, see [Publishing your own copy](#publishing-your-own-copy).

## Using Wellread

1. **Add a book.** Choose **Adicionar PDF**, or drop a file on the page. **Adicionar pasta** adds a whole folder.
2. **Arrange the library.** Pick a view at the top right, then group or sort your books.
3. **Read.** Open a book and turn pages with the arrow keys. Press `T` to switch to reflowed text and `F` to hide the controls.
4. **Mark what matters.** Take a pen or highlighter from the tray, or press `M` to bookmark the page.
5. **Adjust the light.** The lamp button opens brightness, warmth and break reminders.

The arrow beside **Adicionar PDF** offers three ways to open a file:

| Option | What happens |
| --- | --- |
| **Guardar na biblioteca** | Keeps a copy in the browser |
| **Vincular arquivo local** | Reads the original file where it is, without copying it (Chrome and Edge) |
| **Sessão privada** | Opens the PDF and saves nothing |

### Keyboard shortcuts

<details>
<summary>Show every shortcut</summary>

**Library**

| Key | Action |
| --- | --- |
| `/` | Search |
| Arrow keys, `Home`, `End` | Move between books |
| `Page Up`, `Page Down` | Move ten books at a time (gallery) |
| `Esc` | Leave selection, or put a spine back on the shelf |

**Reader**

| Key | Action |
| --- | --- |
| `→`, `Page Down`, `Space` | Next page |
| `←`, `Page Up`, `Shift`+`Space` | Previous page |
| `Home`, `End` | Start or end of the book |
| `/` | Search in the text |
| `M` | Bookmark the page |
| `T` | Switch between the book and reflowed text |
| `F` | Immersive reading |
| `F11` | Full screen |
| `O` | Read aloud |
| `+`, `-` | Zoom, or text size in reflowed text |
| `Ctrl`+`Z`, `Ctrl`+`Shift`+`Z` | Undo, redo |
| `Esc` | Close what is open, or put the tool down |

Only in the book view:

| Key | Action |
| --- | --- |
| `1`, `2` | Pen, pencil |
| `3`, `4` | Highlighter in yellow, in pink |
| `5` | Eraser |
| `L` | Magnifying lens |
| `0` | Fit the page to the window |

Only in reflowed text:

| Key | Action |
| --- | --- |
| `N` | Add a note to the current paragraph |

</details>

## Privacy

**Your books. Your device. Your privacy.**

- PDFs, notes and reading progress are stored in your browser and never uploaded.
- There is no account, analytics or tracking.
- A strict security policy blocks connections to any other site, and the automated tests check it.

There is no sync between devices, and Wellread does not encrypt its data. [Privacy and storage](docs/privacy.md) explains what is stored, where, and what is not protected.

## Browser support

| | Chrome, Edge | Firefox | Safari |
| --- | --- | --- | --- |
| Library, reading, backup, private session | Yes | Yes | Yes |
| Link to a local file | Yes | No | No |
| Offline | Yes | Yes | Expected, not tested |

The browser tests cover Chrome and Playwright's builds of Firefox and WebKit. They do not cover Safari itself or phones.

## How it works

```mermaid
flowchart LR
  pdf[Your PDF] --> check[Check and identify]
  check --> files[(PDF files<br>OPFS)]
  check --> text[Extract text]
  text --> data[(Text, notes, progress<br>IndexedDB)]
  files --> book[Open book<br>PDF.js]
  data --> flow[Reflowed text]
  data --> library[Library and<br>immersive room]
```

Everything in this diagram happens inside the browser. The site only delivers the app's own files.

Wellread is plain JavaScript and CSS, with no UI framework:

| Part | Built with |
| --- | --- |
| Drawing and reading PDFs | [PDF.js](https://mozilla.github.io/pdf.js/) |
| Immersive room | [three.js](https://threejs.org), downloaded only when you use it |
| Storage | OPFS, IndexedDB and localStorage |
| Bundling | [Vite](https://vite.dev) |
| Tests | Node.js test runner and [Playwright](https://playwright.dev) |

```text
src/          the app: library, reader, storage
  room/       the immersive 3D room
  styles/     design tokens and styles
public/       icons, manifest and files served as they are
scripts/      build helpers and the service worker
test/         unit tests, and browser tests in e2e/
docs/         guides
```

## Documentation

| Guide | What it covers |
| --- | --- |
| [Privacy and storage](docs/privacy.md) | Where your data lives, backups, security and its limits |
| [Architecture](docs/architecture.md) | Code map and the reasons behind the main decisions |

## Development

```sh
npm run dev       # development server, with its own empty library
npm test          # unit tests
npm run test:e2e  # browser tests
npm run build     # production build in dist/
```

[CONTRIBUTING.md](CONTRIBUTING.md) lists every command, what the browser tests need and how the code is organised.

## Publishing your own copy

Wellread is a static site. It needs no functions, database or environment variables.

- **Cloudflare Workers:** `wrangler.jsonc` publishes `dist/` as [static assets](https://developers.cloudflare.com/workers/static-assets/), without any Worker code. Change `name` and `routes` to your own, then:
  - From your computer: `npx wrangler login` once, then `npm run deploy`. `npm run deploy:check` validates everything without publishing, and `npm run start:cloudflare` runs the build in Cloudflare's local runtime.
  - From GitHub, with Workers Builds: build command `npm run build`, deploy command `npx wrangler deploy`, and `npx wrangler preview` for the other branches.
  - In the settings of the domain, turn off Web Analytics, Network Error Logging, Rocket Loader and Email Address Obfuscation. They add scripts to the page or make the browser send reports.
- **Vercel:** import the repository. `vercel.json` already sets the build, the output folder and the security headers. Leave Web Analytics and Speed Insights off, because the security policy would block them.
- **Other hosts:** run `npm ci` and `npm run build`, then serve `dist/` over HTTPS from the root of a domain. Copy the headers in `vercel.json` to your host, including `Cache-Control: no-cache` for `/sw.js`.

Each address has its own library. If you change the domain, readers need a [backup](docs/privacy.md#backups) from the old one.

To make the app link to your own repository, set `VITE_REPOSITORY` to its address when building.

## Questions

<details>
<summary><b>My library is empty. Where did my books go?</b></summary>

Each address has its own library, so check that you are using the same browser, profile, domain and port as before. If the site data was cleared, restore a backup in Settings, under Privacy & Storage.
</details>

<details>
<summary><b>Can I read the same library on two devices?</b></summary>

There is no sync. You can make a backup on one device and restore it on the other.
</details>

<details>
<summary><b>Does it work with scanned PDFs?</b></summary>

You can read them as a book. Reflowed text, search and reading aloud need a PDF with real text, because Wellread does not recognise text in images yet.
</details>

<details>
<summary><b>Do I need a powerful computer for the 3D room?</b></summary>

No. It lowers its own quality when motion stutters, and the gallery takes its place when the browser has no WebGL. The other views do not download the 3D engine.
</details>

## Roadmap

Ideas under consideration, not promises:

- Interface translations
- Text recognition for scanned PDFs
- Testing on Safari and touch devices

Have another one? [Request a feature](https://github.com/brun0santos/wellread/issues/new?template=feature_request.yml).

## Contributing

Bug reports, ideas, design feedback, accessibility findings and code are all welcome.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) before your first pull request.
- [Report a bug](https://github.com/brun0santos/wellread/issues/new?template=bug_report.yml) with the steps to reproduce it.
- For security problems, follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## License

Wellread is released under the [MIT License](LICENSE).

It includes work with its own licenses: PDF.js (Apache 2.0) and the fonts, character maps and decoders that come with it, three.js (MIT), and the typefaces Literata, Newsreader, Atkinson Hyperlegible Next, Lexend and OpenDyslexic (SIL Open Font License 1.1). The build copies their license texts to `licenses/`.
