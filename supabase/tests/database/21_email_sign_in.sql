-- الدخول بالإيميل
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('صاحبة كلمة سر', null) as with_pw,
       tests.create_user('بلا كلمة سر', null) as no_pw
from tests.create_company('شركة الدخول') c;
grant select on ctx to authenticated;
select tests.add_member(with_pw, co, site, 'worker') from ctx;
update auth.users set encrypted_password = extensions.crypt('correct horse', extensions.gen_salt('bf'))
where id = (select with_pw from ctx);

-- ── هل عندي كلمة سر؟ ──────────────────────────────────────────────────────────
select tests.act_as(with_pw, co) from ctx;
select ok(public.i_have_password(), 'a user with a password is told so');
select tests.act_as(no_pw, co) from ctx;
select ok(not public.i_have_password(), 'a user who signs in by code or Google has no password yet');

-- ── الجهاز مرة واحدة لكل جلسة ─────────────────────────────────────────────────
select tests.act_as_admin();
select set_config('request.jwt.claims',
  json_build_object('sub', with_pw, 'role', 'authenticated', 'company_id', co,
                    'session_id', '7c9e6679-7425-40de-944b-e07fc1f90ae7')::text, true) from ctx;
select set_config('role', 'authenticated', true);
select is(public.record_sign_in('Pixel 7 · Chrome'), public.record_sign_in('Pixel 7 · Chrome'),
  'calling sign-in twice for one session returns the same device');
select is((select count(*) from public.devices), 1::bigint, 'and registers one device only');
select tests.act_as_admin();
select is((select count(*) from public.audit_log where action = 'sign_in' and company_id = (select co from ctx)),
  1::bigint, 'with one audit line');

-- ── إيجاد الحساب بالإيميل: للخادم فقط ─────────────────────────────────────────
select is(public.user_id_for_email(upper((select email from auth.users where id = (select with_pw from ctx))) || '  '),
  (select with_pw from ctx), 'finds the account by email, ignoring case and spaces');
select is(public.user_id_for_email('nobody@test.tick'), null, 'an unknown email finds nothing');
select tests.act_as(with_pw, co) from ctx;
select throws_ok($$ select public.user_id_for_email('x@test.tick') $$, '42501', null,
  'a signed-in user cannot look up accounts by email');

select tests.act_as_admin();
select hasnt_table('public', 'otp_attempts', 'the phone-code attempts table is gone');

select * from finish();
rollback;
