# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Personal portfolio/CV website with financial calculators, document tools, and games. Built with React 18 + TypeScript + Mantine 8 UI library, bundled with Vite, deployed to GitHub Pages.

## Commands

```bash
yarn dev              # Start dev server
yarn build            # Type-check (tsc), build (vite build), then give the release its own folder (scripts/release.mjs)
yarn test             # Run Jest tests (uses --experimental-vm-modules)
node --test scripts/*.test.mjs scripts/data/*.test.mjs  # Test the WASM tools, storage and data
yarn lint             # ESLint with zero warnings allowed
yarn lint:fix         # ESLint with auto-fix
yarn format           # Prettier format src files
yarn format:check     # Prettier check only
yarn type-check       # TypeScript check without emitting
yarn clean:all        # Organize imports + lint fix + format
```

## Architecture

**Routing:** React Router v7 with `HashRouter` (required for GitHub Pages — do not switch to BrowserRouter). Routes defined in `src/App.tsx`. Tool/calculator pages are wrapped in `ToolWrapper` which provides consistent layout with breadcrumbs.

**State management:**
- `public/site/store.js` keeps what people enter in the static pages
- `useLocalStorage` hook (in `src/hooks/`) with cross-tab sync for persistence
- XState v5 state machines for the Akotchi pet game (`src/games/akotchi/machine.ts`)
- `ThemeContext` (`src/context/`) for light/dark theme with OS preference detection

**Styling:** Mantine component library with theme configuration in `src/theme.ts`. Custom CSS in `src/styles/` (animations, theme overrides, mobile). Uses Mantine CSS variables (e.g., `var(--mantine-color-blue-6)`), not raw colors.

**Key directories:**
- `public/*.html` — Front page, calculators and PDF tool: plain HTML with no build step. Their scripts, styles and data are in `public/site/`
- `scripts/release.mjs` — Copies `site/` to `site-<contents>/` in the build and points the pages to it, so a browser never mixes files of two releases. Folders of the last 7 days stay online. Load files with relative imports or `import.meta.url`, never a fixed `/site/` address
- `public/share/` — Link previews for social networks, written by `node scripts/share-pages.mjs`
- `public/sitemap.xml`, `public/llms.txt`, `public/llms-full.txt` — Written from the pages by `node scripts/seo.mjs`; a test fails when they are out of date
- `public/site/analytics.js` — Google Analytics and its consent banner. Never send it anything a visitor typed
- `agents/lithuania.mjs` — A [skillz](https://github.com/Algiras/skillz) tool that gives an AI the Lithuanian formulas; register it with `SKILLZ_SITE` set to the path of `public/site`
- `blood/` — Blood source of the WASM modules; `sh blood/build.sh` checks, tests and builds them
- `scripts/data/` — Fetches ECB and Eurostat figures (weekly in `refresh-data.yml`)
- `public/site/data/lithuania.json` — Lithuanian tax rates and fees, updated by hand each January from the official pages linked in `lithuania.html`
- `blood/finance/sums.blood` — The smaller sums behind every page, named by `public/site/sums.js`. Put new sums in Blood; JavaScript only reads forms, words results, rounds and draws
- `blood/finance/lithuania.blood` — The Lithuanian rules. `public/site/lithuania-rules.js` only names what goes in and out. After adding an amount, list it in `public/site/amounts.js`, run `node scripts/amounts.mjs` and rebuild
- `blood/documents/contract.blood` — Reads Markdown and lays out contracts for `contract.html`. The preview and the PDF come from the same layout. Samples are in `public/site/contracts/`, in Lithuanian and English with the same clauses; their legal notes cite the Civil Code
- `blood/documents/schedule.blood` — Draws the payment schedule PDF of `loans.html`
- `classic.html` — Entry of the React app. `public/site/old-links.js` sends old `/#/…` links to it
- `src/components/Moved.tsx` — Old addresses that now open a page in `public/`
- `src/games/akotchi/` — Tamagotchi-like pet game with XState machine
- `src/components/documents/` — Document tools (Markdown to PDF)
- `src/hooks/` — Custom hooks including `useLocalStorage`, `useCalculatorPersistence`
- `src/lib/` — Utility libraries

## Tech Stack Details

- **Package manager:** Yarn 3.6.4 (use `yarn` not `npm`)
- **Path alias:** `src/*` maps to `./src/*` (configured in tsconfig.json)
- **TypeScript:** Strict mode with `noUnusedLocals` and `noUnusedParameters` enabled
- **Icons:** Lucide React
- **Error tracking:** Sentry (conditional on `SENTRY_AUTH_TOKEN` env var)
- **Analytics:** Google Analytics 4 via react-ga4 with consent management

## Deployment

GitHub Actions CI/CD (`.github/workflows/deploy.yml`): tests on Node 18.x/20.x, deploys to GitHub Pages on push to main. Vite is configured with relative base path (`./`) for GitHub Pages compatibility.
