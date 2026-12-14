-- الأدوار المخصصة بلا تصعيد للصلاحيات، والحقول المخصصة المتحقق منها.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('مالك', '+966500000071') as owner_u,
       tests.create_user('مشرف', '+966500000072') as super_u,
       tests.create_user('موظف', '+966500000073') as worker_u
from tests.create_company('شركة الأدوار') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(super_u, co, site, 'supervisor') from ctx;
select tests.add_member(worker_u, co, site, 'worker') from ctx;

-- ── الأدوار المخصصة ───────────────────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
select lives_ok(
  format($$ insert into public.roles (company_id, key, name) values (%L, 'custom_driver', '{"ar": "سائق", "en": "Driver"}') $$, (select co from ctx)),
  'an owner can create a custom role'
);
select lives_ok(
  format($$ insert into public.role_permissions (company_id, role_id, permission_key)
            select %L, id, 'task.execute' from public.roles where key = 'custom_driver' $$, (select co from ctx)),
  'an owner can give the custom role permissions'
);
select throws_ok(
  format($$ insert into public.roles (company_id, key, name, is_system) values (%L, 'fake_owner', '{"ar": "س"}', true) $$, (select co from ctx)),
  '42501', null, 'nobody can create a system role'
);
-- المالك يمنح المشرف إدارة الموظفين
insert into public.role_permissions (company_id, role_id, permission_key)
select co, r.id, 'people.manage' from ctx, public.roles r where r.company_id = co and r.key = 'supervisor';

-- المشرف صار يدير الموظفين، لكنه لا يملك settings.manage ولا audit.view
select tests.act_as(super_u, co) from ctx;
select throws_ok(
  format($$ insert into public.role_permissions (company_id, role_id, permission_key)
            select %L, id, 'settings.manage' from public.roles where key = 'supervisor' $$, (select co from ctx)),
  '42501', null, 'a supervisor cannot grant themselves a permission they do not hold'
);
select throws_ok(
  format($$ insert into public.role_permissions (company_id, role_id, permission_key)
            select %L, id, 'audit.view' from public.roles where key = 'custom_driver' $$, (select co from ctx)),
  '42501', null, 'nor grant it to any other role'
);
select lives_ok(
  format($$ insert into public.role_permissions (company_id, role_id, permission_key)
            select %L, id, 'task.approve' from public.roles where key = 'custom_driver' $$, (select co from ctx)),
  'but can grant a permission they hold'
);

select tests.act_as(worker_u, co) from ctx;
select throws_ok(
  format($$ insert into public.roles (company_id, key, name) values (%L, 'custom_x', '{"ar": "س"}') $$, (select co from ctx)),
  '42501', null, 'a worker cannot create roles'
);

-- ── الحقول المخصصة ────────────────────────────────────────────────────────
select tests.act_as_admin();
insert into public.custom_field_defs (company_id, entity, key, label, type, options)
select co, 'person', 'permit_no', '{"ar": "رقم التصريح"}'::public.i18n_text, 'text', '[]'::jsonb from ctx
union all select co, 'person', 'permit_expiry', '{"ar": "انتهاء التصريح"}', 'date', '[]' from ctx
union all select co, 'person', 'shift', '{"ar": "المناوبة"}', 'select', '["morning", "night"]' from ctx;

select tests.act_as(owner_u, co) from ctx;
select lives_ok(
  format($$ update public.memberships set custom = '{"permit_no": "A-12", "permit_expiry": "2027-01-31", "shift": "night"}' where user_id = %L $$, (select worker_u from ctx)),
  'valid custom values are saved'
);
select throws_ok(
  format($$ update public.memberships set custom = '{"shift": "evening"}' where user_id = %L $$, (select worker_u from ctx)),
  '23514', null, 'a choice outside the list is rejected'
);
select throws_ok(
  format($$ update public.memberships set custom = '{"permit_expiry": "2026-02-30"}' where user_id = %L $$, (select worker_u from ctx)),
  '23514', null, 'an impossible date is rejected'
);
select throws_ok(
  format($$ update public.memberships set custom = '{"salary": 9000}' where user_id = %L $$, (select worker_u from ctx)),
  '23514', null, 'a field that is not defined is rejected'
);
select throws_ok(
  format($$ insert into public.custom_field_defs (company_id, entity, key, label, type) values (%L, 'site', 'zone', '{"ar": "المنطقة"}', 'select') $$, (select co from ctx)),
  '23514', null, 'a choice field needs at least one option'
);

select * from finish();
rollback;
