-- التسجيل الذاتي، إنشاء الشركة، الدعوات الشخصية ورمز الفريق، الطلبات، الملف الخاص، أول يوم، والعزل
begin;
create extension if not exists pgtap with schema extensions;
select plan(45);

-- ── التجهيز: شركة ب قائمة، وأشخاص سجّلوا بأنفسهم ─────────────────────────────────
create temp table ctx as
select b.company_id as b_co, b.site_id as b_site,
       tests.create_user('مالك ب', '+966500000201') as b_owner,
       tests.create_user('مشرف ب', '+966500000202') as b_sup,
       tests.create_user('موظف ب', '+966500000203') as b_worker,
       tests.create_user('مؤسس', null) as founder,
       tests.create_user('مدير', null) as boss,
       tests.create_user('منضم', null) as joiner,
       tests.create_user('غريب', null) as stranger,
       tests.create_user('جديد', null) as fresh
from tests.create_company('شركة ب') b;
grant select on ctx to authenticated;
insert into public.sites (company_id, name) select b_co, '{"ar": "موقع ب 2"}' from ctx;
select tests.add_member(b_owner, b_co, b_site, 'owner') from ctx;
select tests.add_member(b_sup, b_co, b_site, 'supervisor') from ctx;
select tests.add_member(b_worker, b_co, b_site, 'worker') from ctx;
-- "جديد" سجّل الآن ولم يكمل أسئلة الملف
update public.profiles set onboarded_at = null where id = (select fresh from ctx);

-- ── الملف: إنشاؤه بعد الدخول وأسئلته ───────────────────────────────────────────
select tests.act_as(fresh, null) from ctx;
select is(public.ensure_my_profile('en'), false, 'a new account is asked the profile questions');
select throws_ok($$ select public.create_company('شركتي', 'general', '[{"name": "الرئيسي"}]', '{"days": [0], "start": "08:00", "end": "16:00"}') $$,
  '42501', null, 'no company before the profile is complete');
select throws_ok($$ select public.save_my_profile('سالم', 'ar') $$, '22023', null, 'the first save needs the privacy consent');
select lives_ok($$ select public.save_my_profile('سالم أحمد', 'ar', '+201001234567', 'فني', 'male', null, true) $$,
  'the profile saves with an international phone, a title and gender');
select is(public.ensure_my_profile('ar'), true, 'the profile is complete afterwards');
select is((select count(*) from public.consents where kind = 'data_processing' and granted), 1::bigint, 'the privacy consent is recorded');
select throws_ok(format($$ select public.save_my_profile('سالم', 'ar', null, null, null, %L, false) $$, (select b_owner from ctx) || '/avatar-1.webp'),
  '23514', null, 'the photo path must be in the person''s own folder');
select is((select count(*) from public.companies), 0::bigint, 'a new account sees no company');

-- ── إنشاء الشركة: مسؤول المنصة فقط ──────────────────────────────────────
select tests.act_as(fresh, null) from ctx;
select throws_ok($$ select public.create_company('شركتي', 'general', '[{"name": "1"}]', '{"days": [0], "start": "08:00", "end": "16:00"}') $$,
  '42501', null, 'a normal account cannot create a company');
select tests.act_as_admin();
insert into public.platform_admins (user_id) select founder from ctx;
select tests.act_as_mfa(founder, null) from ctx;
select throws_ok($$ select public.create_company('شركة', 'general', '[{"name": "الرئيسي"}]', '{"days": [9], "start": "08:00", "end": "16:00"}') $$,
  '22023', null, 'working hours are validated');
create temp table founded as
select public.create_company('مؤسسة النور', 'logistics', '[{"name": "المستودع", "kind": "depot"}, {"name": "المكتب", "kind": "office"}]',
  '{"days": [0, 1, 2, 3, 4], "start": "22:00", "end": "06:00"}', 50, 'blank', 'أهلاً بك') as co;
grant select on founded to authenticated;
create temp table bosscode as
select public.platform_invite_manager((select co from founded), (select boss from ctx) || '@test.tick', 'المدير') as c;
grant select on bosscode to authenticated;
select tests.act_as_admin();
alter table founded add column site uuid;
update founded set site = (select s.id from public.sites s where s.company_id = founded.co order by s.created_at limit 1);
select is((select count(*) from public.memberships where company_id = (select co from founded)), 0::bigint,
  'the platform admin creates the company without becoming a member');
select tests.act_as(boss, null) from ctx;
select is(public.join_with_code((select c from bosscode)) ->> 'status', 'joined', 'the company manager joins with the platform invite');
select tests.act_as((select boss from ctx), co) from founded;
select is((select r.key from public.memberships m join public.roles r on r.id = m.role_id where m.user_id = auth.uid()), 'owner',
  'the manager has full permissions in their own company');
select is((select count(*) from public.sites), 2::bigint, 'both sites are created');
select is((select business_type || ' ' || (work_hours ->> 'start') || ' ' || seat_limit from public.companies c join public.company_settings s on s.company_id = c.id),
  'logistics 22:00 50', 'business type, a night shift and the seat limit are stored');
select isnt((select intro_template_id from public.company_settings), null, 'a first-day tour template is installed');

-- ── الدعوة الشخصية ─────────────────────────────────────────────────────────────
select tests.act_as(b_owner, b_co) from ctx;
select throws_ok(format($$ select public.invite_create_personal(%L, (select id from public.roles where key = 'owner' and company_id = %L), 'a@b.co') $$,
  (select b_site from ctx), (select b_co from ctx)), '42501', null, 'ownership cannot be given by invite');
create temp table codes as
select public.invite_create_personal(b_site, (select id from public.roles where key = 'worker' and company_id = b_co),
         upper((select joiner from ctx) || '@test.tick'), 'منضم', '+923001234567') as personal,
       public.invite_create_team(b_site, (select id from public.roles where key = 'worker' and company_id = b_co), 2, 14) as team
from ctx;
grant select on codes to authenticated;
select ok((select personal ~ '^[A-HJKMNP-Z2-9]{6}$' and team ~ '^[A-HJKMNP-Z2-9]{6}$' from codes), 'invite codes are 6 unambiguous characters');

select tests.act_as(stranger, null) from ctx;
select is(public.join_with_code((select personal from codes)) ->> 'error', 'email_mismatch', 'a personal invite only works for its email');
select tests.act_as(joiner, null) from ctx;
select is(public.invite_lookup(lower((select personal from codes))) ->> 'kind', 'personal', 'the code is case-insensitive and shows the invite');
select is(public.join_with_code((select personal from codes)) ->> 'status', 'joined', 'the invited person joins directly');
select is((select count(*) from public.member_onboarding), 0::bigint, 'first-day rows stay hidden until the company is in the session');

-- ── رمز الفريق: طلب ينتظر الموافقة ────────────────────────────────────────────────
select tests.act_as(stranger, null) from ctx;
select is(public.join_with_code(' ' || (select team from codes) || ' ') ->> 'status', 'pending', 'a team code creates a pending request');
select is(public.join_with_code((select team from codes)) ->> 'error', 'already_requested', 'one pending request per company');
select is((select count(*) from public.my_join_requests() where status = 'pending'), 1::bigint, 'the person sees their own pending request');
select is((select count(*) from public.memberships where user_id = (select stranger from ctx)), 0::bigint, 'no membership before approval');

select tests.act_as(b_worker, b_co) from ctx;
select is((select count(*) from public.join_requests), 0::bigint, 'a worker does not see join requests');
select tests.act_as_admin();
create temp table req as select id from public.join_requests where user_id = (select stranger from ctx);
grant select on req to authenticated;
select tests.act_as(b_worker, b_co) from ctx;
select throws_ok(format($$ select public.join_request_decide(%L, true) $$, (select id from req)), '42501', null, 'a worker cannot approve');
select tests.act_as(b_sup, b_co) from ctx;
select is((select count(*) from public.company_join_requests()), 1::bigint, 'the site supervisor sees the request with the person''s name');
select is((select count(*) from public.notifications where kind = 'join_request'), 1::bigint, 'the supervisor is notified');
select throws_ok(format($$ select public.join_request_decide(%L, true, (select id from public.roles where key = 'branch_manager' and company_id = %L)) $$,
  (select id from req), (select b_co from ctx)), '42501', null, 'a supervisor cannot change the role');
select isnt(public.join_request_decide((select id from req), true), null, 'the supervisor approves the request');
select tests.act_as(stranger, null) from ctx;
select is((select status from public.my_join_requests() limit 1), 'approved', 'the person sees the approval');
select is((select count(*) from public.memberships where user_id = (select stranger from ctx) and active), 1::bigint, 'approval creates the membership');

-- ── أول يوم في شركة بها مهمة تعريفية ────────────────────────────────────────────
select tests.act_as(boss, (select co from founded)) from ctx;
create temp table fcode as
select public.invite_create_personal((select site from founded), (select id from public.roles where key = 'worker' and company_id = (select co from founded)),
                                     (select fresh from ctx) || '@test.tick') as c;
grant select on fcode to authenticated;
select tests.act_as(fresh, null) from ctx;
select is(public.join_with_code((select c from fcode)) ->> 'status', 'joined', 'personal join into the new company');
select set_config('request.jwt.claims', json_build_object('sub', (select fresh from ctx), 'role', 'authenticated',
  'company_id', (select co from founded), 'membership_id', (select active_membership_id from public.user_preferences where user_id = (select fresh from ctx)))::text, true);
select is((public.my_first_day() -> 'intro_task' ->> 'status'), 'new', 'an intro task is assigned to the new member');
select is((select count(*) from public.tasks where assignee_id = (select fresh from ctx)), 1::bigint, 'the newcomer sees the intro task');
select lives_ok($$ select public.first_day_mark('note') $$, 'the newcomer marks the instructions as read');
select is(jsonb_array_length(public.my_first_day() -> 'supervisors'), 1, 'the owner is listed as the person to ask');

-- ── الخصوصية والعزل ────────────────────────────────────────────────────────────
select tests.act_as(boss, (select co from founded)) from ctx;
select is((select gender from public.profile_private where user_id = (select fresh from ctx)), 'male', 'the manager sees a member''s gender');
select tests.act_as(b_owner, (select b_co from ctx)) from ctx;
select is((select count(*) from public.profile_private where user_id = (select fresh from ctx)), 0::bigint, 'another company''s manager does not');
select is((select count(*) from public.member_onboarding where company_id = (select co from founded))
        + (select count(*) from public.join_requests where company_id = (select co from founded))
        + (select count(*) from public.invites where company_id = (select co from founded)), 0::bigint,
  'company B sees no first-day rows, requests or invites of another company');
select tests.act_as(b_worker, (select b_co from ctx)) from ctx;
select is((select count(*) from public.profile_private), 0::bigint, 'a worker sees no colleague''s gender');
select throws_ok($$ select count(*) from public.join_attempts $$, '42501', null, 'join attempts are closed to clients');

-- ── حد التخمين ───────────────────────────────────────────────────────────────────
select tests.act_as(joiner, null) from ctx;
select public.join_with_code('ZZZZZ' || n) from generate_series(2, 9) n;
select public.join_with_code('QQQQQ2'), public.join_with_code('QQQQQ3');
select is(public.join_with_code((select team from codes)) ->> 'error', 'rate_limited', 'ten wrong codes in an hour lock joining');

select * from finish();
rollback;
