-- إذن الإعداد: مفتوح 30 يوماً عند الإنشاء، يمدّده مسؤول المنصة، والقفل نهائي من المنصة أو الشركة.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create temp table ctx as
select tests.create_user('مسؤول المنصة', null) as admin,
       tests.create_user('مدير الشركة', null) as boss,
       tests.create_user('غريب', null) as stranger;
grant select on ctx to authenticated;
insert into public.platform_admins (user_id) select admin from ctx;

select tests.act_as_mfa(admin, null) from ctx;
create temp table co as
select public.create_company('شركة التجهيز', 'offices', '[{"name": "المكتب"}]', '{"days": [0, 1], "start": "09:00", "end": "17:00"}') as a,
       public.create_company('شركة التسليم', 'offices', '[{"name": "المكتب"}]', '{"days": [0, 1], "start": "09:00", "end": "17:00"}') as b;
grant select on co to authenticated;

-- ── يبدأ مفتوحاً 30 يوماً ويسمح بالدخول بلا إذن من الشركة ──────────────────────────
select ok((select (public.platform_setup_state(a) ->> 'open_until')::timestamptz between now() + interval '29 days 23 hours' and now() + interval '30 days 1 hour' from co),
  'a new company starts with 30 days of setup access');
select is((select public.platform_setup_state(a) ->> 'closed_at' from co), null, 'setup is not closed at the start');
select is((select (public.platform_setup_state(a) ->> 'days')::int from co), 30, 'the state tells the UI the length');
select lives_ok(format($$ select public.platform_enter_company(%L) $$, (select a from co)), 'the admin enters during setup without a company grant');

-- ── التمديد بعد انتهاء المدة ─────────────────────────────────────────────────────
select tests.act_as_admin();
update public.company_access_grants set expires_at = now() - interval '1 second', created_at = now() - interval '31 days'
where company_id = (select a from co) and kind = 'setup';
delete from public.platform_visits;
select tests.act_as_mfa(admin, null) from ctx;
select is((select public.platform_setup_state(a) ->> 'open_until' from co), null, 'an expired setup access shows as not open');
select throws_ok(format($$ select public.platform_enter_company(%L) $$, (select a from co)), '42501', null, 'an expired setup access no longer lets the admin in');
select ok((select public.platform_setup_open(a) > now() + interval '29 days' from co), 'the admin reopens setup access for 30 days');
select lives_ok(format($$ select public.platform_enter_company(%L) $$, (select a from co)), 'the reopened setup access lets the admin in');
select ok((select public.platform_setup_open(a) > now() + interval '29 days' from co), 'opening again extends it');
select tests.act_as_admin();
select is((select count(*) from public.company_access_grants where company_id = (select a from co) and kind = 'setup' and revoked_at is null and expires_at > now()),
  1::bigint, 'extending keeps a single open setup access');
select is((select count(*) from public.platform_log where action = 'company.setup_open' and company_id = (select a from co)), 2::bigint, 'each opening is logged');

-- ── القفل من المنصة نهائي، وينهي الزيارة ──────────────────────────────────────────
select tests.act_as_mfa(admin, null) from ctx;
select lives_ok(format($$ select public.platform_setup_close(%L) $$, (select a from co)), 'the admin closes setup access');
select ok((select public.platform_setup_state(a) ->> 'closed_at' is not null and public.platform_setup_state(a) ->> 'open_until' is null from co),
  'setup access shows as closed');
select is((select count(*) from public.platform_visits where company_id = (select a from co)), 0::bigint, 'closing ends the admin visit');
select throws_ok(format($$ select public.platform_setup_open(%L) $$, (select a from co)), '42501', 'setup_closed', 'a closed setup access cannot be reopened');
select throws_ok(format($$ select public.platform_enter_company(%L) $$, (select a from co)), '42501', null, 'after closing, entry needs a company grant');
select tests.act_as_admin();
select is((select count(*) from public.platform_log where action = 'company.setup_close' and company_id = (select a from co)), 1::bigint, 'closing is logged');

-- ── إلغاء الشركة لإذن الإعداد يقفله نهائياً أيضاً ─────────────────────────────────
select tests.add_member(boss, b, (select id from public.sites where company_id = co.b limit 1), 'owner') from ctx, co;
select tests.act_as(boss, (select b from co)) from ctx;
select public.access_revoke();
select tests.act_as_mfa(admin, null) from ctx;
select throws_ok(format($$ select public.platform_setup_open(%L) $$, (select b from co)), '42501', 'setup_closed', 'a company that cancels setup access closes it for good');

-- ── لا أحد غير مسؤول المنصة ─────────────────────────────────────────────────────
select tests.act_as(stranger, null) from ctx;
select throws_ok(format($$ select public.platform_setup_open(%L) $$, (select a from co)), '42501', null, 'only the platform admin opens setup access');
select throws_ok(format($$ select public.platform_setup_state(%L) $$, (select a from co)), '42501', null, 'only the platform admin reads setup access');

select * from finish();
rollback;
