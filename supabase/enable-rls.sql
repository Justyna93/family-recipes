-- Enable Row-Level Security on all public tables.
--
-- Deliberately creates NO policies. Every query in this app runs server-side
-- with SUPABASE_SERVICE_ROLE_KEY, and the service_role bypasses RLS, so the
-- app is unaffected. With RLS on and no policies, the anon key (which anyone
-- with the project URL can read from the network tab) gets zero rows and
-- cannot insert, update, or delete.
--
-- Do not add policies unless a browser client is introduced. Auth here is
-- NextAuth, not Supabase Auth, so auth.uid() is always NULL and any policy
-- referencing it would be meaningless.
--
-- Run in: Supabase Dashboard -> SQL Editor.

alter table public.recipes   enable row level security;
alter table public.meal_plan enable row level security;

-- Defense in depth: remove the table-level grants PostgREST relies on, so the
-- anon and authenticated roles are blocked before RLS is even consulted.
revoke all on public.recipes   from anon, authenticated;
revoke all on public.meal_plan from anon, authenticated;

-- Future tables: Supabase's default privileges grant everything to anon and
-- authenticated on each new table, so one created later would arrive wide open.
-- This changes that default for tables created by this role (postgres, which is
-- what the SQL editor and dashboard use).
--
-- RLS itself cannot be defaulted -- there is no ALTER DEFAULT PRIVILEGES
-- equivalent for it -- so a new table still needs its own
-- "enable row level security" line above.
alter default privileges in schema public revoke all on tables from anon, authenticated;
