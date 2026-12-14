-- So Nha: savings (docs/SAVINGS.md). Two data tables that follow the existing ones: client UUIDs,
-- soft delete, newer edit wins, members select / insert / update, no DELETE.
-- Run once, after 20261211000100.

-- ---------------------------------------------------------------------------
-- savings_goals
-- ---------------------------------------------------------------------------
create table public.savings_goals (
  id uuid primary key,  -- supplied by the client (offline-first)
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  icon text not null check (char_length(icon) between 1 and 32),
  color smallint not null check (color between 1 and 10),
  target_vnd bigint not null check (target_vnd > 0),
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  edited_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  -- target of the composite foreign key (same household)
  constraint savings_goals_household_id_key unique (household_id, id)
);
create index savings_goals_sync_idx on public.savings_goals (household_id, updated_at);

-- ---------------------------------------------------------------------------
-- savings_entries
-- ---------------------------------------------------------------------------
create table public.savings_entries (
  id uuid primary key,  -- supplied by the client (offline-first)
  household_id uuid not null references public.households (id) on delete cascade,
  kind text not null check (kind in ('opening', 'move')),
  goal_id uuid,
  amount_vnd bigint not null,
  occurred_on date not null,
  note text not null default '' check (char_length(note) <= 200),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  edited_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  -- opening: money held before the ledger, no goal. move: into (+) or out of (-) a goal.
  constraint savings_entries_kind_shape check (
    (kind = 'opening' and goal_id is null and amount_vnd >= 0)
    or (kind = 'move' and goal_id is not null and amount_vnd <> 0)
  ),
  -- MATCH SIMPLE: not checked for the opening row (goal_id null)
  constraint savings_entries_goal_fk
    foreign key (household_id, goal_id) references public.savings_goals (household_id, id)
);
create index savings_entries_sync_idx on public.savings_entries (household_id, updated_at);
create index savings_entries_goal_idx on public.savings_entries (goal_id);

-- ---------------------------------------------------------------------------
-- Triggers (alphabetical order: *_immutable, *_keep_newer, *_updated_at)
-- ---------------------------------------------------------------------------
create trigger savings_goals_updated_at
  before insert or update on public.savings_goals
  for each row execute function public.set_updated_at();
create trigger savings_goals_immutable
  before update on public.savings_goals
  for each row execute function public.forbid_column_change('id', 'household_id');
create trigger savings_goals_keep_newer
  before insert or update on public.savings_goals
  for each row execute function public.keep_newer_edit();

create trigger savings_entries_updated_at
  before insert or update on public.savings_entries
  for each row execute function public.set_updated_at();
create trigger savings_entries_immutable
  before update on public.savings_entries
  for each row execute function public.forbid_column_change('id', 'household_id', 'created_by', 'kind', 'goal_id');
create trigger savings_entries_keep_newer
  before insert or update on public.savings_entries
  for each row execute function public.keep_newer_edit();

-- ---------------------------------------------------------------------------
-- Privileges and Row Level Security (no DELETE and no TRUNCATE)
-- ---------------------------------------------------------------------------
revoke all on table public.savings_goals, public.savings_entries from public, anon, authenticated;
grant select, insert, update on public.savings_goals to authenticated;
grant select, insert, update on public.savings_entries to authenticated;

alter table public.savings_goals enable row level security;
alter table public.savings_entries enable row level security;

create policy savings_goals_select on public.savings_goals
  for select to authenticated using (public.is_household_member(household_id));
create policy savings_goals_insert on public.savings_goals
  for insert to authenticated with check (public.is_household_member(household_id));
create policy savings_goals_update on public.savings_goals
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy savings_entries_select on public.savings_entries
  for select to authenticated using (public.is_household_member(household_id));
create policy savings_entries_insert on public.savings_entries
  for insert to authenticated
  with check (public.is_household_member(household_id) and created_by = (select auth.uid()));
create policy savings_entries_update on public.savings_entries
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['savings_goals', 'savings_entries'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
