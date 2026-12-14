-- الرموز الاحتياطية وأجهزة المصادقة، صحة النظام، والتعليق بلا اتصال.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

create temp table ctx as
select a.company_id as co, a.site_id as site,
       tests.create_user('مسؤول المنصة', null) as admin,
       tests.create_user('مالك', null) as owner_u,
       tests.create_user('موظف', null) as w1
from tests.create_company('شركة الجاهزية') a;
grant select on ctx to authenticated, service_role;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
insert into public.platform_admins (user_id) select admin from ctx;
-- جهازا مصادقة مفعّلان للمسؤول، وجهاز لشخص آخر
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
select gen_random_uuid(), admin, n, 'totp', 'verified', now(), now(), 'SECRET' from ctx, unnest(array['جوالي', 'الاحتياطي']) n;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
select gen_random_uuid(), owner_u, 'جوال المالك', 'totp', 'verified', now(), now(), 'SECRET' from ctx;
create temp table codes (code text);
grant all on codes to authenticated;
create temp table res (k text primary key, v jsonb);
grant all on res to authenticated, service_role;

-- ═══ 1) الرموز الاحتياطية ══════════════════════════════════════════════════════
select tests.act_as(admin, null) from ctx;
select throws_ok($$ select public.platform_recovery_generate() $$, '42501', 'mfa_required', 'codes cannot be made without the second factor');
select tests.act_as(owner_u, (select co from ctx)) from ctx;
select throws_ok($$ select public.platform_recovery_generate() $$, '42501', null, 'a company owner cannot make platform codes');
select throws_ok($$ select public.mfa_recovery_use('AAAAA-AAAAA') $$, '42501', null, 'a company owner cannot use recovery codes');

select tests.act_as_mfa(admin, null) from ctx;
insert into codes select unnest(public.platform_recovery_generate());
select is((select count(*) from codes), 10::bigint, 'ten codes are made');
select is((select count(distinct code) from codes), 10::bigint, 'the codes are all different');
select ok((select bool_and(code ~ '^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$') from codes), 'codes are 5-5 characters without O, I, 0 or 1');
select is((select (public.platform_security_status() ->> 'codes_left')::int), 10, 'the status shows ten codes left');
select tests.act_as_admin();
select is((select count(*) from app.platform_recovery_codes r join codes c on r.code_hash like '%' || replace(c.code, '-', '') || '%'), 0::bigint,
  'no code is stored as plain text');
select ok((select bool_and(code_hash like '$2a$%') from app.platform_recovery_codes), 'codes are stored as bcrypt hashes');
select is((select count(*) from public.platform_log where action = 'security.recovery_generated' and actor_id = (select admin from ctx)), 1::bigint, 'making codes is logged');

-- تسجيل الأجهزة المضافة من المتصفح مرة واحدة
select tests.act_as_mfa(admin, null) from ctx;
select is(jsonb_array_length(public.platform_security_status() -> 'factors'), 2, 'the status lists both authenticator devices');
select public.platform_security_status();
select tests.act_as_admin();
select is((select count(*) from public.platform_log where action = 'security.factor_added' and actor_id = (select admin from ctx)), 2::bigint, 'each device is logged once, not on every visit');

-- استخدام الرمز بجلسة aal1 (بعد الدخول بالإيميل)
select tests.act_as(admin, null) from ctx;
select is(public.mfa_recovery_use('WRONG-CODE2') ->> 'error', 'wrong_code', 'a wrong code is refused');
select is(public.mfa_recovery_use(null) ->> 'error', 'wrong_code', 'an empty code is refused');
select tests.act_as_admin();
select is((select count(*) from auth.mfa_factors where user_id = (select admin from ctx)), 2::bigint, 'a wrong code removes nothing');
select tests.act_as(admin, null) from ctx;
insert into res select 'used', public.mfa_recovery_use(lower((select code from codes order by code limit 1)));
select is((select v ->> 'ok' from res where k = 'used'), 'true', 'a right code works, typed in lower case too');
select is((select (v ->> 'codes_left')::int from res where k = 'used'), 9, 'nine codes are left');
select tests.act_as_admin();
select is((select count(*) from auth.mfa_factors where user_id = (select admin from ctx)), 0::bigint, 'the lost authenticator devices are removed');
select is((select count(*) from auth.mfa_factors where user_id = (select owner_u from ctx)), 1::bigint, 'another person''s device is untouched');
select is((select (details ->> 'codes_left')::int from public.platform_log where action = 'security.recovery_used' and actor_id = (select admin from ctx)), 9, 'using a code is logged with the count left');
select tests.act_as(admin, null) from ctx;
select is(public.mfa_recovery_use((select code from codes order by code limit 1)) ->> 'error', 'wrong_code', 'a code works only once');

-- 5 محاولات خاطئة كل 15 دقيقة
select public.mfa_recovery_use('BAD00-BAD00') from generate_series(1, 2);
select is(public.mfa_recovery_use((select code from codes order by code offset 1 limit 1)) ->> 'error', 'too_many',
  'after five wrong tries even a right code waits');
select tests.act_as_admin();
update app.recovery_attempts set at = now() - interval '16 minutes';
select tests.act_as(admin, null) from ctx;
select is(public.mfa_recovery_use((select code from codes order by code offset 1 limit 1)) ->> 'ok', 'true', 'the lock ends after 15 minutes');

-- توليد جديد يلغي القديم
select tests.act_as_mfa(admin, null) from ctx;
select public.platform_recovery_generate();
select tests.act_as(admin, null) from ctx;
select is(public.mfa_recovery_use((select code from codes order by code offset 2 limit 1)) ->> 'error', 'wrong_code', 'new codes cancel the old ones');
select tests.act_as_mfa(admin, null) from ctx;
select is((select (public.platform_security_status() ->> 'codes_left')::int), 10, 'ten new codes are left');

-- ═══ 2) حذف جهاز ══════════════════════════════════════════════════════════════
select tests.act_as_admin();
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
select gen_random_uuid(), admin, n, 'totp', 'verified', now(), now(), 'SECRET' from ctx, unnest(array['جديد', 'قديم']) n;
create temp table fac as select friendly_name as n, id from auth.mfa_factors;
grant select on fac to authenticated;
select tests.act_as_mfa(admin, null) from ctx;
select lives_ok($$ select public.platform_factor_remove((select id from fac where n = 'قديم')) $$, 'a second device can be removed');
select throws_ok($$ select public.platform_factor_remove((select id from fac where n = 'جديد')) $$, '23514', 'last_factor',
  'the last device cannot be removed');
select throws_ok($$ select public.platform_factor_remove((select id from fac where n = 'جوال المالك')) $$, 'P0002', 'factor_not_found',
  'someone else''s device cannot be removed');
select tests.act_as_admin();
select is((select details ->> 'name' from public.platform_log where action = 'security.factor_removed' and actor_id = (select admin from ctx)), 'قديم', 'removing a device is logged');
select is((select count(*) from auth.mfa_factors where user_id = (select owner_u from ctx)), 1::bigint, 'the owner still has their device');

-- لا تُقرأ جداول الرموز من المتصفح
select tests.act_as_mfa(admin, null) from ctx;
select throws_ok($$ select * from app.platform_recovery_codes $$, '42501', null, 'the code table is not readable from the browser');
set local role anon;
select throws_ok($$ select public.mfa_recovery_use('AAAAA-AAAAA') $$, '42501', null, 'anonymous visitors cannot try codes');
reset role;

-- ═══ 3) صحة النظام ════════════════════════════════════════════════════════════
select tests.act_as(admin, null) from ctx;
select throws_ok($$ select public.platform_system_health() $$, '42501', 'mfa_required', 'system health needs the second factor');
select tests.act_as(owner_u, (select co from ctx)) from ctx;
select throws_ok($$ select public.health_beat('backup', true) $$, '42501', null, 'a signed-in person cannot fake a job beat');
set local role service_role;
select lives_ok($$ select public.health_beat('push-dispatch', true) $$, 'the server records a beat');
select throws_ok($$ select public.health_beat('anything', true) $$, '22023', 'unknown_job', 'only known jobs have beats');
reset role;

select tests.act_as_mfa(admin, null) from ctx;
insert into res select 'h1', public.platform_system_health();
select is((select jsonb_array_length(v -> 'jobs') from res where k = 'h1'), 10, 'ten jobs are watched');
select is((select j ->> 'status' from res, jsonb_array_elements(v -> 'jobs') j where k = 'h1' and j ->> 'key' = 'push'), 'ok', 'a fresh beat is ok');
select is((select j ->> 'status' from res, jsonb_array_elements(v -> 'jobs') j where k = 'h1' and j ->> 'key' = 'backup'), 'never',
  'a job that never ran is shown as never');
select ok((select (v -> 'usage' ->> 'db_bytes')::bigint > 0 and (v -> 'usage' ->> 'db_limit')::bigint = 524288000 from res where k = 'h1'),
  'database size and the 500 MB limit are returned');

select tests.act_as_admin();
update app.job_beats set last_ok_at = now() - interval '11 minutes' where job = 'push-dispatch';
select public.health_beat('backup', false, 'pg_dump failed');
update app.job_beats set last_ok_at = now() - interval '1 hour' where job = 'backup';
reset role;
select cron.unschedule('readiness-jobs');
select tests.act_as_mfa(admin, null) from ctx;
insert into res select 'h2', public.platform_system_health();
select is((select j ->> 'status' from res, jsonb_array_elements(v -> 'jobs') j where k = 'h2' and j ->> 'key' = 'push'), 'late', 'a late job turns late');
select is((select j ->> 'status' || ':' || (j ->> 'error') from res, jsonb_array_elements(v -> 'jobs') j where k = 'h2' and j ->> 'key' = 'backup'),
  'failed:pg_dump failed', 'a failure newer than the last success is failed, with its message');
select is((select j ->> 'status' from res, jsonb_array_elements(v -> 'jobs') j where k = 'h2' and j ->> 'key' = 'readiness'), 'missing',
  'a removed cron job is missing');
reset role;
select is((select count(*) from cron.job where jobname = 'cron-history-cleanup'), 1::bigint, 'old cron history is cleaned daily');

-- ═══ 4) التعليق بلا اتصال ═════════════════════════════════════════════════════
select tests.act_as(owner_u, co) from ctx;
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
insert into ids select 'tpl', public.tpl_create('{"ar": "تجهيز"}');
insert into public.template_steps (company_id, version_id, position, title)
select co, (select id from public.template_versions where template_id = (select v from ids where k = 'tpl')), 0, '{"ar": "خطوة"}' from ctx;
select public.tpl_publish((select id from public.template_versions where template_id = (select v from ids where k = 'tpl')));
insert into ids select 't1', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 hour', null, (select w1 from ctx));
insert into ids values ('key', gen_random_uuid()), ('client', gen_random_uuid());

select tests.act_as(w1, co) from ctx;
select public.offline_apply((select v from ids where k = 'key'), 'task_comment_add',
  jsonb_build_object('task', (select v from ids where k = 't1'), 'body', 'كتبته في النفق', 'step', 0, 'client_id', (select v from ids where k = 'client')),
  now() - interval '10 minutes');
select is((select offline_apply ->> 'replayed' from public.offline_apply((select v from ids where k = 'key'), 'task_comment_add',
  jsonb_build_object('task', (select v from ids where k = 't1'), 'body', 'كتبته في النفق', 'client_id', (select v from ids where k = 'client'))) offline_apply),
  'true', 'the same queued comment sent twice is replayed, not repeated');
select public.offline_apply(gen_random_uuid(), 'task_comment_add',
  jsonb_build_object('task', (select v from ids where k = 't1'), 'body', 'كتبته في النفق', 'client_id', (select v from ids where k = 'client')));
select is((select count(*) from public.task_comments where task_id = (select v from ids where k = 't1')), 1::bigint,
  'one comment even if the device sends it under a new key');
select is((select step_position from public.task_comments where task_id = (select v from ids where k = 't1')), 0, 'the comment keeps its step');

select * from finish();
rollback;
