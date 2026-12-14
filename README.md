<div align="center">
  <img src="public/icon.svg" alt="Sổ Nhà logo" width="120" height="120">

  <h1>SỔ NHÀ</h1>

  <p><b>One shared household ledger for two, installable on iPhone and Android.</b></p>

  <p>
    <a href="https://github.com/doanlan96/family-budget-app/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/doanlan96/family-budget-app/actions/workflows/ci.yml/badge.svg"></a>
    <img alt="PWA: iOS and Android" src="https://img.shields.io/badge/PWA-iOS_%7C_Android-0b6b86">
    <img alt="Offline first" src="https://img.shields.io/badge/offline-first-0b6b86">
    <img alt="Interface: Vietnamese" src="https://img.shields.io/badge/UI-Ti%E1%BA%BFng_Vi%E1%BB%87t-da251d">
  </p>

  <p>
    <a href="#features">Features</a> ·
    <a href="#built-with">Built with</a> ·
    <a href="#getting-started">Getting started</a> ·
    <a href="#documentation">Documentation</a>
  </p>

  <img src="design/screenshots/01-home.png" alt="Month view" width="250">
  <img src="design/screenshots/02-add-expense.png" alt="Add an expense" width="250">
  <img src="design/screenshots/07-reports.png" alt="Reports" width="250">
  <br>
  <sub>Screens from the design prototype, with sample data.</sub>
</div>

A free, installable web app (PWA) for a married couple who want one ledger on both phones. It needs
no App Store account and keeps working offline, syncing when the network is back.

## Features

| | |
| --- | --- |
| ⚡ **Quick entry** | Amount, category, date and note in a few seconds, showing who entered it |
| 📅 **Month view** | Income, expense and balance, with a list grouped by day |
| 🎯 **Budgets** | Monthly limits per category and for the household, with warnings |
| 🔁 **Recurring items** | Rent, internet and salary appear on their own |
| 🐷 **Savings** | Running total, monthly trend and goals you can add to or withdraw from |
| 📊 **Reports** | Spending by category, income vs expense, multi-month trend |
| 🔄 **Two-phone sync** | Invite your spouse with a code; changes show up on both phones |
| 📴 **Offline first** | Everything is saved on the device and synced later |
| 🎨 **Themes** | 6 presets, light, dark or automatic, or your own accent colour |
| 📤 **CSV export** | Take your data with you |

All amounts are whole Vietnamese dong (VND).

## Built with

<p align="center"><b>Frontend</b><br>
  <a href="https://vuejs.org"><img alt="Vue 3" src="https://img.shields.io/badge/Vue_3-4FC08D?style=for-the-badge&logo=vuedotjs&logoColor=white"></a>
  <a href="https://www.typescriptlang.org"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white"></a>
  <a href="https://vite.dev"><img alt="Vite" src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white"></a>
  <a href="https://pinia.vuejs.org"><img alt="Pinia" src="https://img.shields.io/badge/Pinia-F7C948?style=for-the-badge&logo=pinia&logoColor=black"></a>
  <a href="https://router.vuejs.org"><img alt="Vue Router" src="https://img.shields.io/badge/Vue_Router-35495E?style=for-the-badge&logo=vuedotjs&logoColor=white"></a>
  <a href="https://vant-ui.github.io"><img alt="Vant 4" src="https://img.shields.io/badge/Vant_4-07C160?style=for-the-badge"></a>
  <a href="https://sass-lang.com"><img alt="Sass" src="https://img.shields.io/badge/Sass-CC6699?style=for-the-badge&logo=sass&logoColor=white"></a>
  <a href="https://vite-pwa-org.netlify.app"><img alt="PWA" src="https://img.shields.io/badge/PWA-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white"></a>
</p>

<p align="center"><b>Backend and hosting</b><br>
  <a href="https://supabase.com"><img alt="Supabase" src="https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white"></a>
  <a href="https://www.postgresql.org"><img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white"></a>
  <a href="https://pages.cloudflare.com"><img alt="Cloudflare Pages" src="https://img.shields.io/badge/Cloudflare_Pages-F38020?style=for-the-badge&logo=cloudflarepages&logoColor=white"></a>
</p>

<p align="center"><b>Tooling</b><br>
  <a href="https://vitest.dev"><img alt="Vitest" src="https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white"></a>
  <a href="https://biomejs.dev"><img alt="Biome" src="https://img.shields.io/badge/Biome-60A5FA?style=for-the-badge&logo=biome&logoColor=white"></a>
  <a href="https://github.com/features/actions"><img alt="GitHub Actions" src="https://img.shields.io/badge/GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white"></a>
  <a href="https://pnpm.io"><img alt="pnpm" src="https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white"></a>
</p>

Charts are hand-built inline SVG. The database tests run Postgres in-process with PGlite, so they
need no external service. Money is stored as an **integer number of dong**, deletes are **soft
deletes** so every device learns about them, and rows get client-made UUIDs so the app works offline.

## Getting started

### Install on your phone

You need the deployed web address first (see [`docs/DEPLOY.md`](docs/DEPLOY.md)).

- **iPhone (Safari):** open the address, tap the Share button, then **Thêm vào Màn hình chính**.
- **Android (Chrome):** open the address, then tap **Cài đặt ứng dụng** (or the browser menu, then
  **Install app**).

The app then opens full screen like a normal app and works offline.

### Run it locally

You need Node 20.19 or newer (24 recommended) and [pnpm](https://pnpm.io).

```bash
pnpm install
cp .env.example .env.local     # optional: without Supabase the app keeps data on this device only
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
  data/          local-first store (IndexedDB) and sync
  domain/        budget, report and savings calculations
  stores/        Pinia stores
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
- [`docs/DATA-LAYER.md`](docs/DATA-LAYER.md): the local store and sync rules.
- [`docs/SAVINGS.md`](docs/SAVINGS.md): how savings and goals are calculated.
- [`docs/DEPLOY.md`](docs/DEPLOY.md): deploying to Cloudflare Pages and checking the install on a phone.
- `design/prototype/index.html` (serve `design/prototype` and open `#/index`): the clickable design.

## Privacy and safety

This repository is public, so it holds **code only**. Your real data lives in your Supabase project,
and the security of that data is enforced by row-level security rules in the database (tested in
`supabase/tests`). Never commit a `.env` file or a Supabase service-role key. After you and your
spouse have both signed up, turn off new sign-ups in Supabase (see `docs/DATABASE.md`).

## Limitations

The app is not on the App Store and has no bank import or multi-currency support. Behaviour on real
iPhone and Android devices still needs checking (see [`docs/DEPLOY.md`](docs/DEPLOY.md)).
