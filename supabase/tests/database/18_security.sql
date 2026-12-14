-- تدقيق أمني على الكتالوج (ASVS V4/V8/V14): يفشل أي ترحيل مستقبلي يفتح ثغرة من هذه.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

select is(
  (select array_agg(c.relname order by c.relname)::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  null, 'every table in public has row-level security on');

select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity and not exists (select 1 from pg_policy p where p.polrelid = c.oid)),
  array['join_attempts', 'operation_keys', 'push_outbox', 'readiness_jobs', 'task_counters'],
  'only internal queues and counters have no policy (closed to every client)');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'm') and has_table_privilege('anon', c.oid, 'select')),
  0, 'a visitor without a session reads no table');

select is(
  (select array_agg(p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
  null, 'a visitor without a session calls no function');

select is(
  (select array_agg(n.nspname || '.' || p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'app') and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  null, 'every SECURITY DEFINER function pins its search_path');

select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('push_claim', 'push_done', 'invite_preview', 'custom_access_token_hook', 'demo_reset', 'user_id_for_email', 'demo_person_user',
                                   'kiosk_roster', 'kiosk_open', 'kiosk_act', 'kiosk_close')
     and has_function_privilege('authenticated', p.oid, 'execute')),
  null, 'server-only functions are closed to signed-in users');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app' and c.relkind = 'r'
     and (has_table_privilege('authenticated', c.oid, 'select') or has_table_privilege('anon', c.oid, 'select'))),
  0, 'internal tables in app are not readable by clients');

select is(
  (select array_agg(id order by id) from storage.buckets where public),
  array['company-assets'], 'only company logos are public; photos stay private');

select ok(
  not exists (select 1 from pg_namespace n where n.nspname = 'tests' and has_schema_privilege('anon', n.oid, 'usage')),
  'test helpers are not reachable without a session');

select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname in ('demo_wipe', 'demo_reseed') and has_function_privilege('authenticated', p.oid, 'execute')),
  null, 'the demo wipe and reseed run only on the server');

select * from finish();
rollback;
