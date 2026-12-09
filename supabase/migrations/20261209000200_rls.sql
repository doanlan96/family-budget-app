-- So Nha: privileges and Row Level Security.
-- The repo is public and the anon key is public by design: this file is the real protection.

-- Supabase's default privileges hand every new table/function/sequence in public to anon and
-- authenticated. Turn that off for objects created from now on, then be explicit for what exists.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- ---------------------------------------------------------------------------
-- Helpers used by policies. SECURITY DEFINER so they read household_members without
-- going through its own RLS (no recursion). search_path is pinned to '' and every
-- reference is schema-qualified.
-- ---------------------------------------------------------------------------
create function public.is_household_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members m
    where m.household_id = hid
      and m.user_id = (select auth.uid())
  );
$$;

create function public.shares_household_with(other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members me
    join public.household_members them on them.household_id = me.household_id
    where me.user_id = (select auth.uid())
      and them.user_id = other_user
  );
$$;

revoke all on function public.is_household_member(uuid) from public, anon;
revoke all on function public.shares_household_with(uuid) from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.shares_household_with(uuid) to authenticated;

-- Trigger functions are never meant to be called directly (and PostgREST would expose them as RPC).
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.forbid_column_change() from public, anon, authenticated;
revoke all on function public.enforce_household_member_limit() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Table privileges (least privilege; no DELETE and no TRUNCATE for anyone but service_role)
-- ---------------------------------------------------------------------------
revoke all on table
  public.profiles, public.households, public.household_members, public.invites,
  public.categories, public.transactions, public.budgets, public.recurring_rules
from public, anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, theme) on public.profiles to authenticated;

grant select on public.households to authenticated;
grant select on public.household_members to authenticated;
-- code_hash is deliberately not selectable
grant select (id, household_id, created_by, created_at, expires_at, used_by, used_at)
  on public.invites to authenticated;

grant select, insert, update on public.categories to authenticated;
grant select, insert, update on public.transactions to authenticated;
grant select, insert, update on public.budgets to authenticated;
grant select, insert, update on public.recurring_rules to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security on EVERY table
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.invites enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.recurring_rules enable row level security;

-- profiles: your own and your co-member's; update only your own (rows are created by a trigger)
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_household_with(id));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- households / members / invites: read-only for members; writes only through RPC
create policy households_select on public.households
  for select to authenticated
  using (public.is_household_member(id));
create policy household_members_select on public.household_members
  for select to authenticated
  using (public.is_household_member(household_id));
create policy invites_select on public.invites
  for select to authenticated
  using (public.is_household_member(household_id));

-- data tables: members select / insert / update (soft delete = update). No delete policy.
create policy categories_select on public.categories
  for select to authenticated using (public.is_household_member(household_id));
create policy categories_insert on public.categories
  for insert to authenticated with check (public.is_household_member(household_id));
create policy categories_update on public.categories
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy budgets_select on public.budgets
  for select to authenticated using (public.is_household_member(household_id));
create policy budgets_insert on public.budgets
  for insert to authenticated with check (public.is_household_member(household_id));
create policy budgets_update on public.budgets
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy transactions_select on public.transactions
  for select to authenticated using (public.is_household_member(household_id));
create policy transactions_insert on public.transactions
  for insert to authenticated
  with check (public.is_household_member(household_id) and created_by = (select auth.uid()));
create policy transactions_update on public.transactions
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy recurring_rules_select on public.recurring_rules
  for select to authenticated using (public.is_household_member(household_id));
create policy recurring_rules_insert on public.recurring_rules
  for insert to authenticated
  with check (public.is_household_member(household_id) and created_by = (select auth.uid()));
create policy recurring_rules_update on public.recurring_rules
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- Moving a row to another household, or changing created_by, is blocked by the
-- *_immutable triggers from the schema migration (a policy alone cannot compare old and new).
