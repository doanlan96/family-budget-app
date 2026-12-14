# Deploying Sổ Nhà to Cloudflare Pages

The app is a static site (`pnpm build` writes it to `dist/`). Cloudflare Pages builds it from the
GitHub repo on every push and serves it with the headers in `public/_headers`.

**Steps marked (OWNER) need your own accounts. Nobody else can do them for you.**

## 1. Create the Pages project (OWNER)

1. Cloudflare dashboard > Workers & Pages > Create > Pages > Connect to Git. Authorise the GitHub
   app for this repository.
2. Build settings:

   | Setting | Value |
   | --- | --- |
   | Framework preset | None |
   | Build command | `pnpm build` |
   | Build output directory | `dist` |
   | Root directory | (empty) |
   | Production branch | `main` |

3. Environment variables (Settings > Variables and Secrets, for both Production and Preview):

   | Name | Value |
   | --- | --- |
   | `NODE_VERSION` | `24` |
   | `PNPM_VERSION` | `10.34.9` (same as `packageManager` in `package.json`) |
   | `VITE_SUPABASE_URL` | your project URL, e.g. `https://xxxx.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | the project's `anon` (public) key |

   The anon key is meant to be public (it ships in the browser bundle; row-level security protects
   the data). Never put the `service_role` key here.
   `VITE_*` values are baked in at build time: after changing them, trigger a new deploy.
   Without them the app still runs, with Supabase turned off.
4. Save and deploy. Every push to `main` is a production deploy; every pull request gets a preview URL.

SPA routing (`/settings/theme` on reload) is handled by `public/_redirects`. The CSP and cache rules
are in `public/_headers`; if you add another backend domain, add it to `connect-src` there.

### Things to confirm on the first real build (OWNER)

- **Node and pnpm versions.** Read the first build log: it must print Node 24.x and pnpm 10.34.9.
  If Cloudflare's build image does not support the `NODE_VERSION` / `PNPM_VERSION` you set, the
  build fails or falls back to another version; change the variables to a supported pair (Node
  >= 20.19 works for this project, keep pnpm 10) and redeploy.
- **CSP.** `vite preview` and `vite dev` do not apply `public/_headers`. Open the first real Pages
  preview URL with the browser console open and click through every screen (including the install
  sheet and the theme picker): there must be no "violates the following Content Security Policy"
  message. The CSP was only tested locally by injecting the header with Playwright.

## 2. Custom domain (optional, OWNER)

Pages project > Custom domains > Set up a domain. If the domain is already on Cloudflare DNS this
is one click. The install on phones is tied to the address, so choose the final domain **before**
you both install the app (an app installed from `*.pages.dev` has to be reinstalled on a new domain).

## 3. Supabase

Database, row-level security and the Supabase project setup are described in
[`docs/DATABASE.md`](./DATABASE.md). Apply all six files in `supabase/migrations/`, in name order. A new migration must be applied
before the app version that needs it is deployed.

**Realtime (OWNER, check once).** The migrations add `categories`, `transactions`, `budgets`,
`recurring_rules`, `savings_goals`, `savings_entries`, `household_members` and `profiles` to the
`supabase_realtime` publication.
Confirm under Database > Publications > `supabase_realtime` that the eight tables are listed, then
test with two phones: an entry added on one should appear on the other within a couple of seconds
without touching it. If it only appears after about 15 seconds or more, Realtime is not delivering
and the app is falling back to polling.

## 4. Verify the install

Use the real production (or preview) URL over HTTPS.

**iPhone (Safari; OWNER, needs a device)**

1. Open the link in Safari (not inside another app's browser).
2. Share button > Add to Home Screen ("Thêm vào Màn hình chính") > Add.
3. Open it from the home screen: it runs full screen with no Safari bar, name "Sổ Nhà", the house icon.
4. Settings (Cài đặt) > Màu và chế độ: change the colour, close the app from the app switcher, reopen:
   the colour is kept and there is no flash of the old one.
5. Turn on airplane mode and reopen: the shell still opens.

**Android (Chrome; OWNER, needs a device)**

1. Open the link in Chrome. Chrome offers "Install app" (menu ⋮ > Install app / Add to Home screen).
   In Cài đặt > "Cài vào Màn hình chính" the row says "Cài đặt chỉ với một chạm" once Chrome has
   fired its install event; tapping it opens the system install dialog.
2. Open the installed app: full screen, themed status bar.
3. Open a sheet (Cài đặt > Cài vào Màn hình chính), press the system back button: the sheet closes first,
   a second press goes back a screen.
4. Airplane mode, reopen: works.

**Updates.** After a new deploy the installed app keeps the old version until the next launch; it then
shows a toast "Có bản mới, bấm để cập nhật". Tapping it reloads into the new version. It never
reloads by itself, so a half-typed entry is not lost.

**Two choices to re-check on real devices**

- **iOS dark-mode status bar.** The app uses `apple-mobile-web-app-status-bar-style: default`. On a
  real iPhone in dark mode, look at the status bar area of the installed app. If a white strip shows
  above the dark page, change that meta in `index.html` to `black-translucent` (the page then draws
  under the status bar; the safe-area insets already keep content clear of it).
- **Portrait only.** `orientation: portrait` in the manifest is deliberate: Android installs lock to
  portrait. Remove it from `pwa-manifest.ts` if you want landscape on tablets.

## 5. Rollback (OWNER)

Pages project > Deployments > pick the last good deployment > "Rollback to this deployment".
Phones with the new version installed pick the old one up through the same update toast (the
service worker is served with `no-cache`, so it is re-checked on every launch).

Do not roll back past the release that added savings: it upgraded the on-device database to
version 2, which older builds cannot open (they fall back to memory and warn; nothing is deleted).

## What CI checks

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests: install with the frozen
lockfile, lint, typecheck, tests, build. Cloudflare Pages builds independently; make CI a required
check in GitHub branch protection if you want a red build to block merging (OWNER).
