-- تغيير الدور، أكثر من مالك، نقل الملكية، الإيقاف والطرد، النطاق، منع التصعيد، وآخر مالك
begin;
create extension if not exists pgtap with schema extensions;
select plan(66);

-- ── التجهيز: شركة أ بموقعين وقسم، وشركة ب للعزل ─────────────────────────────────
create temp table ctx as
select a.company_id as co, a.site_id as s1, b.company_id as co_b, b.site_id as sb,
       tests.create_user('مالك', null) as owner1,
       tests.create_user('مدير فرع', null) as bm,
       tests.create_user('مشرف', null) as sup,
       tests.create_user('مشرف قسم', null) as sup_d,
       tests.create_user('موظف 1', null) as w1,
       tests.create_user('موظف 2', null) as w2,
       tests.create_user('موظف قسم', null) as wd,
       tests.create_user('مدير موظفين', null) as admin_u,
       tests.create_user('جديد', null) as fresh,
       tests.create_user('مالك ب', null) as owner_b,
       tests.create_user('موظف ب', null) as w_b
from tests.create_company('شركة الفريق') a, tests.create_company('شركة أخرى') b;
alter table ctx add column s2 uuid, add column d1 uuid;
with x as (insert into public.sites (company_id, name) select co, '{"ar": "الموقع 2"}' from ctx returning id)
update ctx set s2 = (select id from x);
with x as (insert into public.departments (company_id, site_id, name) select co, s1, '{"ar": "قسم 1"}' from ctx returning id)
update ctx set d1 = (select id from x);
grant select on ctx to authenticated;

create temp table m as
select tests.add_member(owner1, co, s1, 'owner') as owner1,
       tests.add_member(bm, co, s1, 'branch_manager') as bm,
       tests.add_member(sup, co, s1, 'supervisor') as sup,
       tests.add_member(sup_d, co, s1, 'supervisor') as sup_d,
       tests.add_member(w1, co, s1, 'worker') as w1,
       tests.add_member(w2, co, s2, 'worker') as w2,
       tests.add_member(wd, co, s1, 'worker') as wd,
       tests.add_member(owner_b, co_b, sb, 'owner') as owner_b,
       tests.add_member(w_b, co_b, sb, 'worker') as w_b
from ctx;
grant select on m to authenticated;
update public.memberships set department_id = (select d1 from ctx) where id in ((select sup_d from m), (select wd from m));

-- دور مخصص يدير الموظفين ويغيّر الأدوار، لكن بلا سجل التدقيق (لاختبار منع التصعيد)
create temp table roles_x as
select (select id from public.roles where company_id = co and key = 'owner') as owner_r,
       (select id from public.roles where company_id = co and key = 'branch_manager') as bm_r,
       (select id from public.roles where company_id = co and key = 'supervisor') as sup_r,
       (select id from public.roles where company_id = co and key = 'worker') as worker_r,
       (select id from public.roles where company_id = co and key = 'auditor') as auditor_r,
       (select id from public.roles where company_id = co_b and key = 'worker') as worker_b
from ctx;
alter table roles_x add column hr_r uuid;
with x as (insert into public.roles (company_id, key, name) select co, 'custom_hr', '{"ar": "شؤون الموظفين"}' from ctx returning id)
update roles_x set hr_r = (select id from x);
-- كل الصلاحيات إلا سجل التدقيق والإعدادات
insert into public.role_permissions (company_id, role_id, permission_key)
select (select co from ctx), (select hr_r from roles_x), key from public.permissions where key not in ('audit.view', 'settings.manage');
grant select on roles_x to authenticated;
select tests.add_member(admin_u, co, s1, 'worker') from ctx;
update public.memberships set role_id = (select hr_r from roles_x) where user_id = (select admin_u from ctx);
alter table m add column admin_u uuid;
update m set admin_u = (select id from public.memberships where user_id = (select admin_u from ctx));

-- ── الصلاحيات الجديدة في المصفوفة ──────────────────────────────────────────────
select ok((select bool_and(exists (select 1 from public.role_permissions rp where rp.role_id = (select owner_r from roles_x) and rp.permission_key = k))
           from unnest(array['task.create', 'people.invite', 'people.roles', 'people.suspend', 'people.remove']) k),
  'the owner has every new permission');
select ok(exists (select 1 from public.role_permissions where role_id = (select sup_r from roles_x) and permission_key = 'people.suspend')
      and not exists (select 1 from public.role_permissions where role_id = (select sup_r from roles_x) and permission_key in ('people.remove', 'people.roles')),
  'a supervisor invites and suspends by default, but does not remove or change roles');
select tests.act_as(bm, co) from ctx;
select ok(public.i_can('task.create'), 'creating tasks is its own permission (branch manager has it)');
select tests.act_as(sup, co) from ctx;
select ok(not public.i_can('task.create'), 'a supervisor does not create tasks unless the owner turns it on');

-- ── المشرف محصور بموقعه وفريقه ─────────────────────────────────────────────────
select tests.act_as(sup, co) from ctx;
select lives_ok(format($$ select public.team_suspend(%L, 'غياب متكرر') $$, (select w1 from m)), 'a supervisor suspends a worker at their site');
select tests.act_as_admin();
select ok((select not active and suspended_at is not null and removed_at is null from public.memberships where id = (select w1 from m)),
  'the member is suspended and keeps their place');
select ok(exists (select 1 from public.audit_log where action = 'team' and entity_id = (select w1 from m)::text
                    and diff ->> 'kind' = 'suspend' and diff ->> 'reason' = 'غياب متكرر' and actor_id = (select sup from ctx)),
  'the suspension is in the audit log with the reason and the actor');
select tests.act_as(sup, co) from ctx;
select throws_ok(format($$ select public.team_suspend(%L) $$, (select w2 from m)), '42501', 'out_of_scope',
  'a supervisor cannot suspend someone at another site');
select throws_ok(format($$ select public.team_suspend(%L) $$, (select bm from m)), '42501', 'above_you',
  'a supervisor cannot suspend someone with permissions they do not have');
select throws_ok(format($$ select public.team_set_role(%L, %L) $$, (select wd from m), (select sup_r from roles_x)), '42501', 'no_permission',
  'a supervisor does not change roles without the permission');
select throws_ok(format($$ select public.team_remove(%L) $$, (select wd from m)), '42501', 'no_permission',
  'a supervisor does not remove without the permission');
select throws_ok(format($$ select public.team_suspend(%L) $$, (select sup from m)), '42501', 'self', 'nobody suspends themselves');
-- مشرف هنا ومدير فرع في موقع آخر: صلاحياته هنا صلاحيات المشرف
select tests.act_as_admin();
select tests.add_member(sup, co, s2, 'branch_manager') from ctx;
select tests.act_as(sup, co) from ctx;
select throws_ok(format($$ select public.team_suspend(%L) $$, (select bm from m)), '42501', 'above_you',
  'a branch manager elsewhere is still only a supervisor at this site');
select tests.act_as_admin();
delete from public.memberships where user_id = (select sup from ctx) and site_id = (select s2 from ctx);
select tests.act_as(sup_d, co) from ctx;
select throws_ok(format($$ select public.team_reactivate(%L) $$, (select w1 from m)), '42501', 'out_of_scope',
  'a team supervisor only manages their own team');
select lives_ok(format($$ select public.team_suspend(%L) $$, (select wd from m)), 'a team supervisor suspends a member of their team');
select lives_ok(format($$ select public.team_reactivate(%L) $$, (select wd from m)), 'and brings them back');
select tests.act_as(sup, co) from ctx;
select lives_ok(format($$ select public.team_reactivate(%L) $$, (select w1 from m)), 'a supervisor reactivates a suspended worker');
select throws_ok(format($$ select public.team_reactivate(%L) $$, (select w1 from m)), '22023', 'member_not_suspended',
  'an active member cannot be reactivated');

-- ── الترقية وتغيير الدور ───────────────────────────────────────────────────────
select tests.act_as(bm, co) from ctx;
select lives_ok(format($$ select public.team_set_role(%L, %L) $$, (select w1 from m), (select sup_r from roles_x)),
  'a branch manager promotes a worker to supervisor');
select tests.act_as_admin();
select is((select role_id from public.memberships where id = (select w1 from m)), (select sup_r from roles_x), 'the role is changed');
select ok(exists (select 1 from public.notifications where user_id = (select w1 from ctx) and kind = 'role_changed'
                    and data -> 'role' ->> 'ar' = 'المشرف'), 'the member is told their new role');
select ok(exists (select 1 from public.audit_log where action = 'team' and diff ->> 'kind' = 'role'
                    and entity_id = (select w1 from m)::text and summary ->> 'ar' like 'تغيير الدور: الموظف ← المشرف'),
  'the role change is in the audit log');
select tests.act_as(bm, co) from ctx;
select throws_ok(format($$ select public.team_set_role(%L, %L) $$, (select wd from m), (select owner_r from roles_x)), '42501', 'role_not_allowed',
  'only an owner makes someone an owner');
select throws_ok(format($$ select public.team_set_role(%L, %L) $$, (select owner1 from m), (select worker_r from roles_x)), '42501', 'above_you',
  'a branch manager cannot touch an owner');
select throws_ok(format($$ select public.team_set_role(%L, %L) $$, (select wd from m), (select hr_r from roles_x)), '42501', 'role_not_allowed',
  'a branch manager cannot give a role with people management, which they do not have');
select throws_ok(format($$ select public.team_suspend(%L) $$, (select w2 from m)), '42501', 'out_of_scope',
  'a branch manager manages their own site only');

-- ── منع التصعيد ────────────────────────────────────────────────────────────────
select tests.act_as(admin_u, co) from ctx;
select throws_ok(format($$ select public.team_set_role(%L, %L) $$, (select w2 from m), (select auditor_r from roles_x)), '42501', 'role_not_allowed',
  'nobody gives a role with a permission they do not have (the audit log)');
select throws_ok(format($$ update public.memberships set role_id = %L where id = %L $$, (select owner_r from roles_x), (select admin_u from m)),
  '42501', null, 'the role cannot be written directly (no self-promotion to owner)');
select throws_ok(format($$ update public.memberships set active = true where id = %L $$, (select w1 from m)),
  '42501', null, 'the status cannot be written directly');
select throws_ok(format($$ insert into public.memberships (company_id, user_id, site_id, role_id) values (%L, %L, %L, %L) $$,
  (select co from ctx), (select fresh from ctx), (select s1 from ctx), (select owner_r from roles_x)),
  '42501', null, 'members cannot be inserted directly');
select throws_ok(format($$ update public.roles set key = 'hr' where id = %L $$, (select owner_r from roles_x)),
  '42501', null, 'a role key cannot change (it would drop the owner protection)');
select throws_ok(format($$ insert into public.role_permissions (company_id, role_id, permission_key) values (%L, %L, 'audit.view') $$,
  (select co from ctx), (select hr_r from roles_x)), '42501', null, 'nobody adds to a role a permission they do not have');
-- الحذف الممنوع بالسياسة لا يرمي خطأ بل لا يحذف شيئاً؛ نتحقق أن الصلاحية بقيت
select lives_ok(format($$ delete from public.role_permissions where role_id = %L and permission_key = 'people.invite' $$, (select bm_r from roles_x)),
  'stripping a higher role runs without effect');
select is((select count(*)::int from (select 1 from public.role_permissions where role_id = (select bm_r from roles_x) and permission_key = 'people.invite') x),
  1, 'nobody strips a role that has more than they do');
select lives_ok(format($$ delete from public.role_permissions where role_id = %L and permission_key = 'people.suspend' $$, (select sup_r from roles_x)),
  'a people manager turns off a permission they hold for a lower role');
select lives_ok(format($$ select public.team_set_role(%L, %L) $$, (select w2 from m), (select sup_r from roles_x)),
  'a people manager promotes within their own permissions');

-- ── أكثر من مالك، ونقل الملكية، وآخر مالك ──────────────────────────────────────
select tests.act_as(owner1, co) from ctx;
select throws_ok(format($$ select public.team_suspend(%L) $$, (select owner1 from m)), '42501', 'self', 'the owner cannot suspend themselves');
select is((public.team_member_actions((select owner1 from m)) ->> 'last_owner')::boolean, true, 'the only owner is marked as the last owner');
select lives_ok(format($$ select public.team_set_role(%L, %L) $$, (select bm from m), (select owner_r from roles_x)),
  'an owner makes a second owner');
select tests.act_as(bm, co) from ctx;
select lives_ok(format($$ select public.team_set_role(%L, %L) $$, (select owner1 from m), (select bm_r from roles_x)),
  'with two owners, one can step the other down');
select throws_ok(format($$ select public.team_set_role(%L, %L) $$, (select bm from m), (select bm_r from roles_x)), '42501', 'self',
  'the last owner cannot step themselves down');
select tests.act_as_admin();
select throws_ok(format($$ update public.memberships set active = false where id = %L $$, (select bm from m)), '23514', 'last_owner',
  'even a direct database write cannot suspend the last owner');
select throws_ok(format($$ delete from public.memberships where id = %L $$, (select bm from m)), '23514', 'last_owner',
  'or delete them');
select tests.act_as(bm, co) from ctx;
select lives_ok(format($$ select public.team_transfer_ownership(%L, %L) $$, (select w2 from m), (select sup_r from roles_x)),
  'the owner transfers ownership');
select tests.act_as_admin();
select is((select array_agg(r.key order by r.key) from public.memberships x join public.roles r on r.id = x.role_id
           where x.id in ((select bm from m), (select w2 from m))), array['owner', 'supervisor'],
  'the new owner is an owner and the old owner took the chosen role');
select is((select count(*)::int from public.audit_log where action = 'team' and diff ->> 'kind' in ('ownership_in', 'ownership_out')
             and actor_id = (select bm from ctx)), 2, 'both sides of the transfer are in the audit log');
select tests.act_as(bm, co) from ctx;
select throws_ok(format($$ select public.team_transfer_ownership(%L) $$, (select w1 from m)), '42501', null,
  'a former owner cannot transfer again');

-- ── الطرد والعودة، والموقوف لا يلتف على إيقافه ─────────────────────────────────
select tests.act_as(w2, co) from ctx;
select lives_ok(format($$ select public.team_remove(%L, 'انتهى العقد') $$, (select wd from m)), 'the owner removes a member');
select tests.act_as_admin();
select ok((select not active and removed_at is not null and suspended_at is null from public.memberships where id = (select wd from m)),
  'the member is removed');
select tests.act_as(w2, co) from ctx;
select throws_ok(format($$ select public.team_reactivate(%L) $$, (select wd from m)), '22023', 'member_not_suspended',
  'a removed member comes back only with a new invite');
create temp table code as
select public.invite_create_personal((select s1 from ctx), (select worker_r from roles_x), (select wd from ctx) || '@test.tick') as c;
grant select on code to authenticated;
select tests.act_as(wd, null) from ctx;
select is(public.join_with_code((select c from code)) ->> 'status', 'joined', 'the removed member rejoins with a new invite');
select tests.act_as_admin();
select ok((select active and removed_at is null from public.memberships where id = (select wd from m)),
  'the same membership comes back');
select tests.act_as(w2, co) from ctx;
select lives_ok(format($$ select public.team_suspend(%L) $$, (select w1 from m)), 'the owner suspends a member');
create temp table team_code as
select public.invite_create_team((select s2 from ctx), (select worker_r from roles_x), 5) as c;
grant select on team_code to authenticated;
select tests.act_as(w1, null) from ctx;
select is(public.join_with_code((select c from team_code)) ->> 'error', 'suspended', 'a suspended member cannot rejoin with a team code');
select is((select company_name ->> 'ar' from public.my_suspended_companies()), 'شركة الفريق',
  'the suspended member sees which company suspended them');

-- ── حد المقاعد عند الإعادة ─────────────────────────────────────────────────────
select tests.act_as_admin();
update public.companies set seat_limit = app.seats_used(id) where id = (select co from ctx);
select tests.act_as(w2, co) from ctx;
select throws_ok(format($$ select public.team_reactivate(%L) $$, (select w1 from m)), '54000', 'seat_limit',
  'a suspended member does not come back over the seat limit');
select tests.act_as_admin();
update public.companies set seat_limit = null where id = (select co from ctx);

-- ── الدعوة في النطاق، والإضافة المباشرة ─────────────────────────────────────────
select tests.act_as(sup, co) from ctx;
select lives_ok(format($$ select public.invite_create_team(%L, %L, 3) $$, (select s1 from ctx), (select worker_r from roles_x)),
  'a supervisor invites to their own site');
select throws_ok(format($$ select public.invite_create_team(%L, %L, 3) $$, (select s2 from ctx), (select worker_r from roles_x)),
  '42501', null, 'but not to another site');
select throws_ok(format($$ select public.invite_create_team(%L, %L, 3) $$, (select s1 from ctx), (select bm_r from roles_x)),
  '42501', 'role_not_allowed', 'and not for a role above their own');
select tests.act_as(w2, co) from ctx;
select lives_ok(format($$ select public.team_add_member(%L, %L, %L) $$, (select fresh from ctx), (select s1 from ctx), (select worker_r from roles_x)),
  'an owner adds a member directly (Excel import)');
select throws_ok(format($$ select public.team_add_member(%L, %L, %L) $$, (select fresh from ctx), (select s2 from ctx), (select owner_r from roles_x)),
  '42501', 'role_not_allowed', 'ownership is never given by import');

-- ── العزل بين الشركات ──────────────────────────────────────────────────────────
select tests.act_as(owner_b, co_b) from ctx;
select throws_ok(format($$ select public.team_remove(%L) $$, (select w1 from m)), 'P0002', 'member_not_found',
  'an owner of another company cannot touch this company''s members');
select is(public.team_member_actions((select w1 from m)), null, 'and sees no actions for them');
select throws_ok(format($$ select public.team_set_role(%L, %L) $$, (select w_b from m), (select worker_r from roles_x)), '42501', 'role_not_allowed',
  'a role from another company cannot be given');

-- ── الأزرار تطابق الفحوص، والسجل إضافة فقط ──────────────────────────────────────
select tests.act_as(sup, co) from ctx;
select is(public.team_member_actions((select wd from m)) - 'roles' - 'denied',
  '{"state": "active", "last_owner": false, "role": false, "suspend": false, "reactivate": false, "remove": false, "transfer": false}'::jsonb,
  'the actions for a member are what the checks allow (the supervisor lost suspend above)');
select tests.act_as_admin();
select throws_ok($$ update public.audit_log set summary = null where action = 'team' $$, '42501', 'audit_log is append-only',
  'team changes in the audit log cannot be edited');

select * from finish();
rollback;
