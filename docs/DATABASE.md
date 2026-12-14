# Sổ Nhà: database (Supabase / Postgres)

Everything lives in `public`; `auth.users` belongs to Supabase Auth. Money is a `bigint` number of dong
(no decimals). Rows are created offline with client-generated UUIDs and deleted softly (`deleted_at`),
so the other phone learns about a deletion on its next sync.

Files:

| Path                                                 | What                                              |
| ---------------------------------------------------- | ------------------------------------------------- |
| `supabase/migrations/20261209000100_schema.sql`      | tables, constraints, indexes, triggers            |
| `supabase/migrations/20261209000200_rls.sql`         | grants and Row Level Security policies            |
| `supabase/migrations/20261209000300_functions.sql`   | signup trigger and the three RPCs                 |
| `supabase/migrations/20261209000400_realtime.sql`    | adds the synced tables to the Realtime publication |
| `supabase/migrations/20261211000100_newer_edit_and_generate_from.sql` | newer edit wins; `generate_from` on rules |
| `supabase/migrations/20261211000200_savings.sql`     | savings goals and entries, with RLS and Realtime  |
| `supabase/optional/20261209000900_limit_signups.sql` | optional hardening, **not** applied automatically |
| `supabase/tests/*.test.ts`                           | Vitest + PGlite tests (run by `pnpm test`)        |
| `src/types/database.ts`                              | hand-written TypeScript types                     |

## Schema overview

| Table               | Purpose                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `profiles`          | one per auth user (created by trigger): `display_name`, per-person synced `theme` jsonb                                        |
| `households`        | the shared ledger; `created_by`, `name`                                                                                        |
| `household_members` | who belongs where. A user is in **at most one** household; a household has **at most 2** members (unique constraint + trigger) |
| `invites`           | spouse invitations. Only the SHA-256 hash of the code is stored                                                                |
| `categories`        | per household; `kind` expense/income, `icon` key, `color` slot 1..10 (the `--cat-N` design token), `hidden`, `sort_order`      |
| `transactions`      | the ledger. `id` from the client, `amount_vnd > 0`, `note <= 200` chars, `created_by` = the author                             |
| `budgets`           | monthly limits. `category_id` null = the household total                                                                       |
| `recurring_rules`   | weekly / monthly / yearly rules; clients generate the transactions                                                             |
| `savings_goals`     | funds that earmark part of the total saved: `name`, `icon`, `color`, `target_vnd > 0`, optional `target_date`                  |
| `savings_entries`   | `kind` opening (no goal, amount >= 0) or move (a goal of the same household, amount <> 0); `created_by` = the author           |

Notable constraints: a transaction/rule category must be in the **same household and of the same kind**
(composite foreign key); `unique (recurring_rule_id, recurring_date)` (plain unique index, equivalent to "where both not null" because NULLs are distinct and the two columns are checked to be null together) so two phones never duplicate a
recurring item (clients use `insert ... on conflict do nothing`); one live budget per category and one
live total per household (two partial unique indexes, because a plain unique index treats NULLs as
distinct). `updated_at` is set by a trigger from the server clock (`clock_timestamp()`), whatever the
client sends. Sync indexes are `(household_id, updated_at)` on every data table.

Behaviour I chose (you did not specify it):

- Colour is stored as a slot number `1..10`, not a hex string, so it follows the light/dark themes.
- Immutable after insert (trigger, error "column ... is immutable"): `id`, `household_id`, `created_by`, `categories.kind`, and
  a transaction's `recurring_rule_id` / `recurring_date`, a savings entry's `kind` / `goal_id`. This is what stops moving a row into another household.
- A soft-deleted recurring occurrence still occupies its `(rule, date)` slot, so a deleted item is not regenerated.
- `create_invite` refuses when the household already has 2 members, and deletes the household's earlier unused invites.
- Hard `DELETE` and `TRUNCATE` are not granted to `authenticated` and there is no delete policy: soft delete only.
  "Xoá toàn bộ dữ liệu" must be implemented as soft deletes (update) or later as an RPC.
- `created_at` may be supplied by the client (offline entry time); `updated_at` may not.
- Deleting an auth user from the dashboard fails while they own rows (`created_by` foreign keys). Intended.
- `profile.display_name` defaults to the sign-up metadata `display_name`, else the e-mail local part.

## RLS model in plain words

- Every table has RLS on. The `anon` role has **no privilege at all** on any table or function. The repo and the
  anon key are public, so anyone can call the API as `anon`: they get "permission denied".
- A signed-in user can only touch rows whose `household_id` is a household they belong to
  (`is_household_member()`), and only select / insert / update. Soft delete is an update.
- Inserting a transaction, rule or savings entry requires `created_by = your own id`: nobody can post as the spouse.
- `profiles`: you read your own and your spouse's; you update only your own, and only `display_name` and `theme`.
- `households`, `household_members`, `invites`: read-only for members. All writes go through the RPCs
  (`create_household`, `create_invite`, `accept_invite`). `invites.code_hash` is not selectable.
- RPCs are `security definer` with `search_path = ''`, check `auth.uid()` is not null, and are executable by
  `authenticated` only (`revoke all ... from public, anon` first).

RPC errors come back as the Postgres error **message**: `not_authenticated`, `already_in_household`,
`not_in_household`, `invalid_name`, `invalid_invite`, `invite_used`, `invite_expired`, `household_full`.
The invite code is 20 hex characters (80 random bits), valid 7 days, single use, matched case-insensitively.

### Classic Supabase mistakes I checked (and tests that guard them)

- RLS enabled on every table (catalog test).
- No views (so no `security_invoker` gap); a test fails if one appears.
- Every `security definer` function has a pinned `search_path` (catalog test), and references are schema-qualified.
- Policies call `(select auth.uid())`, which Postgres evaluates once per statement. The membership check
  `is_household_member(household_id)` is a `security definer` function and is evaluated per row: that is cheap for two
  users and a few thousand rows (primary-key lookup). If it ever matters, the policy can be rewritten as
  `household_id = (select household_id from public.household_members where user_id = (select auth.uid()))`, which runs
  once per statement as an initplan; it is valid because a user is in at most one household. I left the SQL as it is.
- Supabase's default privileges grant new tables/functions to `anon` and `authenticated`: the migrations revoke
  explicitly, including `TRUNCATE` (which bypasses RLS) and function `EXECUTE` (defaults to PUBLIC). A test checks
  `anon` has no privilege on any table and no executable function.
- Trigger functions are not executable by API roles (PostgREST would expose them as RPC).
- `WITH CHECK` on update, plus triggers, so a row cannot be moved to another household.
- The helper that reads `household_members` is `security definer`, so no policy recursion.

## Apply the migrations (new free Supabase project)

**With the SQL Editor** (Dashboard > SQL Editor > New query). Paste and Run each file, in this order, one at a time:

1. `supabase/migrations/20261209000100_schema.sql`
2. `supabase/migrations/20261209000200_rls.sql`
3. `supabase/migrations/20261209000300_functions.sql`
4. `supabase/migrations/20261209000400_realtime.sql`
5. `supabase/migrations/20261211000100_newer_edit_and_generate_from.sql`
6. `supabase/migrations/20261211000200_savings.sql`

A project that already runs the first five only needs file 6, once. Apply it **before** deploying
the app version that has savings: until the tables exist every sync cycle ends with an error.

Do this **before** creating accounts (migration 3 also backfills profiles for any account that already exists).
Check Table Editor: 10 tables, each showing "RLS enabled".

**With the Supabase CLI** (optional): `supabase login`, `supabase link --project-ref <ref>`, `supabase db push`.
`supabase/migrations/` is applied in file-name order; `supabase/optional/` is never touched by the CLI.

## Auth settings (Dashboard > Authentication)

1. **Providers > Email**: enabled.
2. **Confirm email**: turn **off** for a two-person setup. The trade-off: with it on, every signup needs a working
   confirmation e-mail, and the free built-in mailer is heavily rate-limited, so you can lock yourselves out; with it
   off, anybody who can sign up gets a session immediately, which is why step 5 matters.
3. **URL Configuration**: Site URL = your Cloudflare Pages address (`https://<project>.pages.dev` or your domain);
   add the same URL (and `http://localhost:5173` for development) to Redirect URLs.
4. Create the two accounts. Simplest and safest: **Authentication > Users > Add user > Create new user**, tick
   "Auto Confirm User", once for you and once for your spouse. Then turn sign-ups off right away (step 5).
   Alternative: leave sign-ups on, both of you sign up in the app, then do step 5.
5. **Anonymous sign-ins** must stay **off** (Authentication > Sign In / Providers): anonymous users get the
   `authenticated` role, and although they belong to no household and so see nothing, they could call the RPCs and
   create households.
   **Sign In / Providers (User Signups)**: turn **off "Allow new users to sign up"** once both accounts exist.
   Optionally also apply the hardening migration below as a second lock.
6. First run: you sign in, create the household (`create_household`), then in Cài đặt create an invite
   (`create_invite`) and send the link/code to your spouse. They sign in and open the link (`accept_invite`).

Copy into `.env.local` (never commit it) and into the Cloudflare Pages environment variables:

- `VITE_SUPABASE_URL`: Project Settings > API > Project URL
- `VITE_SUPABASE_ANON_KEY`: Project Settings > API > the `anon` / "publishable" key. **Never** the `service_role` / secret key.

## Optional hardening: limit signups

`supabase/optional/20261209000900_limit_signups.sql` adds a one-row table `public.signup_limit` (`max_users`, default 2)
and a trigger on `auth.users` that rejects creating more accounts than that (error `signup_limit_reached`, which the
auth server surfaces as "Database error saving new user"). Apply it like the others, in the SQL Editor, after the
three migrations. It is a second lock in case the dashboard toggle is forgotten or switched back on.

Lock-out risk: every row in `auth.users` counts, so a mistaken or typo'd signup takes a slot and your spouse cannot
register. Fix: delete the stray user (Authentication > Users), or raise the limit in the SQL Editor:
`update public.signup_limit set max_users = 3;`. To remove the lock entirely: `drop trigger limit_signups on auth.users;`.

## What I verified and what I could not

Verified by `supabase/tests` (Vitest + PGlite, a real Postgres engine in WASM):

- the migrations apply cleanly to a stand-in for Supabase (roles `anon`/`authenticated`/`service_role`, `auth.users`,
  `auth.uid()` reading `request.jwt.claims` / `request.jwt.claim.sub`, Supabase's default grants);
- RLS **is enforced** in PGlite: requests run as `SET LOCAL ROLE authenticated|anon` with JWT claims, the same way PostgREST
  does, and a non-superuser role is subject to policies (I confirmed a row filter works before relying on it, and I
  broke the migrations on purpose (RLS off, trigger removed, policy loosened) to confirm the tests then fail);
- household isolation (select/insert/update/soft-delete/move/forge `created_by`), anon denied everywhere, RPCs and the full
  invite flow, constraints, recurring idempotency, budget uniqueness, profiles, the optional signup limit.

Could not verify (no Supabase project exists, no credentials):

- the real stack: GoTrue (auth server), PostgREST (how it parses requests and exposes the schema), Realtime, the
  dashboard settings, and the e-mail flow. The harness `auth` schema is a minimal imitation, not Supabase's real one;
- that the trigger on `auth.users` is accepted by your project's `postgres` role (it normally is: it is the standard
  "create profile on signup" pattern);
- concurrency: races, deadlocks and double accepts. PGlite is a single connection, so the tests cannot run two sessions
  at once. The lock order of `create_invite` / `accept_invite` (household first, then invite) is pinned by reading the
  function source, which proves the intent, not the behaviour under load;
- the hosted `pgcrypto`/extension setup: nothing here needs an extension (codes come from `gen_random_uuid()`, hashes
  from built-in `sha256`).

After applying the migrations, a manual smoke test for the SQL Editor. Create the two users first, replace the two
placeholders with their ids (Authentication > Users), and run the whole block once. The block checks anon is denied,
that A can create a household with 19 categories, and that B cannot see them. It always ends with an error, on purpose:
**the error text `SMOKE TEST PASSED` means success**, and the error also rolls every change back (the editor would
otherwise commit them). Any other message starting with `FAIL` names the check that broke. (Use fresh accounts that are
not yet in a household: the test calls `create_household` for A inside the rolled-back block.)

```sql
do $$
declare
  a uuid := '<USER-A-UUID>';
  b uuid := '<USER-B-UUID>';
  n integer;
begin
  begin  -- all work happens in a sub-block that the final raise rolls back
    -- 1. anon is denied
    begin
      set local role anon;
      perform 1 from public.transactions;
      raise exception 'FAIL: anon could read transactions';
    exception when insufficient_privilege then
      raise notice 'ok: anon denied';
    end;
    reset role;

    -- 2. A creates a household and sees the 19 default categories
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    perform public.create_household('Smoke test');
    select count(*) into n from public.categories;
    if n <> 19 then raise exception 'FAIL: A sees % categories, expected 19', n; end if;
    raise notice 'ok: A has 19 categories';
    reset role;

    -- 3. B is not in A's household and sees nothing
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    select count(*) into n from public.categories;
    if n <> 0 then raise exception 'FAIL: B sees % categories, expected 0', n; end if;
    raise notice 'ok: B sees nothing';
    reset role;

    raise exception 'SMOKE TEST PASSED (all checks ok, changes rolled back)' using errcode = 'P0001';
  end;
end
$$;
```

## Backup

The free tier has **no point-in-time recovery** and only limited automatic backups. Until the CSV export of phase 6
exists, treat the data as unbacked-up: soft deletes protect against accidents in the app, not against losing the
project. Until then you can export tables manually (Table Editor > Export to CSV, or `pg_dump` with the connection
string from Project Settings > Database).

## Notes for the sync client

- Pull: `where household_id = ... and updated_at > :cursor order by updated_at, id`; keep the cursor from the last row you got
  and re-read the boundary instant (equal timestamps are possible). `updated_at` comes from the server clock, so a long
  transaction can in theory commit a slightly older stamp than one you already pulled; overlapping the cursor by a few
  seconds and de-duplicating by `id` is the safe pattern.
- Send `edited_at` (when the person made the change) on insert and update: the server ignores an older
  edit, except that a delete always applies.
- Push, new rows: `insert` with your own UUID and your own `created_by`.
- Push, existing rows: leave `deleted_at` out unless deleting or undoing a delete, so an old edit cannot revive a row
  (DATA-LAYER.md "Conflicts").
- Push, existing rows (including the spouse's): use `update` **without** `created_by`, `household_id` or the recurring
  columns (they are immutable). Do **not** use supabase-js `upsert` for them: it sends every column as an INSERT first,
  so the insert check `created_by = auth.uid()` rejects a row authored by the spouse, and if you set `created_by` to
  yourself the conflict path fails with "created_by is immutable". `upsert` / `insert ... on conflict (id) do nothing`
  is only safe for rows you authored yourself (`supabase/tests/sync.test.ts` pins this).
- Errors worth mapping to a friendly retry in `create_household` / `accept_invite`: `40P01` (deadlock detected) and
  `23505` (unique violation: e.g. a double tap raced itself; re-read your membership before showing an error).
- `select=*` on `invites` fails with "permission denied" through PostgREST because `code_hash` has no column grant:
  list the columns (`id,household_id,created_by,created_at,expires_at,used_by,used_at`).
- Rule-generated items (these are new rows you author, so insert is right): `insert ... on conflict (recurring_rule_id, recurring_date) do nothing`. With supabase-js:
  `.upsert(rows, { onConflict: 'recurring_rule_id,recurring_date', ignoreDuplicates: true })`. The unique index is deliberately
  a plain (non-partial) one so PostgREST can name it as the conflict target; NULLs stay distinct, so ordinary transactions
  are unaffected.
