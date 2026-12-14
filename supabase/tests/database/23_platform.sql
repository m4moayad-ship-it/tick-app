-- لوحة مسؤول المنصة: إنشاء الشركات، حد المقاعد، الإيقاف، أوضاع الوصول، والطوارئ المسجّل دائماً
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

create temp table ctx as
select tests.create_user('مسؤول المنصة', null) as admin,
       tests.create_user('مدير الشركة', null) as boss,
       tests.create_user('موظف 1', null) as w1,
       tests.create_user('موظف 2', null) as w2,
       tests.create_user('موظف 3', null) as w3;
grant select on ctx to authenticated;
insert into public.platform_admins (user_id) select admin from ctx;

-- ── لا أحد غير مسؤول المنصة ينشئ شركة أو يرى لوحتها ─────────────────────────────
select tests.act_as(boss, null) from ctx;
select throws_ok($$ select public.create_company('X', 'general', '[{"name": "1"}]', '{"days": [0], "start": "08:00", "end": "16:00"}') $$,
  '42501', null, 'create_company is denied to non-admins');
select throws_ok($$ select * from public.platform_companies() $$, '42501', null, 'the company list is denied to non-admins');
select is((select count(*) from public.platform_admins), 0::bigint, 'nobody else sees the platform admin list');
select throws_ok(format($$ insert into public.platform_admins (user_id) values (%L) $$, (select boss from ctx)), '42501', null,
  'a user cannot make themselves platform admin');

select tests.act_as_mfa(admin, null) from ctx;
create temp table co as
select public.create_company('شركة العقد', 'offices', '[{"name": "المكتب"}]', '{"days": [0, 1], "start": "09:00", "end": "17:00"}', 2) as id;
grant select on co to authenticated;
create temp table inv as select public.platform_invite_manager((select id from co), (select boss from ctx) || '@test.tick') as c;
grant select on inv to authenticated;
select is((select count(*) from public.platform_companies() where id = (select id from co)), 1::bigint, 'the admin lists the new company');
select tests.act_as(boss, null) from ctx;
select is(public.join_with_code((select c from inv)) ->> 'status', 'joined', 'the company manager joins as owner');

-- ── حد المقاعد (2) ─────────────────────────────────────────────────────────────
select tests.act_as(boss, (select id from co)) from ctx;
select is(public.company_seats(), '{"used": 1, "limit": 2}'::jsonb, 'the manager sees seats used of the limit');
create temp table team as
select public.invite_create_team((select s.id from public.sites s limit 1), (select id from public.roles where key = 'worker'), 10, 7) as c;
grant select on team to authenticated;
select tests.act_as(w1, null) from ctx;
select is(public.join_with_code((select c from team)) ->> 'status', 'pending', 'a request while seats are free');
select tests.act_as(w2, null) from ctx;
select is(public.join_with_code((select c from team)) ->> 'status', 'pending', 'a second request');
select tests.act_as(boss, (select id from co)) from ctx;
select isnt(public.join_request_decide((select id from public.join_requests where user_id = (select w1 from ctx)), true), null,
  'the first approval fills the last seat');
select throws_ok(format($$ select public.join_request_decide(%L, true) $$, (select id from public.join_requests where user_id = (select w2 from ctx))),
  '54000', null, 'approval is blocked when the company is full');
select throws_ok($$ select public.invite_create_team((select s.id from public.sites s limit 1), (select id from public.roles where key = 'worker'), 5, 7) $$,
  '54000', null, 'new invites are blocked when the company is full');
-- الإضافة المباشرة صارت عبر team_add_member (الإدراج المباشر ممنوع)، والحد يُفرض فيها أيضاً
select throws_ok(format($$ select public.team_add_member(%L, (select s.id from public.sites s limit 1), (select r.id from public.roles r where r.key = 'worker')) $$,
  (select w3 from ctx)), '54000', null, 'a direct add cannot pass the limit either');
select tests.act_as(w3, null) from ctx;
select is(public.join_with_code((select c from team)) ->> 'error', 'company_full', 'joining says the company is full');

-- مسؤول المنصة عضو ظاهر بدور "مسؤول المنصة" لا يُحسب في المقاعد
select tests.act_as(boss, (select id from co)) from ctx;
insert into public.roles (company_id, key, name) select id, 'custom_platform', '{"ar": "مسؤول المنصة", "en": "Platform admin"}' from co;
select lives_ok(format($$ select public.team_add_member(%L, (select s.id from public.sites s limit 1), (select r.id from public.roles r where r.key = 'custom_platform')) $$,
  (select admin from ctx)), 'the platform admin can be a normal visible member, outside the seat count');
select is((public.company_seats() ->> 'used')::int, 2, 'seats still count only the staff');

select tests.act_as_mfa(admin, null) from ctx;
select lives_ok(format($$ select public.platform_set_company(%L, 5, 'active') $$, (select id from co)), 'the admin raises the limit');
select tests.act_as(boss, (select id from co)) from ctx;
select isnt(public.join_request_decide((select id from public.join_requests where user_id = (select w2 from ctx)), true), null,
  'approval works again after the limit is raised');
select throws_ok(format($$ update public.companies set seat_limit = 999 where id = %L $$, (select id from co)), '42501', null,
  'the company cannot change its own seat limit');

-- ── الوصول: بإذن فقط، وإذن ينتهي، وطوارئ مسجّل ─────────────────────────────────
select tests.act_as_admin();
delete from public.company_access_grants where company_id = (select id from co);
select tests.act_as_mfa(admin, null) from ctx;
select throws_ok(format($$ select public.platform_enter_company(%L) $$, (select id from co)), '42501', null,
  'on-request mode without a grant blocks normal access');
select tests.act_as(boss, (select id from co)) from ctx;
select lives_ok($$ select public.access_grant(24) $$, 'the manager grants 24 hours');
select tests.act_as_mfa(admin, null) from ctx;
select lives_ok(format($$ select public.platform_enter_company(%L) $$, (select id from co)), 'access works with a grant');
select tests.act_as_mfa(admin, (select id from co)) from ctx;
select ok(app.has_permission('people.manage'), 'a valid visit has full permissions');
select tests.act_as_admin();
update public.company_access_grants set created_at = now() - interval '25 hours', expires_at = now() - interval '1 hour'
where company_id = (select id from co);
delete from public.platform_visits;
select tests.act_as_mfa(admin, null) from ctx;
select throws_ok(format($$ select public.platform_enter_company(%L) $$, (select id from co)), '42501', null,
  'an expired grant no longer allows access');
select throws_ok(format($$ select public.platform_enter_company(%L, '', true) $$, (select id from co)), '22023', null,
  'emergency access needs a written reason');
select throws_ok(format($$ select public.platform_enter_company(%L, 'تعطل الجداول عند العميل', true) $$, (select id from co)), '42501', null,
  'emergency access needs the password confirmed first');
select tests.act_as_admin();
update auth.users set encrypted_password = extensions.crypt('admin-pass-15', extensions.gen_salt('bf')) where id = (select admin from ctx);
select tests.act_as_mfa(admin, null) from ctx;
select is(public.platform_reauth('admin-pass-15') ->> 'ok', 'true', 'the password is confirmed');
select lives_ok(format($$ select public.platform_enter_company(%L, 'تعطل الجداول عند العميل', true) $$, (select id from co)),
  'emergency access works in on-request mode');
select tests.act_as(boss, (select id from co)) from ctx;
select is((select count(*) from public.audit_log where action = 'platform_access' and summary ->> 'ar' = 'دخول طوارئ من مسؤول المنصة'
             and diff ->> 'reason' = 'تعطل الجداول عند العميل'), 1::bigint, 'the emergency entry and its reason are in the company audit log');
select is((select count(*) from public.notifications where kind <> 'join_request'), 0::bigint, 'no notification is sent to the company');
select tests.act_as_admin();
select throws_ok($$ delete from public.audit_log where action = 'platform_access' $$, '42501', null, 'nobody can delete the entry');
select throws_ok($$ update public.audit_log set summary = '{"ar": "x"}' where action = 'platform_access' $$, '42501', null,
  'nobody can edit the entry');

-- ── الإيقاف عند انتهاء العقد ───────────────────────────────────────────────────
select tests.act_as_mfa(admin, null) from ctx;
select public.platform_set_company((select id from co), 5, 'suspended');
select tests.act_as_admin();
select is(public.custom_access_token_hook(jsonb_build_object('user_id', (select boss from ctx), 'claims', '{}'::jsonb)) -> 'claims' ->> 'company_id',
  null, 'a suspended company drops out of its members'' sessions');
select is(public.custom_access_token_hook(jsonb_build_object('user_id', (select admin from ctx), 'claims', '{"aal": "aal2"}'::jsonb)) -> 'claims' ->> 'platform_visit',
  'true', 'the platform admin visit is in their two-factor session');
select is(public.custom_access_token_hook(jsonb_build_object('user_id', (select admin from ctx), 'claims', '{"aal": "aal1"}'::jsonb)) -> 'claims' ->> 'platform_visit',
  null, 'a session without the second factor gets no visit');

select * from finish();
rollback;
