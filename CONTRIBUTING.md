# Contributing to Wellread

Thank you for helping make digital reading better. Bug reports, ideas, design feedback, accessibility findings and code are all welcome.

## Before you start

- **Found a security problem?** Follow [SECURITY.md](SECURITY.md) instead of opening an issue.
- **Found a bug?** Open an issue with the steps to reproduce it, your browser and your system. If a PDF triggers it, describe the file. Attach it only if you have the right to share it.
- **Have an idea?** Open a feature request first, so we can agree on the shape before you write code.
- **Small fix?** Send the pull request directly.

## Local setup

You need Node.js 22.13 or newer. Run `npm install` once, then:

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server. It has its own empty library |
| `npm start` | Production build at http://localhost:4173 |
| `npm run build` | Production build in `dist/` |
| `npm test` | Unit tests |
| `npm run test:e2e` | Browser tests: network, offline, storage, backup and the immersive room |
| `npm run audit` | Known problems in dependencies |
| `npm run brand` | Rebuilds icons and wordmarks from `src/brand.js` |

The browser tests need Google Chrome and `npx playwright install firefox webkit`. To run them on Chrome only, use `npm run test:e2e -- --project=chrome`. `npm run brand` also needs Google Chrome.

## How the code is organised

Wellread is plain JavaScript modules, CSS and IndexedDB, bundled with Vite. There is no UI framework. [Architecture](docs/architecture.md) describes each file and the main decisions.

- **Calculations live apart from the screen.** Files such as `rows.js`, `catalog.js`, `flow.js`, `cloth.js` and `names.js` have no DOM code and are covered by tests. Put new logic there when you can.
- **Styles use tokens.** Colours, type, spacing and motion come from `src/styles/tokens.css`. Avoid loose colours in components.
- **Interface text is in Brazilian Portuguese**, in sentence case and plain words. There is no translation system yet.
- **Brand details live in `src/brand.js`.** After changing the mark or the palette, run `npm run brand`.

## Please keep in mind

- **Readers' data comes first.** Books, notes, bookmarks and progress live only in the reader's browser. The databases and settings keys still carry the project's former name (`clareia…`). Do not rename them: existing libraries would appear empty.
- **The original PDF is never changed.**
- **Nothing leaves the device.** Do not add analytics, remote fonts, backend services or network calls. `npm run test:e2e` fails if any request leaves the app.
- **Database changes need a new step.** Add it to the end of `STEPS` in `src/db.js`, and never edit a published one.
- **Backups can come from anyone.** If you store a new field, add it with its format to `src/safe.js`, or restoring a backup will drop it.
- **Accessibility is part of the feature.** Check the keyboard, visible focus, reduced motion, and the Suave, Claro and Escuro themes.
- **New dependencies need a good reason.** Discuss them in an issue first.

## Commit messages

Follow [Conventional Commits](https://www.conventionalcommits.org), in English: `feat(reader): add page ruler`.

- **Types:** `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `chore` and `ci`.
- **Scopes:** `app`, `storage`, `pdf`, `library`, `room`, `reader`, `backup` and `offline`. Leave the scope out when none fits.

## Pull requests

1. Keep each one focused on a single change.
2. Run `npm test` and `npm run build`. If you touched storage, importing, offline use or the immersive room, run `npm run test:e2e` too.
3. Add or update tests for calculations you change.
4. Say what you checked by hand. Include before and after screenshots for visual changes.

By contributing, you agree that your work is released under the [MIT License](LICENSE).
