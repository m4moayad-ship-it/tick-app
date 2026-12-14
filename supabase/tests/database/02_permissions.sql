-- الصلاحيات الدقيقة (البرومبت §4): كل دور يفعل ما يُسمح له فقط.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('المالك', '+966500000011') as owner_u,
       tests.create_user('المدير', '+966500000012') as manager_u,
       tests.create_user('الموظف', '+966500000013') as worker_u,
       tests.create_user('المدقق', '+966500000014') as auditor_u
from tests.create_company('شركة الاختبار') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(manager_u, co, site, 'branch_manager') from ctx;
select tests.add_member(worker_u, co, site, 'worker') from ctx;
select tests.add_member(auditor_u, co, site, 'auditor') from ctx;

select is((select count(*) from public.roles where company_id = (select co from ctx) and is_system), 6::bigint,
  'a new company gets the six default roles');

-- ── الموظف ────────────────────────────────────────────────────────────────────
select tests.act_as(worker_u, co) from ctx;
select ok(app.has_permission('task.execute'), 'worker can execute tasks');
select ok(not app.has_permission('readiness.override'), 'worker cannot override readiness');
select is_empty($$ update public.company_settings set terms = '{"task": {"ar": "x"}}' returning 1 $$,
  'worker cannot change company settings');
select is_empty($$ select 1 from public.audit_log $$, 'worker cannot read the audit log');

-- ── المدير ────────────────────────────────────────────────────────────────────
select tests.act_as(manager_u, co) from ctx;
select lives_ok(
  format($$ update public.sites set radius_m = 200 where company_id = %L $$, (select co from ctx)),
  'branch manager can change site settings'
);
select ok(not app.has_permission('people.manage'), 'branch manager cannot manage people and permissions');

-- ── المالك: لا يمكن لأحد سحب صلاحيات المالك فيقفل الشركة ─────────────────────
select tests.act_as(owner_u, co) from ctx;
select is_empty(
  format($$ delete from public.role_permissions where role_id = (select id from public.roles where company_id = %L and key = 'owner') returning 1 $$, (select co from ctx)),
  'owner permissions cannot be removed'
);
select lives_ok(
  format($$ delete from public.role_permissions where permission_key = 'task.cancel' and role_id = (select id from public.roles where company_id = %L and key = 'supervisor') $$, (select co from ctx)),
  'owner can remove a supervisor permission'
);

-- ── المدقق ────────────────────────────────────────────────────────────────────
select tests.act_as(auditor_u, co) from ctx;
select isnt_empty($$ select 1 from public.audit_log $$, 'auditor can read the audit log');

-- ── التفضيلات: لا يمكن تفعيل عضوية لا تخصني ──────────────────────────────────
select tests.act_as(worker_u, co) from ctx;
select throws_ok(
  format($$ insert into public.user_preferences (user_id, active_membership_id) values (%L, (select id from public.memberships where user_id = %L)) $$,
         (select worker_u from ctx), (select owner_u from ctx)),
  '42501', null, 'cannot activate someone else''s membership'
);

select * from finish();
rollback;
