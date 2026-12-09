# Sổ Nhà: UI design

Status: draft for owner review (roadmap phase 0a). Scope: tokens, theme system, clickable prototype of every v1 screen. No application code.

- Prototype: `design/prototype/index.html` (open the file directly, or serve the folder with `python -m http.server` from `design/prototype`). Dev screen index: `#/index`.
- Screenshots: `design/screenshots/` (390x844 default theme, other presets, dark mode, theme picker, Android 412x915 and 360x740).
- Contrast checker: `design/tools/contrast.mjs`, output in `design/tools/contrast-report.md`. Run `node design/tools/contrast.mjs`.
- "Sổ Nhà" ("the household notebook") is a placeholder name.

---

## 1. Design principles and the deliberate choices

**One job: log a spend in under 5 seconds.** The add screen is a single screen with no steps. The defaults (type = Chi, category = last used, date = today) mean the common case is: type digits, tap Lưu. Counted in the prototype: `45.000` is the keys `4`, `5`, `000` and then `Lưu`, so 4 taps. Changing the category adds 1 tap, changing the day adds 1 tap.

Choices, and why:

1. **The key pad is the screen.** The lower 40% of the add screen is a 4-column key pad with `Lưu` as a tall button in the right column (the same layout as Vant `NumberKeyboard` `theme="custom"`). The thumb never leaves the bottom half. The `000` key exists because VND amounts are large and zeros are the slowest part of typing them.
2. **Expense is calm, income is loud.** Most entries are expenses, so an expense amount in the list is plain ink with a `−` sign. Income is blue with `+`, a "Thu" tag and a small in-arrow badge on the icon. A list that is all red feels anxious and is harder to scan; the eye should land on the rare income row. Expense colour is still used where it carries meaning: the summary card, charts and the add screen amount.
3. **Not red/green.** Money semantics are **blue = in, vermilion = out**. Blue against orange-red survives red-green colour blindness (section 5). Colour is never alone: every amount has `+` or `−`, the summary and charts have arrow icons and "Thu"/"Chi" labels, the trend lines differ by dash and marker shape, income rows carry a badge.
4. **A ledger, not a dashboard.** Home is one summary card (remaining balance as the single hero number, plus one split bar showing how much of the income was spent) followed by day groups. No donut on home, no row of equal KPI tiles. The balance is the only large type on the screen, so numbers stand out against a restrained palette.
5. **Quiet neutrals, tinted per preset.** Each preset tints its greys (page, card, inset) toward its hue, so switching theme changes the whole feel, not just the button colour. The accent is used for primary actions, active states and selection only.
6. **Soft cards on a tinted page**: white card on `--bg`, 20px radius, one soft shadow in light, a hairline instead of a shadow in dark. Inset-grouped lists, as in iOS Settings and Android 12+ cards, so it reads native on both.
7. **Round, friendly controls.** Pill buttons and chips, circular category icons in saturated colours with a white (light) or ink (dark) glyph. Category colour is the one place the UI is allowed to be colourful.
8. **Numbers are tabular** (`font-variant-numeric: tabular-nums`) so amounts and daily totals align in a column.
9. **Icon-only sync status.** The top row of home holds two avatars (who shares the sheet), the month switcher and a 32px sync icon. The text for the sync state is for screen readers; the offline banner and toasts carry the words.
10. **No gesture is ever the only way.** No swipe-to-delete, no pull-to-refresh, no hover. Everything has a visible button (section 3).

Copy rules: Vietnamese, sentence case, short, one verb per action ("Lưu", "Xoá", "Hoàn tác"). Errors say what happened and what to do ("Chưa gửi được. Sẽ thử lại khi có mạng."); they do not apologise. Dates: `Thứ Tư, 9 tháng 12`. Money: `45.000 ₫` with a non-breaking space; the sign is the real minus `−` (U+2212).

---

## 2. Theme mechanism

Theme = **preset** x **scheme**, expressed as two attributes on `<html>`: `data-preset="ocean|forest|violet|orange|rose|slate|custom"` and `data-scheme="light|dark"`. All colours are CSS custom properties (`css/tokens.css`), so a switch is one attribute change that repaints instantly, no reload.

- `js/theme.js` loads synchronously in `<head>` and sets the attributes before first paint (no flash). It stores `{preset, mode, custom}` in `localStorage["fb.theme"]`.
- **Mode**: `auto | light | dark`. `auto` follows `prefers-color-scheme` through `matchMedia(...).addEventListener("change", ...)`, so it updates live when the phone switches at sunset. Verified in the browser by emulating the OS scheme.
- Preset blocks are written as `[data-preset="x"][data-scheme="y"]` without `html`, so any element can carry them. The theme picker uses this to render each preset's light and dark half as a live preview without touching the real theme.
- **Custom accent.** The user picks any colour (`<input type="color">`). `deriveAccent()` in `js/color.js` (a pure function, also used by the contrast script) produces the four accent roles for the current scheme:
  1. `--accent` (fill): the picked colour, moved lighter (dark scheme) or darker (light scheme) in 1% lightness steps until it reaches 3:1 against `--bg`. A pale yellow on a white page would otherwise vanish.
  2. `--on-accent` (text on the fill): white or ink `#10151c`, whichever has the higher contrast. Mid-tones can leave both just under 4.5:1, so the fill is nudged further in the same direction until one of them reaches 4.5:1. (My first version assumed the better of white and ink was always enough; the checker disproved it for `#e91e63` at 4.35, hence the nudge.)
  3. `--accent-soft` (tinted background): the accent mixed into `--surface` (14% in light, 22% in dark).
  4. `--accent-text` (accent as text or icon): the accent moved further until it reaches 4.5:1 on `--bg`, `--surface` and `--accent-soft`.

  Neutrals for the custom preset are the slate neutrals. The picker shows the derived ratios live ("Chữ trên nút: đen · 5.3:1" for a yellow in light mode). 12 stress colours (yellow, white, black, pure green, magenta, navy, ...) in both schemes all pass; see section 5.
- **Meta theme-color** is kept in sync with `--bg` by `theme.js` (a single `<meta>`; the two media-query variants in `index.html` exist only for the moment before JS runs).
- Persistence in the real app: the same JSON in `localStorage` (instant) and, optionally, in the user's profile row so the choice follows the person to a new phone (open question 6).

### Token tables

Spacing, radius, type and motion tokens are theme independent. Colours are listed per preset. The colour tables are generated from `tokens.css` by a script, so they cannot drift from it.

#### Colour roles per preset

Role meaning: `bg` page, `surface` card, `surface-2` inset (inputs, keys, tracks), `border` hairline (decorative), `border-strong` control edge (3:1), `text` / `text-2` / `text-3` primary / secondary / tertiary, `accent` / `on-accent` fill and the text on it, `accent-text` accent as text or icon, `accent-soft` tinted selection background.

**Light**

| Role | Xanh biển | Xanh lá | Tím | Cam | Hồng | Xám than |
|---|---|---|---|---|---|---|
| `--bg` | `#f1f6f8` | `#f2f7f3` | `#f5f3fa` | `#f9f4ef` | `#faf3f5` | `#f4f5f6` |
| `--surface` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` |
| `--surface-2` | `#e8eff2` | `#e8f0ea` | `#ece8f5` | `#f1e9e0` | `#f3e8ec` | `#eaecee` |
| `--border` | `#dce5ea` | `#dce7df` | `#e1dcee` | `#e8ddd1` | `#eadce2` | `#dfe2e5` |
| `--border-strong` | `#798c98` | `#7d9486` | `#8a82a3` | `#99897a` | `#9c8590` | `#868e96` |
| `--text` | `#11222c` | `#121f17` | `#1a1527` | `#25190f` | `#271720` | `#14181c` |
| `--text-2` | `#43555f` | `#435248` | `#4b4560` | `#5a4a3c` | `#5c4551` | `#444b52` |
| `--text-3` | `#586a75` | `#56655b` | `#5f5976` | `#6b5a4b` | `#6d5560` | `#596169` |
| `--accent` | `#0b6b86` | `#1b7a48` | `#6a43c6` | `#b24e0a` | `#c02661` | `#38424d` |
| `--on-accent` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` |
| `--accent-text` | `#0a6580` | `#17703f` | `#6038ba` | `#a04609` | `#b02058` | `#38424d` |
| `--accent-soft` | `#ddeff4` | `#ddf0e3` | `#e9e2f8` | `#fbe8d8` | `#fbe3ec` | `#e3e7eb` |

**Dark**

| Role | Xanh biển | Xanh lá | Tím | Cam | Hồng | Xám than |
|---|---|---|---|---|---|---|
| `--bg` | `#0c1519` | `#0c1610` | `#120f1b` | `#17110c` | `#170e12` | `#0f1114` |
| `--surface` | `#142126` | `#131f17` | `#1a1626` | `#201812` | `#20151a` | `#181b1f` |
| `--surface-2` | `#1c2d33` | `#1b2b21` | `#241f34` | `#2b2119` | `#2c1d24` | `#22262b` |
| `--border` | `#243840` | `#25382c` | `#302a44` | `#3a2d22` | `#3c2a33` | `#2d3238` |
| `--border-strong` | `#6f8791` | `#6f8f7b` | `#8179a0` | `#99836f` | `#a0828f` | `#7d8791` |
| `--text` | `#e9f1f4` | `#e8f2eb` | `#efebf8` | `#f6ede4` | `#f7ecf0` | `#edeff1` |
| `--text-2` | `#b3c4cb` | `#b1c5b8` | `#c0b8d6` | `#d2c0ae` | `#d4bdc6` | `#bac0c7` |
| `--text-3` | `#93a7af` | `#90a898` | `#9d95b8` | `#ad9a87` | `#b09aa4` | `#98a0a9` |
| `--accent` | `#5bc0dc` | `#5ed08f` | `#b39dff` | `#ffa45c` | `#ff8fb5` | `#c3ccd6` |
| `--on-accent` | `#06232b` | `#052414` | `#1b0f40` | `#2b1200` | `#3a0a1e` | `#12161a` |
| `--accent-text` | `#7cd0e8` | `#7bdba5` | `#c4b3ff` | `#ffb57a` | `#ffa5c4` | `#d2d9e1` |
| `--accent-soft` | `#17323b` | `#173226` | `#2a2144` | `#3a2615` | `#3d1b28` | `#2a3038` |


#### Money and status semantics (same for every preset, per scheme)

| Role | Light | Dark |
|---|---|---|
| `--income` | `#0b5cbf` | `#7db4ff` |
| `--income-soft` | `#e4eefb` | `#16284a` |
| `--expense` | `#b42318` | `#ff9c8e` |
| `--expense-soft` | `#fcebe8` | `#3c1d1a` |
| `--warning` | `#b36d00` | `#e0a22b` |
| `--warning-text` | `#8a5300` | `#ffc04d` |
| `--warning-soft` | `#fff1d6` | `#3a2c0e` |
| `--danger` | `#b42318` | `#ff9c8e` |
| `--danger-soft` | `#fcebe8` | `#3c1d1a` |
| `--overlay` | `rgba(12, 20, 26, 0.45)` | `rgba(0, 0, 0, 0.6)` |


Usage: `income` and `expense` are for amounts, icons, bars and lines. `*-soft` are tinted backgrounds. `warning` is the progress fill (needs 3:1), `warning-text` is for text (needs 4.5:1). Budget "over limit" uses `danger`, which is deliberately the same colour as `expense`.

#### Category palette (10 slots, same for every preset)

Fill is `--cat-N`, glyph is `--on-cat` (white in light, ink `#0f1419` in dark). A category stores a slot number, not a colour, so a theme switch recolours categories correctly.

| Slot | Light | Dark |
|---|---|---|
| `--cat-1` | `#c2410c` | `#fb923c` |
| `--cat-2` | `#a16207` | `#fbbf24` |
| `--cat-3` | `#4d7c0f` | `#a3e635` |
| `--cat-4` | `#15803d` | `#4ade80` |
| `--cat-5` | `#0f766e` | `#2dd4bf` |
| `--cat-6` | `#0369a1` | `#38bdf8` |
| `--cat-7` | `#4338ca` | `#818cf8` |
| `--cat-8` | `#7e22ce` | `#c084fc` |
| `--cat-9` | `#be185d` | `#f472b6` |
| `--cat-10` | `#57534e` | `#a8a29e` |


#### Spacing (4/8 scale)

`--s-1` 4, `--s-2` 8, `--s-3` 12, `--s-4` 16, `--s-5` 20, `--s-6` 24, `--s-8` 32, `--s-10` 40, `--s-12` 48 px. Page gutter 16px (12px under 360px wide). Touch size `--hit` 48px (never below 44).

#### Radius

`--r-xs` 6 (focus ring, tiny tags), `--r-sm` 10 (inputs), `--r-md` 14 (keys, rows, hints), `--r-lg` 20 (cards, dialogs), `--r-xl` 28 (sheets, key pad top), `--r-full` pill.

#### Type

Stack: `-apple-system, system-ui, BlinkMacSystemFont, "SF Pro Text", Roboto, "Segoe UI", ...` (SF on iOS, Roboto or the vendor font on Android). Sizes are in rem so they scale; on iOS `html { font: -apple-system-body }` ties the root size to Dynamic Type.

| Token | Size (16px root) | Use |
|---|---|---|
| `--fs-caption` | 12 | tab labels, tags, chart notes |
| `--fs-footnote` | 13 | secondary lines, field labels, hints |
| `--fs-body` | 16 | rows, inputs, buttons |
| `--fs-callout` | 17 | month label, card titles, stats |
| `--fs-title3` | 20 | sheet titles, empty-state titles |
| `--fs-title2` | 24 | secondary balance |
| `--fs-title1` | 30 | screen big titles |
| `--fs-amount` | 48 | add screen amount (shrinks to 40 and 32 for long numbers) |
| (summary) | 36 | home balance, the one hero number |

Weights 400 / 500 / 600 / 700. Line height 1.15 (titles), 1.3, 1.45 (body).

#### Elevation

| Token | Light | Dark |
|---|---|---|
| `--shadow-card` | `0 1px 2px` + `0 6px 20px`, 5-6% ink | 1px ring at 4% white, no shadow |
| `--shadow-sheet` | `0 -8px 32px`, 18% ink | same, 50% black |
| `--shadow-fab` | `0 6px 16px`, 22% ink | 50% black |

#### Motion

`--dur-fast` 120ms (press), `--dur` 200ms (state change), `--dur-slow` 320ms (screen and sheet enter). `--ease-out` `cubic-bezier(.2,.8,.2,1)`, `--ease-inout` `cubic-bezier(.4,0,.2,1)`. Motion only answers an action: screens slide or fade in, sheets rise, switches slide. The one ambient motion is the bobbing arrow on the iOS install hint. Under `prefers-reduced-motion: reduce` every duration becomes about 0 and the shimmer, spinner and bobbing stop.

---

## 3. Platforms: iOS and Android

The PWA has to be friendly on both. One codebase and one look; only the install flow and a few system behaviours differ.

**The same on both**

- Layout, tokens, components, navigation structure, offline queue, sync and the theme engine.
- Neutral cross-platform styling: pills, inset cards, circular icons, system font stack. No iOS-only chrome (no blurred nav bar, no swipe-back, no SF Symbols, no sheet detents).
- Touch targets of at least 48px for primary controls, never below 44px (section 7).
- Safe areas: `viewport-fit=cover` plus `env(safe-area-inset-top/right/bottom/left)` on the app shell, tab bar, key pad, sheets and toasts. This covers the iPhone notch and home indicator and Android display cutouts and the gesture or 3-button bar. The prototype can fake the insets (toggle on `#/index`): iOS 47/34px, Android 28/20px.
- `prefers-reduced-motion`, `prefers-color-scheme` and `forced-colors` are respected (in forced-colors, buttons, selected states, progress and switches get real borders and system colours).
- No hover-only behaviour; `:hover` appears only as an extra under `@media (hover: hover)`.

**Where they differ**

| Topic | iOS (Safari, installed PWA) | Android (Chrome, Samsung Internet) |
|---|---|---|
| Install | No install prompt API. The user does Share, then "Thêm vào Màn hình chính". We show a hint sheet with 3 steps and an arrow pointing down toward the Safari toolbar (`#/install?p=ios`). | `beforeinstallprompt` (Chromium): we `preventDefault()`, keep the event and show our own "Cài đặt ứng dụng" banner on home (`#/s/install-android`) and a button in Cài đặt. One tap calls `prompt()`. Fallback when the event never fires (Firefox, in-app browsers, install criteria not met): a 3-step hint "menu ⋮, Cài đặt ứng dụng" (`#/install?p=android`). |
| Which hint, where | Onboarding step 3 ends on the install hint; Cài đặt, Ứng dụng, "Cài vào Màn hình chính" reopens it. | Same two places; the banner also appears on home once the browser fires the event. Dismissal should be remembered. |
| Hide once installed | `navigator.standalone === true` | `matchMedia("(display-mode: standalone)")` |
| Notifications | Web Push works only for an installed home-screen PWA (iOS 16.4 and later) and only after a permission request from a tap. | Works in the browser and when installed. |
| Notifications in v1 | None. Budget warnings and recurring rules are in-app (home hint, toast), so v1 depends on push on neither platform. | same |
| Theme colour | `<meta name="theme-color">` tints Safari's toolbar; in standalone the status bar follows `apple-mobile-web-app-status-bar-style` (use `default`). | `theme-color` tints the address bar and the task-switcher card; the manifest `theme_color` and `background_color` drive the install splash and window frame. |
| Manifest values | Set `background_color` and `theme_color` to `#f1f6f8` (default preset, light `--bg`). A manifest is static and cannot follow the user's theme; the runtime `<meta>` does the live part. Dark-mode users see a light splash on cold start (open question 7). Provide 192, 512 and a maskable 512 icon, plus an `apple-touch-icon`. | |
| Back navigation | An installed iOS PWA has no browser back button and no dependable edge swipe. Every pushed screen has a visible back chevron at top-left, and the add screen has a close button. Nothing relies on a swipe. | System back or gesture maps to the history stack. Rule: back closes an open sheet or dialog first, then returns one screen; on a tab root it leaves the app (we never trap it). The prototype pushes one history entry when an overlay opens, and `popstate` closes it; verified in the browser. Add screen with typed digits: back should ask "Bỏ thay đổi?" (a route guard in the real app). |
| Keyboard | The on-screen keyboard overlays the page and moves the visual viewport. Only the note field uses it; the amount uses our own key pad, so the system keyboard stays hidden for the main flow. | Chrome resizes the visual viewport. Consider `interactive-widget=resizes-content` in the viewport meta so the add screen stays above the keyboard. |
| Storage | Safari can delete script-writable storage (localStorage, IndexedDB, cache) of a site after about 7 days without use; an installed home-screen PWA is exempt from that counter, but storage can still be evicted under pressure. Treat the server as the source of truth, request `navigator.storage.persist()`, warn when the offline write queue is old, and keep CSV export (already in Cài đặt). | Chrome evicts only under pressure; installed PWAs get persistence more readily. Same advice. |
| Fonts | SF Pro; digits need `tnum`, which we set. | Roboto or the vendor font; Vietnamese diacritics are covered. |
| Pickers | Native `type="date"` and `type="color"` open the system wheel or palette. | Native Material pickers. The look differs, the behaviour is the same. |

What I could not verify without real devices is in section 9.

---

## 4. Screens and flows

Hash routes in the prototype; all are linked from `#/index`.

| # | Screen | Route | Notes |
|---|---|---|---|
| 1 | Tháng (home) | `#/` | Month switcher (‹ Tháng 12, 2026 ›; the prototype has data for Nov and Dec), two avatars (shared sheet), sync icon. Summary card: "Còn lại" hero, split bar "Đã chi 33% thu nhập", Thu and Chi with arrow icons. Budget hint under the card ("Vượt ngân sách: Cà phê vượt 10.000 ₫"; taps through to Ngân sách; amber from 80%, red when over). Day groups: `Hôm nay`, the full date, and the day's net. Row: icon, note (or category), avatar initial and category, amount. Rows from a recurring rule say "· định kỳ". |
| 2 | Thêm giao dịch | `#/add`, `#/add?type=income`, `#/add/<id>` (edit) | Close, Chi/Thu toggle, amount, note, 7 recent categories plus "Tất cả" (sheet), date chips Hôm nay / Hôm qua / Ngày khác (native picker), key pad with `Lưu`. Edit mode is the same screen with the amount filled and a "Đang sửa" tag. Toggling Chi/Thu keeps the amount and switches to the last-used category of that type. Saving returns to home with a toast "Đã thêm −45.000 ₫ · Cà phê" and a brief syncing state. On short screens (under 800px high) the section labels become screen-reader-only so the date chips stay above the key pad without scrolling. |
| 3 | Chi tiết | `#/tx/<id>` | Big amount and icon, a key/value card (date, category, who, note, from rule, entered at). Bottom bar: Xoá (outline, destructive colour) and Sửa (primary). Xoá asks for confirmation, then shows a toast with **Hoàn tác**. |
| 4 | Danh mục | `#/categories`, `#/category/<id or new>` | Chi/Thu toggle, list, hidden ones in their own group, "Thêm danh mục" at the bottom. Editor: live preview, name, 20 icons, 10 colours (check mark on the chosen one, a label per swatch for screen readers), "Ẩn danh mục" switch. No delete: hiding keeps history intact. |
| 5 | Ngân sách | `#/budget` (tab) | Total card, then rows sorted over, near, ok. Each row: used / limit, 8px bar, a status line with icon ("Vượt 10.000 ₫", "Sắp hết, còn 140.000 ₫", "Còn 610.000 ₫"), percentage. States: ok (accent), 80% and up (amber), over (red); words and icons repeat the state. Tap a row for the limit sheet: amount field, +100k / +500k / +1tr chips, Lưu, "Bỏ hạn mức". Categories with no limit are listed below with "Đặt". Link to Giao dịch định kỳ. |
| 6 | Giao dịch định kỳ | `#/recurring`, `#/rule/<id or new>` | Cards: icon, note, "Hằng tháng · ngày 1", "Lần tới: ...", amount, switch. Form: Chi/Thu, amount, category chips, frequency Tuần / Tháng / Năm, start date, note, on/off, delete. A footnote explains that a rule is added once even if both people open the app. |
| 7 | Báo cáo | `#/reports` (tab) | Month stepper plus Tháng / 3 tháng / 6 tháng. Donut by category (top 6 plus "Còn lại"); the centre shows the total or the tapped slice; legend rows have icon, name, % and amount, and they are buttons, so slices are reachable without hitting a thin arc. Grouped bars Thu/Chi for 6 months; tap a month for its numbers. Trend lines: Thu solid with ring markers, Chi dashed with square markers, plus "Mỗi tháng để dành trung bình ...". All inline SVG, no library. |
| 8 | Cài đặt | `#/settings` (tab), `#/theme`, `#/household` | Household card, Giao diện, Quản lý (Danh mục, Ngân sách, Định kỳ), Dữ liệu (Xuất CSV works in the prototype), Ứng dụng (install hint per platform), Tài khoản (Đăng xuất; Xoá toàn bộ dữ liệu: type XOÁ to enable the button). Theme picker: live preview card, mode (Tự động / Sáng / Tối, with "Đang theo hệ thống: Sáng"), 6 preset tiles each showing a light half and a dark half, a "Tuỳ chỉnh" tile, a colour input with a derived-contrast readout, "Đặt lại mặc định". Household: members and an invite card (copy and share link, one use, 7 days), or "Sổ đã đủ hai người" once the spouse has joined (`?joined=0` or `1`). |
| 9 | Auth and first run | `#/login`, `#/invite`, `#/onboarding/1..3`, `#/install` | Login (plus a wrong-password state), accept-invite form (plus an expired-link state), 3-step onboarding: "Ghi một khoản trong 5 giây", "Hai người, một cuốn sổ", "Chọn màu bạn thích" (inline colour dots that apply immediately), then the install hint for the detected platform. "Bỏ qua" at top-right is a convenience; the primary button is at the bottom. |
| 10 | States | `#/s/loading`, `empty`, `offline`, `syncing`, `error`, `delete`, `discard`, `signout`, `wipe`, `cats`, `budget`, `toast`, `install-android` | Skeleton (shimmer, static under reduced motion). Empty state with an illustration drawn from tokens and a primary button. Offline: amber banner "Đang offline, sẽ đồng bộ khi có mạng" plus the sync icon with a "2" pending badge. Syncing: spinning icon. Error: sticky red toast with "Thử lại". Dialogs: centred, destructive button in `danger`; Escape or system back closes. |

Navigation: bottom tab bar Tháng, Báo cáo, centre Thêm, Ngân sách, Cài đặt. The centre button is 60px and raised, inside the thumb arc. The tab bar stays visible on Danh mục, Định kỳ, Giao diện and Hộ gia đình (they sit under Cài đặt) and is hidden on add, detail and the editors, where the bottom holds the primary action instead. Primary actions sit in the lower half everywhere (Lưu, Sửa/Xoá, "Thêm ...", sheet buttons); the top corners hold only back or close and the passive sync icon.

---

## 5. Contrast results (computed)

Method: `node design/tools/contrast.mjs`, which parses `tokens.css` and applies the WCAG 2.x relative-luminance formula. Thresholds: 4.5:1 for text, 3:1 for large text and non-text UI (control edges, fills, bars, icons on fills). **684 pairs** across all 12 variants (6 presets x light and dark): text, secondary and tertiary text on `bg`, `surface` and `surface-2`; button text on accent; accent as text on `bg`, `surface` and `accent-soft`; income, expense, warning and danger as text on their backgrounds; control edges; progress fills on their tracks; the switch knob; the 10 category fills on `surface` and their glyph on the fill.

**Result: 0 failing pairs.** Worst case per pair family (the full list is in `design/tools/contrast-report.md`):

| Pair | Worst variant | Ratio | Needs |
|---|---|---|---|
| `text` on `bg` | ocean light | 14.96 | 4.5 |
| `text-2` on `surface` | ocean light | 7.77 | 4.5 |
| `text-3` on `surface-2` (tightest text pair) | ocean light | 4.84 | 4.5 |
| `on-accent` on `accent` (button text) | orange light | 5.27 | 4.5 |
| `accent-text` on `accent-soft` | forest light | 5.15 | 4.5 |
| `income` on `surface` / `income-soft` | ocean light | 6.37 / 5.44 | 4.5 |
| `expense` on `surface` / `expense-soft` | ocean light | 6.57 / 5.69 | 4.5 |
| `warning-text` on `warning-soft` | ocean light | 5.67 | 4.5 |
| `danger` on `danger-soft` | ocean light | 5.69 | 4.5 |
| `border-strong` on `bg` (input edge) | forest light | 3.00 | 3 |
| `accent` on `bg` | orange light | 4.82 | 3 |
| `warning` on `surface-2` (bar fill against track) | violet light | 3.41 | 3 |
| category glyph on fill, and fill on surface | ocean light | 4.92 | 3 |

**Pairs that failed on the first run, and what I did.** The first run had 5 failures: `border-strong` on `bg` in ocean light (2.96), and the light `--warning` fill `#c27803` on `surface-2` in violet, orange, rose and slate light (2.91 to 2.96). I darkened them: ocean light `--border-strong` `#7f929e` to `#798c98`, light `--warning` `#c27803` to `#b36d00`. The custom-accent derivation also failed for `#e91e63` (button text 4.35); I added the nudge step described in section 2. After that all 684 pairs and all 24 custom-accent cases (12 colours x 2 schemes: button text at least 4.5, fill against page at least 3, accent text on bg, surface and soft at least 4.5) pass.

**Income against expense for colour-blind users.** CIE76 deltaE between `--income` and `--expense` after a Machado (2009) simulation; above about 20 is easy to tell apart.

| Scheme | Normal | Protanopia | Deuteranopia | Tritanopia |
|---|---|---|---|---|
| Light | 108.6 | 88.4 | 108.8 | 105.5 |
| Dark | 73.5 | 55.5 | 71.8 | 81.8 |

Their luminance ratio is only 1.03 (light) and 1.06 (dark): they differ in hue, not lightness. That is why the sign, icon and label are mandatory, not decoration.

**Not computed or not guaranteed**

- Category colours are checked against their surface and glyph, **not against each other**. Neighbouring donut slices can be hard to tell apart for some colour-blind users; the legend (icon, name, %) and tapping a slice are the non-colour route.
- Reduced-opacity states (unselected bars at 72%, dimmed donut slices at 40%, disabled controls) are not in the numbers. Disabled controls are exempt from WCAG; the others are secondary to the labels next to them.
- Text over the scrim was not measured.

---

## 6. Vant 4 mapping

Do not import Vant in the prototype. In the real app, paste the **Vant bridge block** at the bottom of `tokens.css` into the global SCSS: it points Vant's own `--van-*` variables at our tokens, so every Vant component follows the preset and dark mode with no extra work. Also set `<van-config-provider :theme="scheme">` so Vant's own dark styles agree.

**Variable bridge** (full list in `tokens.css`, section 4)

| Vant variable | Token |
|---|---|
| `--van-primary-color` | `--accent` |
| `--van-button-primary-background` / `-color` | `--accent` / `--on-accent` |
| `--van-background` / `--van-background-2` | `--bg` / `--surface` |
| `--van-text-color` / `-2` / `-3` | `--text` / `--text-2` / `--text-3` |
| `--van-border-color` | `--border` |
| `--van-danger-color` / `--van-warning-color` / `--van-success-color` | `--danger` / `--warning` / `--income` |
| `--van-radius-md` / `-lg` | `--r-sm` / `--r-md` |
| `--van-padding-*` | `--s-*` |
| `--van-tabbar-item-active-color` | `--accent-text` |
| `--van-switch-on-background`, `--van-progress-color` | `--accent` |
| `--van-number-keyboard-background`, `--van-dialog-background`, `--van-popup-background`, `--van-cell-background` | `--surface-2`, `--surface`, `--surface`, `--surface` |
| `--van-font-family` | `--font` |

**Component map**

| Prototype piece | Vant 4 component | Notes |
|---|---|---|
| Bottom tab bar and raised centre button | `Tabbar` + `TabbarItem` (`safe-area-inset-bottom`, `route`) | The centre Thêm button is a custom absolutely positioned element (or a `TabbarItem` with a custom `icon` slot); Vant has no built-in raised button. |
| Key pad | `NumberKeyboard` with `theme="custom"`, `extra-key="000"`, `close-button-text="Lưu"`, always shown, `:hide-on-click-outside="false"`, `:maxlength="11"` | The right column with delete and the tall confirm button is exactly our layout. Needs `safe-area-inset-bottom` and an SCSS override for key height to reach the 48px target. |
| Date chips | `Button` (round, small) x2, plus `DatePicker` inside a `Popup` for "Ngày khác" | Or keep a native `<input type="date">`; both work on both platforms. |
| Sheets | `Popup position="bottom" round safe-area-inset-bottom` | Add the history-entry trick for Android back (section 3); `Popup` does not do it for you. |
| Dialogs | `showConfirmDialog`, `confirmButtonColor` set to `--danger` for destructive ones | |
| Toasts, error toast, undo | `showToast`, `showNotify`, or a small custom toast with an action | Vant's toast has no action button, so the Hoàn tác toast is custom. |
| Lists and settings rows | `CellGroup inset` + `Cell` (`is-link`, `icon`, `value`) | `inset` gives the rounded cards. |
| Buttons | `Button type="primary" round size="large" block` | |
| Switch | `Switch` | Our hit area is padded to 48px; wrap it in a 48px label. |
| Progress bars | `Progress` (`:percentage`, `color`, `track-color`, `:show-pivot="false"`) | Bind `color` to the state token: accent, warning or danger. |
| Loading skeleton | `Skeleton` | |
| Empty state | `Empty` with a custom image slot | |
| App bar | `NavBar` with `left-arrow`, `safe-area-inset-top` | |
| Inputs | `Field` | |
| Chi / Thu, Tuần / Tháng / Năm, mode selector | custom `SegmentedControl` (Vant 4 has none) | Build it on `RadioGroup`; the prototype markup is the spec. |
| Pending sync badge | `Badge` | |
| Category icons | own inline SVG set | Vant's icon font has too few finance icons; turn `js/icons.js` into a Vue icon component. |
| Charts | custom SVG components (prototype) or Chart.js (roadmap) | Open question 4. |
| Dark mode | `ConfigProvider theme="dark"` plus our `data-scheme` | Set both from the same value. |

Styles: tokens must be CSS custom properties (to switch at runtime); SCSS handles structure, nesting and mixins, with all component styles in SCSS files, consistent with the roadmap rule that styles live in SCSS files and not inside components.

---

## 7. Accessibility

- Every icon-only button has an `aria-label` (Đóng, Quay lại, Tháng trước, Xoá số cuối, ...).
- Segmented controls are `role="radiogroup"` with `role="radio"` and `aria-checked`; switches are `role="switch"`; progress bars are `role="progressbar"` with value and label; the amount is an `aria-live` region; dialogs are `alertdialog` with `aria-modal`, focus moves to the first button, Escape or system back closes.
- Visible focus ring on every control (`:focus-visible`, 2px `accent-text`).
- After a route change, focus moves to the new screen's `<h1>`.
- Meaning is never colour alone (section 1, point 3). Budget states: bar colour, icon, words and percentage.
- Targets: scanned by script on every screen at 412x915, 390x844 and 360x740 (no horizontal scroll at any of them). After fixes, everything interactive is at least 44px except inline text links in prose and the chart bar columns (about 44px wide at 360px; each month's numbers are also shown as text below the chart). Primary controls are 48px. Switches look 52x32 but have an invisible padded hit area of 60x48.
- Text scales: rem units, iOS Dynamic Type through `-apple-system-body`, flexible grids with no fixed widths.
- Not done in the prototype, to do in the app: focus trap inside sheets, `inert` on the background, `aria-describedby` on invalid fields, a data-table alternative for the charts.

---

## 8. Prototype notes

- Plain HTML, CSS and JS; no CDN, no external fonts, images or scripts. Opens from `file://`. Styles live only in `css/*.css`; the few `style=""` attributes carry dynamic values (progress width, split-bar share, swatch preview colours).
- Data is in memory and fictional; "today" is pinned to Wed 9 Dec 2026 so screenshots are stable. The theme and the dev toggles persist in `localStorage` (`fb.theme`, `fb.sim`, `fb.platform`).
- Month switching works for Nov and Dec 2026 only; Jul to Oct exist only as totals in the reports.
- Working in the prototype: add and edit a transaction, delete with undo, category / budget / rule edits, theme picker (presets, mode, custom accent, persistence across reload), CSV export, install banner, Android-back-closes-sheet.
- Copy is hard-coded Vietnamese in the prototype; the app uses `t()`.
- Screenshots were rendered in **Chromium on Windows**, where the system font resolves to Segoe UI, not SF Pro or Roboto, so glyph widths differ slightly from a phone. The status bar and home-indicator areas are simulated insets drawn as plain space.

---

## 9. What I could not verify

- Anything on a real iPhone or Android phone: Safari/WebKit and Firefox rendering (only Chromium was run), real safe-area values, display cutout behaviour, gesture-bar overlap, on-screen keyboard behaviour, and `100dvh` and `:has()` support on older OS versions (the donut dim effect needs `:has()`, iOS 15.4 and Chrome 105 or later; without it slices simply are not dimmed).
- iOS Dynamic Type through `font: -apple-system-body` and Android font scaling: written to the standard pattern, not exercised.
- `beforeinstallprompt`: the banner and the fallback sheet are verified visually and the install button is wired to `prompt()`, but a headless run cannot produce the real event, so the real prompt flow is untested. Installed-state detection (`display-mode: standalone`, `navigator.standalone`) is described, not implemented in the prototype.
- Push notifications, storage eviction and manifest behaviour in section 3 come from documented platform behaviour as I know it, not from a test. Check them against current docs before relying on them, in particular the iOS 7-day rule and `storage.persist()` support.
- Screen readers (VoiceOver, TalkBack): roles and labels are in place, nothing was listened to.
- Native `date` and `color` input appearance on phones.
- Colour on real panels (OLED dark mode, auto-brightness): the numbers are computed, not judged on a device.

---

## 10. Open questions for the owner

1. **App name**: is "Sổ Nhà" fine? It appears in the logo, titles and the install prompt.
2. **Income colour**: blue for income and vermilion for expense is deliberate (colour-blind safe). If you want the usual green for income, I would keep the sign and icon and accept a weaker colour-blind result; say so if you want to see it.
3. **Expense amounts in plain ink in lists** (colour only in the summary, charts and add screen): keep, or colour every expense?
4. **Charts**: the roadmap says Chart.js, the prototype draws inline SVG. SVG follows CSS variables for free and is easier to make accessible; Chart.js draws to canvas, so colours must be re-read from the computed style on every theme change. I would build 3 small SVG components unless you want the library for its animation.
5. **Hồng and Cam presets** sit close to the expense vermilion. The accent is used for buttons and the vermilion for amounts, so there is no ambiguity in use, but they look related. Keep, or move both presets further from red?
6. **Where the theme is stored**: this device only, or per person (synced, so a new phone picks it up)? Should the two of you be able to have different themes on the same household? The prototype assumes per person.
7. **Splash in dark mode**: the manifest `background_color` is static, so dark-mode users see a light splash. Accept, or use a neutral mid colour?
8. **Add screen**: do you want a "Lưu và thêm tiếp" shortcut (second button or long-press on Lưu) for entering several items in a row? Not in the prototype.
9. **Month swipe on home**: a horizontal swipe between months is a common shortcut. I left it out because a swipe must never be the only way and it would collide with Android's edge back gesture. Add it as an extra?
10. **Daily total** shows the day's net (`−450.000 ₫`). Alternatives: expense only, or both.
11. **Budget scope**: a monthly limit per category only (as in the roadmap). Do you also want a household total limit? The prototype shows a derived total, not an editable one.
12. **Install hints**: show the banner automatically from the second visit, or only from Cài đặt?
13. **Compact amounts** (`1,5tr`) on small phones in the list? The charts already use them.
14. **Category set**: confirm the default Vietnamese categories (13 visible expense categories plus one hidden example ("Du lịch"), and 5 income categories, including "Cà phê" and "Con cái").
