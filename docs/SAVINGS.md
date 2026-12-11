# Savings

Approved by the owner on 2026-12-11.

## Rules
- **Total saved** = opening amount + (income - expense) of live transactions with
  `opening.occurredOn <= occurredOn <= today`. With no opening: all transactions up to today.
- A **goal** (fund) only earmarks part of the total. Moving money into a goal is NOT an expense and
  never creates a transaction.
- **Goal balance** = sum of its live moves (withdrawals are negative). **Unallocated** = total -
  sum of live goals' balances. It may be negative (spent after earmarking): show a warning.
- A withdrawal cannot exceed the goal's balance. Deleting a goal returns its money to unallocated.

## Data (same sync rules as the other tables: soft delete, edited_at, newer edit wins)
Server migration: a new file in `supabase/migrations/`; never edit the existing ones.

`savings_goals`: id, name (1..40), icon, color (1..10), target_vnd (> 0), target_date (nullable).

`savings_entries`: id, kind `'opening' | 'move'`, goal_id, amount_vnd, occurred_on, note (<= 200),
created_by, created_at. `opening`: goal_id null, amount >= 0. `move`: goal_id not null (same
household), amount <> 0. Immutable: kind, goal_id, created_by.
More than one opening row may exist (two phones set it offline): the effective one is the live row
set last (`editedAt`, not the push time; ties by id). Editing the opening updates the effective row.

RLS, grants, triggers and realtime publication follow the existing data tables.

## Local store
IndexedDB goes to version 2 and adds the two object stores. The version 1 upgrade step must keep
creating only the original four stores, and existing v1 data must survive the upgrade (test it).
Push and pull order: goals before entries.

## UI-facing store (`src/stores/savings.ts`, Pinia `useSavingsStore`)
State/getters: `ready`, `total`, `unallocated`, `opening` ({ amountVnd, date } | null),
`goals` (each: goal fields + `balanceVnd`, `progress` 0..1), `monthly` (list of
{ month: 'YYYY-MM', totalVnd } at each month end, oldest first, from the opening or first
transaction to the current month, at most 24), `entriesOf(goalId)` newest first.
Actions: `init()`, `setOpening(amountVnd, date)`, `saveGoal(input)` (create or update),
`deleteGoal(id)`, `restoreGoal(id)`, `move(goalId, signedAmountVnd, date, note)`,
`removeEntry(id)`, `restoreEntry(id)`. Errors surface as `DataError` with a Vietnamese message,
like the ledger store. It refreshes on local and remote changes.

## Screens
A fifth bottom tab "Tiết kiệm" (`/savings`): total and unallocated, opening amount editor, monthly
trend (hand-built SVG, follow the existing report charts), goals with progress. Goal screen: target,
balance, deposit / withdraw, history, edit, delete with undo.
Out of scope: interest, bank accounts, CSV of savings.
