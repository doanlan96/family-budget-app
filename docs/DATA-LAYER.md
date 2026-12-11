# Data layer

How Sổ Nhà reads and writes data. The contract is `src/data/types.ts`; this file explains why and
fixes the store API that screens use, so phases can be built in parallel.

## Principles

1. **Local-first.** The UI reads and writes only the local store (IndexedDB). A background sync
   engine (phase 2) moves rows to and from Supabase. A screen never calls Supabase. The app is fully
   usable with no account and no network, which is also how phase 1 ships.
2. **Rows carry their own sync state.** Client-made UUIDs, `updatedAt`, `deletedAt` (soft delete),
   and a local `dirty` flag. Nothing needs a server round trip to be created.
3. **Last push wins per row; deletes are sticky.** A row that is dirty locally is never overwritten
   by a pull; it is pushed next. A clean row always takes the server's version. Details and limits in
   "Conflicts" below.
4. **One writer per feature.** Phases 3 to 5 use the repository and the store only. Sync replaces
   what is behind `LedgerRepository` and `SyncPort`; features do not change.
5. **Money is an integer number of dong.** Dates are local calendar dates (`YYYY-MM-DD`), never
   `Date` objects across the boundary, so "today" is the user's today.

## Layers

```
screens (src/views, src/components)
   |  Pinia store: src/stores/ledger.ts  (useLedgerStore)
   |  pure helpers: src/domain/*          (money, dates, summary, budget, recurrence, reports)
   v
LedgerRepository  (src/data/types.ts)
   |-- IndexedDbRepository   production: src/data/indexedDbRepository.ts
   |-- MemoryRepository      tests and phase-1 UI work: src/data/memoryRepository.ts
   v
SyncPort (same objects)  <---- sync engine (phase 2, src/data/sync/*) ----> Supabase
```

## Store API (`useLedgerStore`, Pinia) - screens use exactly this

State: `ready: boolean`, `month: YearMonth`, `categories: Category[]` (live, sorted),
`budgets: Budget[]`, `rules: RecurringRule[]`, `transactions: Transaction[]` (live, selected month),
`error: string | null`.

Getters:
- `expenseCategories`, `incomeCategories`: visible (not hidden), sorted by `sortOrder`.
- `categoryById(id)`: also finds hidden and soft-deleted categories (old transactions still display).
- `monthSummary: { incomeVnd, expenseVnd, balanceVnd, days: DayGroup[] }`, where
  `DayGroup = { date, transactions, incomeVnd, expenseVnd, netVnd }`, days newest first.
- `lastUsedCategoryId(kind): Uuid | null`.

Actions (all `async`, all resolve after the local write is committed and state is refreshed):
- `init()`: opens the repository, seeds default categories on first run, loads the current month.
- `setMonth(ym)`, `shiftMonth(delta)`.
- `addTransaction(input)` with `{ kind, amountVnd, categoryId, occurredOn, note }` (validated: amount
  is a positive safe integer, note <= 200 chars, category exists and has the same kind); returns the row.
- `updateTransaction(id, patch)`.
- `deleteTransaction(id)`: soft delete; returns `undo(): Promise<void>` for the "Hoàn tác" toast.
- `saveCategory(input)` (create or update by `id`), `setCategoryHidden(id, hidden)`,
  `deleteCategory(id)` (soft), `reorderCategories(kind, orderedIds)`.
- Phases 3 and 4 add `setBudget(categoryId | null, limitVnd | null)` and rule CRUD to the same store
  file (the repository methods already exist).

The store listens to `repository.subscribe`, so a `remote` change (sync) refreshes the screens
exactly like a local one.

## Savings (`useSavingsStore`)

Rules and the store's contract: `docs/SAVINGS.md`. The repository adds `listSavingsGoals`,
`listSavingsEntries`, `createSavingsGoal`, `updateSavingsGoal`, `createSavingsEntry` and
`updateSavingsEntry`; `remove` / `restore` work on both tables. No local write may push a goal's
balance below zero (`insufficient_balance`), but rows pulled from sync are applied as they are, so
two offline withdrawals can leave a negative balance. IndexedDB version 2 holds `savings_goals` and
`savings_entries`.

## Pure helpers (`src/domain`, no Vue, no IO, fully unit tested)

- `money.ts`: `formatVnd(n)` -> `45.000 ₫`, `formatSignedVnd`, `formatCompactVnd` (`1,5tr`), `parseAmountInput`.
- `dates.ts`: `toIsoDate(Date)`, `today()`, `monthOf(date)`, `monthRange(ym)`, `addMonths`, Vietnamese
  labels (`Thứ Ba, 9 tháng 12`, `Hôm nay`, `Hôm qua`), weekday helpers. Uses the local calendar.
- `summary.ts`: `summarizeMonth(transactions)`.
- `budget.ts` (phase 3): spend per category, status `ok | warning (>= 80%) | over`.
- `recurrence.ts` (phase 4): `occurrencesBetween(rule, from, to)`, `nextRun(rule, after)`; month-end
  clamping (the 31st in a 30-day month), leap years, `endOn`, inactive rules.
- `reports.ts` (phase 5): category totals, per-month income/expense, trends.
- `savings.ts`: effective opening, goal balances and progress, total saved, month-end totals.

## Sync (phase 2) - decisions already taken

- Pull: per table, rows with `updated_at > cursor` (cursor stored locally), plus Supabase Realtime
  to trigger an immediate pull. Push: dirty rows, `update` for rows that exist remotely and
  `insert ... on conflict do nothing` for new ones (never `upsert` onto another author's row: the
  database forbids changing `created_by`). Recurring occurrences use insert with `ignoreDuplicates`.
- `createdBy: null` rows are stamped with `auth.uid()` at first push (`adoptLocalAuthor`).
- First login with local data: create or join the household first (see "First login" below).
- The theme syncs through `profiles.theme` via the existing `src/theme/sync.ts` seam.
- Failures never lose data: a failed push leaves rows dirty; retries use backoff; `40P01` and
  `23505` from RPCs map to a friendly retry.

### Conflicts (what really happens)

- **The newer edit wins, for the whole row** (not per field). Every push carries `edited_at`, the
  moment the person made the change; the server ignores an update older than what it holds
  (trigger `keep_newer_edit`) and the phone that sent it pulls the stored row. So a phone that was
  offline for a week does not overwrite a newer edit, as long as its clock is right. The ignored
  change is dropped without warning. A generated recurring item nobody touched counts as older
  than every edit.
- Clocks: a future `edited_at` is cut to the server's time, and an edit of a row is always stamped
  later than the row the person was looking at, so a slow phone clock does not lose such edits.
  Two offline edits made on phones whose clocks disagree can still be ordered wrongly: a phone
  whose clock runs ahead can win with an older edit.
- Pulls never compare clocks: `updated_at` is the server's own, and a clean local row takes
  whatever the server returns.
- **A delete is never undone by accident, and never lost.** An update of a live row does not send
  `deleted_at`, so editing a row the other phone deleted leaves it deleted. A delete applies even
  when it is older than the stored edit (the newer values are kept on the deleted row).
  `deleted_at: null` is sent only when the user tapped "Hoàn tác" (`restore`) on this phone and that
  has not been pushed yet. An undo with no other unpushed edit sends only that, never old values.
- A generated recurring item has an id derived from `ruleId|date`, so both phones create the same
  row. A copy nobody touched on this phone only ever inserts; if the server already has it, the
  server's version (edited or deleted) replaces it. A copy edited or deleted before its first push
  follows the rules above.
- Two budgets for the same category: the one already on the server is kept.

### First login

The binding (user id, household id, finished) is stored in the local database next to the data, so
an evicted database onboards again, and data that belongs to another account is refused
(`account_mismatch`) as long as that data exists.

- A local category matching a household category by `(kind, name)` is merged into it, and local
  entries are rewritten to the household's id. For custom categories the household's icon, colour,
  order and visibility are kept.
- Changes made to a default category before logging in are carried over only where the household
  has not made its own: icon, colour and hidden while the household still has the default value;
  order only while no default has been reordered; a delete only while that category is untouched
  and the household has no transactions, budgets or rules at all. Otherwise the household wins.
- An unmatched local category is dropped only if the household already has categories and it is a
  default (same name, icon, colour, order, visibility, not deleted) that nothing local uses: the
  household renamed or deleted it. Everything else is pushed as new.
- Limit: a **renamed** default cannot be told apart from a custom category, so it is pushed as new
  and the household keeps the default with the original name too.

## Testing

Repository contract tests run against both implementations with the same suite (`fake-indexeddb`
for IndexedDB). Store tests use `MemoryRepository`. Sync tests use a fake in-memory server that
implements the same push/pull semantics as the schema (soft delete, immutability, unique
occurrence). Nothing in the test suite touches the network.
