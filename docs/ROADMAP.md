# family-budget-app: roadmap

Status: **approved by the owner on 2026-12-09** (with the added design phase). UI design approved the same day; decisions are in `docs/DESIGN.md` section 10.

A Vue 3 PWA for two people (a married couple) to track shared income and expenses on their iPhones.
Free to run: Vue 3 + Vant + SCSS, Supabase (free tier), Cloudflare Pages. No App Store, no Apple
Developer account, no Mac. Not for the public in v1.

## v1 features

Always: add / edit / delete a transaction (amount, category, date, note, who entered it) in under 5
seconds; month list grouped by day with income, expense and balance; Vietnamese default categories
(editable, hideable); login, one shared household of two accounts, near-instant sync; offline use with
a write queue; **colour themes** (presets, light/dark/auto, custom accent colour).

Chosen on top: **budgets per category**, **recurring transactions**, **report charts**.

Out of v1: multiple wallets, App Store, bank SMS import, multi-currency, receipt photos, AI.

## Phases

Estimates are evenings, one developer.

| #  | Phase | Content | Done when | Estimate |
| -- | ----- | ------- | --------- | -------- |
| 0a | **UI design first** (done) | Design tokens, theme system, a clickable mobile prototype of every v1 screen, `docs/DESIGN.md`. No app code | Owner approves the look and flows | 2-4 days |
| 0b | Foundation | Vue + Vant + SCSS scaffold using the approved tokens, installable PWA, auto-deploy to Cloudflare Pages, Supabase project, tables and row-level security | A blank themed shell installs on an iPhone from the real link | 3-4 days |
| 1  | Core | Add / edit / delete, month list, categories, local storage | Owner uses it on their phone | 1-1.5 weeks |
| 2  | Two people, sync | Login, household + invite, realtime sync, offline queue | Owner enters, spouse's phone shows it | 1-1.5 weeks |
| 3  | Budgets | Monthly limit per category **and for the whole household**, progress bar, 80% and over-limit warnings | Overspend warns | 1 week |
| 4  | Recurring | Rules (weekly / monthly / yearly), generated on app open with a unique (rule, date) key so two phones never duplicate | Rent appears on its day exactly once | 1 week |
| 5  | Reports | Category donut, income/expense bars by month, multi-month trend, all hand-built SVG | Chart totals equal list totals | 1 week |
| 6  | Polish, real use | iOS fixes, CSV export for backup, icon and splash, 2-3 months of real use | Both still use it | ongoing |

## Design decisions

- Money is stored as an integer number of dong (VND). No decimals.
- One household of two accounts; Supabase row-level security so a user only reads/writes their own
  household. Sign-ups are closed once both accounts exist.
- Recurring transactions are generated on the phone when the app opens (idempotent by (rule, date)).
- Charts are hand-built inline SVG components that follow the theme variables (no chart library).
- The app name is **Sổ Nhà**. It must work well on both iOS and Android (installable PWA on both).
- The repo is public: code only. No `.env`, no real data, no service keys. The Supabase `anon` key is
  public by design; row-level security is the actual protection.
- Styles live in SCSS files, never inside components.

## Needed from the owner later

Free Supabase and Cloudflare accounts (at phase 0b).
