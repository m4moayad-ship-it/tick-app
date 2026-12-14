-- الوحدات المطفأة ترفض وتتوقف، سلسلة المراحل اليومية، الحزم الجديدة، ومدة الاحتفاظ
begin;
create extension if not exists pgtap with schema extensions;
select plan(54);

create temp table ctx as
select a.company_id as co, a.site_id as site, b.company_id as co_b, b.site_id as site_b,
       tests.create_user('مالك', null) as owner_u,
       tests.create_user('موظف', null) as w1,
       tests.create_user('مالك ب', null) as owner_b,
       tests.create_user('مسؤول المنصة', null) as admin
from tests.create_company('شركة عامة') a, tests.create_company('شركة أخرى') b;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(owner_b, co_b, site_b, 'owner') from ctx;
insert into public.platform_admins (user_id) select admin from ctx;
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- ── الوحدات: ثمانية مفاتيح، والقيم المجهولة مرفوضة ────────────────────────────
select is((select modules ->> 'readiness' from public.company_settings where company_id = (select co from ctx)), 'true',
  'a new company has the readiness module on by default');
select ok((select modules ?& array['inventory', 'readiness', 'readings', 'attendance', 'shifts', 'chat', 'assets', 'scheduling']
  from public.company_settings where company_id = (select co from ctx)), 'all eight modules are in the defaults');
select throws_ok(
  $$ update public.company_settings set modules = modules || '{"rockets": true}' where company_id = (select co from ctx) $$,
  '23514', null, 'an unknown module key is rejected');
select throws_ok(
  $$ update public.company_settings set modules = modules || '{"readiness": "no"}' where company_id = (select co from ctx) $$,
  '23514', null, 'a module value must be true or false');

-- مدير الشركة يغيّر الوحدات من صفحة الشركة (القيد يُفحص بصلاحيته)
select tests.act_as(owner_u, co) from ctx;
select lives_ok(
  $$ update public.company_settings set modules = modules || '{"shifts": false}' where company_id = (select co from ctx) $$,
  'the company owner can turn a module off');
select throws_ok(
  $$ update public.company_settings set modules = modules || '{"rockets": true}' where company_id = (select co from ctx) $$,
  '23514', null, 'the owner cannot add an unknown module key');
update public.company_settings set modules = modules || '{"shifts": true}' where company_id = (select co from ctx);

-- ── قالبان: الأول بتصريح (متطلب جاهزية) وحقل قراءة، والثاني بعده في السلسلة ─────
select tests.act_as(owner_u, co) from ctx;
insert into ids select 'tpl_a', public.tpl_create('{"ar": "استلام"}');
insert into ids select 'tpl_b', public.tpl_create('{"ar": "فرز"}');
insert into ids select 'ver_a', id from public.template_versions where template_id = (select v from ids where k = 'tpl_a');
insert into ids select 'ver_b', id from public.template_versions where template_id = (select v from ids where k = 'tpl_b');
update public.template_versions set needs_final_photo = false
where id in ((select v from ids where k = 'ver_a'), (select v from ids where k = 'ver_b'));
insert into public.template_steps (company_id, version_id, position, title, form)
select co, (select v from ids where k = 'ver_a'), 0, '{"ar": "سجّل الحرارة"}',
  '[{"id": "temp", "type": "number", "label": {"ar": "الحرارة"}, "min": 0, "max": 5}]' from ctx;
insert into public.template_steps (company_id, version_id, position, title)
select co, (select v from ids where k = 'ver_b'), 0, '{"ar": "افرز"}' from ctx;
insert into public.template_requirements (company_id, version_id, kind, label, position)
select co, (select v from ids where k = 'ver_a'), 'permit', '{"ar": "تصريح"}', 0 from ctx;
select public.tpl_publish((select v from ids where k = 'ver_a'));
select public.tpl_publish((select v from ids where k = 'ver_b'));

-- ── السلسلة: الموظف لا ينشئ، القالب من شركة أخرى مرفوض، ومرحلة واحدة لا تكفي ─────
select tests.act_as(w1, co) from ctx;
select throws_ok(
  $$ select public.chain_save(null, '{"ar": "سلسلة"}', null, array[(select v from ids where k = 'tpl_a'), (select v from ids where k = 'tpl_b')]) $$,
  '42501', null, 'a worker cannot build a chain');
select tests.act_as(owner_u, co) from ctx;
select throws_ok(
  $$ select public.chain_save(null, '{"ar": "سلسلة"}', null, array[(select v from ids where k = 'tpl_a')]) $$,
  '22023', 'invalid_stages', 'a chain needs at least two stages');
select throws_ok(
  $$ select public.chain_save(null, '{"ar": "سلسلة"}', null, array[(select v from ids where k = 'tpl_a'), (select v from ids where k = 'tpl_a')]) $$,
  '22023', 'invalid_stages', 'a template appears once in a chain');
insert into ids select 'chain', public.chain_save(null, '{"ar": "سلسلة اليوم"}', null,
  array[(select v from ids where k = 'tpl_a'), (select v from ids where k = 'tpl_b')]);
select is((select count(*)::int from public.chain_stages where chain_id = (select v from ids where k = 'chain')), 2, 'the chain has two ordered stages');
select throws_ok(
  $$ insert into public.chains (company_id, name) values ((select co from ctx), '{"ar": "مباشر"}') $$,
  '42501', null, 'chains are written through the functions only');
select tests.act_as(owner_b, co_b) from ctx;
select is((select count(*)::int from public.chains), 0, 'another company does not see the chain');
select throws_ok(
  format($$ select public.chain_save(null, '{"ar": "سرقة"}', null, array[%L::uuid, %L::uuid]) $$,
    (select v from ids where k = 'tpl_a'), (select v from ids where k = 'tpl_b')),
  '22023', 'invalid_stages', 'another company cannot chain these templates');
select is(public.chain_today(), '[]'::jsonb, 'and its chain view is empty');

-- ── السلسلة اليوم: الأولى متوقفة بسببها، والثانية تنتظر ─────────────────────────
select tests.act_as(owner_u, co) from ctx;
insert into ids select 'task_a', public.task_create((select v from ids where k = 'tpl_a'), (select site from ctx), now() + interval '1 hour', null, (select w1 from ctx));
insert into ids select 'task_b', public.task_create((select v from ids where k = 'tpl_b'), (select site from ctx), now() + interval '2 hours', null, (select w1 from ctx));
select is((select status from public.tasks where id = (select v from ids where k = 'task_a')), 'blocked', 'with readiness on, a missing permit blocks the task');
select tests.act_as(w1, co) from ctx;
select is(public.chain_today() -> 0 -> 'stages' -> 0 ->> 'state', 'blocked', 'a worker sees the first stage blocked');
select is(public.chain_today() -> 0 -> 'stages' -> 0 ->> 'reason', 'permit_missing', 'with the reason for the delay');
select is(public.chain_today() -> 0 -> 'stages' -> 1 ->> 'state', 'waiting', 'the next stage waits for the one before');
select is((public.chain_today() -> 0 ->> 'reached')::int, 0, 'the chain has reached the first stage');

-- ── حالة المرحلة (مرآة chainStageState) ──────────────────────────────────────
select tests.act_as_admin();
select is(app.chain_stage_state(0, 0, 0, 0, 0, false), 'none', 'no tasks today: none');
select is(app.chain_stage_state(3, 3, 0, 0, 0, true), 'done', 'all done: done');
select is(app.chain_stage_state(3, 1, 1, 1, 1, false), 'blocked', 'blocked wins over late');
select is(app.chain_stage_state(3, 0, 0, 0, 1, true), 'late', 'overdue: late');
select is(app.chain_stage_state(3, 1, 0, 0, 0, true), 'active', 'some done: active');
select is(app.chain_stage_state(3, 0, 0, 0, 0, true), 'waiting', 'nothing started and the stage before is open: waiting');
select is(app.chain_stage_state(3, 0, 0, 0, 0, false), 'pending', 'nothing started and nothing before: pending');

-- ── الجاهزية مطفأة: المتطلب يُعدّ مستوفى، ودوالها ترفض ───────────────────────────
select tests.act_as_admin();
update public.company_settings set modules = modules || '{"readiness": false}' where company_id = (select co from ctx);
select tests.act_as(owner_u, co) from ctx;
select public.task_check((select v from ids where k = 'task_a'));
select is((select status from public.tasks where id = (select v from ids where k = 'task_a')), 'ready', 'with readiness off, the task is ready at once');
select is((select reason from public.task_requirements where task_id = (select v from ids where k = 'task_a') and kind = 'permit'),
  'module_off', 'and the requirement says the module is off');
select throws_ok(
  $$ select public.task_override((select v from ids where k = 'task_a'), 'other', 'x') $$,
  '55000', 'module_disabled', 'overriding readiness is refused while the module is off');
select throws_ok(
  $$ select public.task_record_permit((select id from public.task_requirements where task_id = (select v from ids where k = 'task_a') and kind = 'permit'), 'P-1', now() + interval '1 hour') $$,
  '55000', 'module_disabled', 'recording a permit is refused while the module is off');
select throws_ok(
  $$ select public.shortage_update(gen_random_uuid(), 'resolved') $$,
  '55000', 'module_disabled', 'shortage requests are refused while the module is off');

-- ── القراءات مطفأة: القيمة خارج النطاق لا توقف المهمة، وتقريرها يرفض ──────────────
select tests.act_as_admin();
update public.company_settings set modules = modules || '{"readings": false}' where company_id = (select co from ctx);
select tests.act_as(w1, co) from ctx;
select public.task_start((select v from ids where k = 'task_a'));
select is(public.task_complete_step((select v from ids where k = 'task_a'), 0, '{"temp": 40}') -> 'out_of_range', '[]'::jsonb,
  'with readings off, a value outside the range is not flagged');
select is((select flagged from public.tasks where id = (select v from ids where k = 'task_a')), false, 'and the task is not stopped');
select tests.act_as(owner_u, co) from ctx;
select throws_ok(
  $$ select public.report_out_of_range(current_date - 7, current_date) $$,
  '55000', 'module_disabled', 'the out-of-range report is refused while readings are off');

-- ── الحضور بالموقع والشفتات مطفأة ───────────────────────────────────────────
select tests.act_as_admin();
update public.company_settings set modules = modules || '{"attendance": false, "shifts": false}' where company_id = (select co from ctx);
select tests.act_as(owner_u, co) from ctx;
select throws_ok($$ select public.attendance_day((select site from ctx), current_date) $$,
  '55000', 'module_disabled', 'the attendance day view is refused while attendance is off');
select throws_ok($$ select public.report_attendance(current_date - 7, current_date) $$,
  '55000', 'module_disabled', 'the attendance report is refused while attendance is off');
select throws_ok(
  $$ insert into public.shifts (company_id, site_id, name, starts, ends, days) values ((select co from ctx), (select site from ctx), '{"ar": "صباحي"}', '08:00', '16:00', '{0,1,2,3,4}') $$,
  '42501', null, 'a shift cannot be written while shifts are off');
select tests.act_as_admin();
update public.company_settings set modules = modules || '{"shifts": true}' where company_id = (select co from ctx);
select tests.act_as(owner_u, co) from ctx;
select lives_ok(
  $$ insert into public.shifts (company_id, site_id, name, starts, ends, days) values ((select co from ctx), (select site from ctx), '{"ar": "صباحي"}', '08:00', '16:00', '{0,1,2,3,4}') $$,
  'with shifts on, the shift is saved');

-- ── مسؤول المنصة: الوحدات والحزم الجديدة ──────────────────────────────────────
select tests.act_as_mfa(admin, null) from ctx;
select throws_ok($$ select public.platform_set_modules((select co_b from ctx), '{"teleport": true}') $$,
  '22023', 'invalid_modules', 'the platform admin cannot set an unknown module');
select lives_ok($$ select public.platform_set_modules((select co_b from ctx), '{"inventory": false, "readings": false}') $$,
  'the platform admin turns modules off for a company');
select tests.act_as_admin();
select is((select modules ->> 'inventory' from public.company_settings where company_id = (select co_b from ctx)), 'false', 'and it is saved');
select tests.act_as_mfa(admin, null) from ctx;
select lives_ok(
  $$ select public.create_company('شركة الشحن', 'logistics', '[{"name": "المستودع", "kind": "depot"}]',
       '{"days": [0,1,2,3,4], "start": "08:00", "end": "17:00"}', null, 'logistics') $$,
  'a company can start from the new shipping pack');

-- ── مدة الاحتفاظ ───────────────────────────────────────────────────────
select tests.act_as_admin();
select is(app.retention_days((select co from ctx), 'selfie'), 90, 'selfies are kept 90 days by default');
select is(app.retention_days((select co from ctx), 'voice'), 30, 'voice messages are kept 30 days by default');
select tests.act_as(owner_u, co) from ctx;
select throws_ok($$ select public.platform_set_retention((select co from ctx), 30, 30) $$,
  '42501', null, 'a company owner cannot change the retention');
select throws_ok($$ select public.retention_due(10) $$, '42501', null, 'only the server key lists files to delete');
select tests.act_as_mfa(admin, null) from ctx;
select throws_ok($$ select public.platform_set_retention((select co from ctx), 3, 30) $$,
  '22023', 'invalid_retention', 'retention shorter than a week is refused');
select public.platform_set_retention((select co from ctx), 120, 45);
select tests.act_as_admin();
select is(app.retention_days((select co from ctx), 'selfie'), 120, 'the platform admin sets 120 days for selfies');

-- ملف سيلفي قديم يُستحق حذفه، وحديث يبقى
select tests.act_as_admin();
insert into storage.objects (bucket_id, name, created_at)
select 'attendance-photos', co || '/' || w1 || '/old.webp', now() - interval '130 days' from ctx;
insert into storage.objects (bucket_id, name, created_at)
select 'attendance-photos', co || '/' || w1 || '/new.webp', now() - interval '10 days' from ctx;
select is(
  (select array_agg(name) from public.retention_due(100) where company_id = (select co from ctx)),
  array[(select co || '/' || w1 || '/old.webp' from ctx)],
  'only the selfie older than the company retention is due');
select is(public.retention_mark_purged('attendance-photos', array[(select co || '/' || w1 || '/old.webp' from ctx)]), 1,
  'the purge is recorded');
select tests.act_as_mfa(admin, null) from ctx;
select is((public.platform_retention((select co from ctx)) ->> 'purged_30d')::int, 1, 'the platform admin sees what was deleted');

-- ── دخول العرض: البحث المباشر عن حساب الشخص (من الخادم فقط، بلا حد لعدد المستخدمين) ──
select tests.act_as_admin();
update public.companies set is_demo = true where id = (select co_b from ctx);
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"demo_person": "x-boss"}' where id = (select owner_b from ctx);
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"demo_person": "x-mixed"}' where id = (select owner_u from ctx);
select is((select id from public.demo_person_user('x-boss')), (select owner_b from ctx),
  'a demo-only account is found by its demo person');
select is((select count(*)::int from public.demo_person_user('x-mixed')), 0,
  'an account in a real company is never a demo sign-in');
select ok(not has_function_privilege('authenticated', 'public.demo_person_user(text)', 'execute'),
  'signed-in users cannot look up demo accounts');

select * from finish();
rollback;
