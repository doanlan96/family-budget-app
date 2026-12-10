-- So Nha: Realtime. postgres_changes only streams tables that are in this publication; without it
-- the app falls back to polling. Row Level Security still applies: a subscriber only receives rows
-- it may select. Safe to run more than once.
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array[
    'categories', 'transactions', 'budgets', 'recurring_rules', 'household_members', 'profiles'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
