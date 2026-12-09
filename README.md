# Sổ Nhà

A small family income and expense tracker for two people (a married couple), built as an
installable web app (PWA) that works on **iPhone and Android**. It is free to run and needs no App
Store account.

> **Status: phase 0 (foundation) done.** The app shell, theme system, PWA setup, database schema and
> deploy setup are built and tested. The money features (adding transactions, budgets, recurring
> items, reports) are being built phase by phase, see [`docs/ROADMAP.md`](docs/ROADMAP.md).

## What the app is for

Sổ Nhà is for one household of two people who want one shared ledger on their phones:

- Add an expense or income in a few seconds (amount, category, date, note), and see who entered it.
- See the month at a glance: income, expense, balance, and a list grouped by day.
- Set a **monthly budget** per category and for the whole household, and get warned before going over.
- Add **recurring** items (rent, internet, salary) that appear on their own.
- See **reports**: spending by category, income vs expense by month, and a multi-month trend.
- Both phones see the same data, and the app keeps working **offline**, syncing when the network is back.
- Pick a **colour theme**: 6 presets, light, dark or automatic, or your own accent colour.

All amounts are whole Vietnamese dong (VND) and the interface is in Vietnamese.

## What works today

| Area | State |
| ---- | ----- |
| App shell: bottom tab bar, safe areas, back-button handling | Done |
| Theme system: 6 presets, light/dark/auto, custom accent, saved, no flash on start | Done |
| Installable PWA (iPhone and Android), offline after first visit, update prompt | Done |
| Database schema, row-level security, invites for the spouse (51 tests) | Done, not yet connected to the app |
| Cloudflare Pages deploy setup and CI | Done, not yet deployed |
| Add / edit / delete transactions, categories, month list | Next (phase 1) |
| Login and sync between two phones | Phase 2 |
| Budgets, recurring items, reports | Phases 3 to 5 |

## Technology

| Layer | Choice | Why |
| ----- | ------ | --- |
| UI framework | [Vue 3](https://vuejs.org) with TypeScript | Familiar to the author, small, fast |
| Components | [Vant 4](https://vant-ui.github.io) (mobile UI kit) | Touch-friendly building blocks |
| Styling | SCSS with CSS custom properties (design tokens) | Instant theme switching, no styles inside components |
| State and routing | Pinia, Vue Router | Standard for Vue 3 |
| Build | [Vite](https://vite.dev) | Fast dev server and production build |
| PWA | `vite-plugin-pwa` (Workbox service worker) | Install to the home screen, offline, updates |
| Charts | Hand-built inline SVG | Follows the theme variables, easy to make accessible |
| Backend | [Supabase](https://supabase.com) (Postgres, Auth, Realtime), free tier | Shared data and sync for two people |
| Hosting | [Cloudflare Pages](https://pages.cloudflare.com), free tier | Free HTTPS hosting, deploys from GitHub |
| Tests | Vitest, Vue Test Utils, PGlite (Postgres in-process for the database tests) | Fast tests, no external services |
| Quality | Biome (lint and format), `vue-tsc` (types), GitHub Actions CI | Keep `main` green |

Money is stored as an **integer number of dong** (no decimals), deletes are **soft deletes** so every
device learns about them, and rows get client-made UUIDs so the app can work offline.

## Install on your phone

You need the deployed web address first (see [`docs/DEPLOY.md`](docs/DEPLOY.md)).

- **iPhone (Safari):** open the address, tap the Share button, then **Thêm vào Màn hình chính**.
- **Android (Chrome):** open the address, then tap **Cài đặt ứng dụng** (or the browser menu, then
  **Install app**).

The app then opens full screen like a normal app and works offline.

## Run it locally

You need Node 20.19 or newer (24 recommended) and [pnpm](https://pnpm.io).

```bash
pnpm install
cp .env.example .env.local     # optional: the app runs without Supabase for now
pnpm dev                       # http://localhost:5173
```

Other commands:

```bash
pnpm lint          # Biome
pnpm typecheck     # vue-tsc
pnpm test          # unit tests and database tests
pnpm build         # type-check, then production build into dist/
pnpm preview       # serve the production build locally
pnpm contrast      # check the colour themes against the WCAG AA contrast rules
pnpm icons         # regenerate the PWA icons from public/icon.svg
```

`.env.local` takes two values, both found in your Supabase project settings. Use the public
**anon** key only, never the service-role key:

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

## Project layout

```
src/
  theme/         theme engine: presets, colour maths, store, saved settings
  router/        routes and the tab bar definition
  composables/   install prompt, back-button handling, focus and keyboard helpers
  components/    shared components (tab bar, sheets, swatches, toasts)
  views/         one file per screen
  styles/        all SCSS: tokens, Vant bridge, one partial per component
  lib/           Supabase client (the app also runs without it)
  types/         database types
public/          icons, manifest assets, Cloudflare Pages _headers and _redirects
supabase/        database migrations, an optional signup lock, and the database tests
design/          the clickable UI prototype, screenshots and the contrast checker
docs/            roadmap, design, database and deploy guides
```

## Documentation

- [`docs/ROADMAP.md`](docs/ROADMAP.md): the phases and what is decided.
- [`docs/DESIGN.md`](docs/DESIGN.md): design principles, tokens, themes, platform notes, owner decisions.
- [`docs/DATABASE.md`](docs/DATABASE.md): schema, security model, and setting up Supabase.
- [`docs/DEPLOY.md`](docs/DEPLOY.md): deploying to Cloudflare Pages and checking the install on a phone.
- `design/prototype/index.html` (serve `design/prototype` and open `#/index`): the clickable design.

## Privacy and safety

This repository is public, so it holds **code only**. Your real data lives in your Supabase project,
and the security of that data is enforced by row-level security rules in the database (tested in
`supabase/tests`). Never commit a `.env` file or a Supabase service-role key. After you and your
spouse have both signed up, turn off new sign-ups in Supabase (see `docs/DATABASE.md`).

## Not covered

The app is not on the App Store. It has not been tested on real iPhone and Android devices yet, and
real-world sync and offline behaviour will be checked in phases 2 and 6. There is no bank import and
no multi-currency support.
