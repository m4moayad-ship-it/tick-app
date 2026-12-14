-- بدون إنترنت: التنفيذ مرة واحدة بالمفتاح، وقت الجهاز المحصور، الصورة بمعرّف من الجوال،
-- رفض العملية لا يحجز مفتاحها، والحضور بلا اتصال يُعلَّم للمراجعة.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('مالك', '+966500000161') as owner_u,
       tests.create_user('عامل', '+966500000162') as w1,
       tests.create_user('عامل 2', '+966500000163') as w2
from tests.create_company('شركة الأنفاق') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(w2, co, site, 'worker') from ctx;
update public.sites set lat = 21.4, lng = 39.85, radius_m = 150 where id = (select site from ctx);
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
insert into ids values ('photo', gen_random_uuid()), ('k_photo', gen_random_uuid()), ('k_step0', gen_random_uuid()),
  ('k_step1', gen_random_uuid()), ('k_bad', gen_random_uuid()), ('k_chat', gen_random_uuid()), ('k_in', gen_random_uuid()),
  ('k_out', gen_random_uuid()), ('k_submit', gen_random_uuid());

-- ── وقت العملية ─────────────────────────────────────────────────────────────
select is(app.op_now(), now(), 'without a device time, the operation time is now');
select set_config('app.op_at', (now() - interval '5 days')::text, true);
select is(app.op_now(), now() - interval '48 hours', 'a device time older than 48 hours is clamped');
select set_config('app.op_at', (now() + interval '1 day')::text, true);
select is(app.op_now(), now(), 'a device time in the future is clamped to now');
select set_config('app.op_at', (now() - interval '20 minutes')::text, true);
select ok(app.op_offline(), 'twenty minutes old counts as done offline');
select set_config('app.op_at', '', true);

-- مهمة بخطوتين: الأولى بصورة
select tests.act_as(owner_u, co) from ctx;
insert into ids select 'tpl', public.tpl_create('{"ar": "جولة نفق"}');
insert into public.template_steps (company_id, version_id, position, title, needs_photo)
select co, (select id from public.template_versions where template_id = (select v from ids where k = 'tpl')), 0, '{"ar": "صوّر المضخة"}', true from ctx;
insert into public.template_steps (company_id, version_id, position, title)
select co, (select id from public.template_versions where template_id = (select v from ids where k = 'tpl')), 1, '{"ar": "أغلق اللوحة"}' from ctx;
update public.template_versions set needs_final_photo = false where template_id = (select v from ids where k = 'tpl');
select public.tpl_publish((select id from public.template_versions where template_id = (select v from ids where k = 'tpl')));
insert into ids select 'task', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 hour', null, (select w1 from ctx));
select tests.act_as(w1, co) from ctx;
select public.task_start((select v from ids where k = 'task'));
select tests.act_as_admin();
update public.tasks set started_at = now() - interval '5 hours' where id = (select v from ids where k = 'task');

-- ── الصورة بمعرّف من الجوال، والتكرار ────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select is(
  public.offline_apply((select v from ids where k = 'k_photo'), 'task_register_photo', jsonb_build_object(
    'task', (select v from ids where k = 'task'), 'purpose', 'step', 'step', 0, 'id', (select v from ids where k = 'photo'),
    'path', (select co from ctx) || '/' || (select v from ids where k = 'task') || '/p.jpg', 'sha256', repeat('d', 64),
    'dhash', '1234123412341234', 'taken_at', now() - interval '3 hours'), now() - interval '3 hours') -> 'result' ->> 'id',
  (select v from ids where k = 'photo')::text, 'the photo keeps the id the phone gave it');
select is(
  (public.offline_apply((select v from ids where k = 'k_photo'), 'task_register_photo', '{}') ->> 'replayed')::boolean, true,
  'sending the same key again replays the saved result');
select is((select count(*)::int from public.task_photos where task_id = (select v from ids where k = 'task')), 1, 'and registers nothing twice');

-- ── الخطوة بوقت الجهاز ──────────────────────────────────────────────────────
select lives_ok(format($$ select public.offline_apply(%L, 'task_complete_step', %L, %L) $$,
  (select v from ids where k = 'k_step0'),
  jsonb_build_object('task', (select v from ids where k = 'task'), 'position', 0, 'photo', (select v from ids where k = 'photo')),
  now() - interval '3 hours'), 'a step done in the tunnel is applied when the phone reconnects');
select is((select done_at from public.task_steps where task_id = (select v from ids where k = 'task') and position = 0),
  now() - interval '3 hours', 'with the time it was really done');
select ok((select data ? 'offline_at' from public.task_events where task_id = (select v from ids where k = 'task') and kind = 'step'),
  'and the event says it was done offline');
select is(
  (public.offline_apply((select v from ids where k = 'k_step0'), 'task_complete_step', '{}') ->> 'replayed')::boolean, true,
  'a duplicate delivery of the step is not an error');

-- ── الرفض لا يحجز المفتاح ───────────────────────────────────────────────────
select throws_ok(format($$ select public.offline_apply(%L, 'task_complete_step', %L) $$,
  (select v from ids where k = 'k_bad'), jsonb_build_object('task', (select v from ids where k = 'task'), 'position', 9)),
  'P0002', 'step_not_found', 'the server refuses an invalid operation with its reason');
select tests.act_as_admin();
select is((select count(*)::int from app.offline_ops o where o.key = (select v from ids where k = 'k_bad')), 0, 'and does not record its key');
select tests.act_as(w1, co) from ctx;
select throws_ok(format($$ select public.offline_apply(%L, 'drop_everything', '{}') $$, gen_random_uuid()),
  '23514', 'unknown_operation', 'only listed operations can be replayed');

-- الخطوة الثانية بوقت مستقبلي، والإرسال
select lives_ok(format($$ select public.offline_apply(%L, 'task_complete_step', %L, %L) $$,
  (select v from ids where k = 'k_step1'), jsonb_build_object('task', (select v from ids where k = 'task'), 'position', 1),
  now() + interval '2 days'), 'a phone with a wrong clock still syncs');
select is((select done_at from public.task_steps where task_id = (select v from ids where k = 'task') and position = 1), now(),
  'but a future time becomes now');
select lives_ok(format($$ select public.offline_apply(%L, 'task_submit', %L, %L) $$,
  (select v from ids where k = 'k_submit'), jsonb_build_object('task', (select v from ids where k = 'task')), now() - interval '4 hours'),
  'submitting offline is applied too');
select is((select submitted_at from public.tasks where id = (select v from ids where k = 'task')), now(),
  'and is never earlier than the last step');

-- ── المحادثة: نفس المفتاح لشخصين مختلفين ───────────────────────────────────────
select public.offline_apply((select v from ids where k = 'k_chat'), 'chat_send', jsonb_build_object(
  'conversation', (select id from public.conversations where kind = 'site' and site_id = (select site from ctx)), 'body', 'وصلت', 'client_id', gen_random_uuid()));
select public.offline_apply((select v from ids where k = 'k_chat'), 'chat_send', jsonb_build_object(
  'conversation', (select id from public.conversations where kind = 'site' and site_id = (select site from ctx)), 'body', 'وصلت', 'client_id', gen_random_uuid()));
select is((select count(*)::int from public.messages where body = 'وصلت'), 1, 'a message sent twice with one key appears once');
select tests.act_as(w2, co) from ctx;
select is(
  (public.offline_apply((select v from ids where k = 'k_chat'), 'chat_send', jsonb_build_object(
    'conversation', (select id from public.conversations where kind = 'site' and site_id = (select site from ctx)), 'body', 'وأنا')) ->> 'replayed')::boolean,
  false, 'keys are per person');

-- ── الحضور بلا اتصال ────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select public.offline_apply((select v from ids where k = 'k_in'), 'attendance_check_in',
  '{"lat": 21.4, "lng": 39.851, "accuracy": 12}', now() - interval '30 minutes');
select is((select check_in_at from public.attendance where user_id = (select w1 from ctx)), now() - interval '30 minutes',
  'an offline check-in keeps the time it happened');
select is((select flags::text || ':' || review from public.attendance where user_id = (select w1 from ctx)), '{offline}:pending',
  'and is flagged for the supervisor to review');
select public.offline_apply((select v from ids where k = 'k_out'), 'attendance_check_out', '{}', now() - interval '2 hours');
select is((select check_out_at from public.attendance where user_id = (select w1 from ctx)), now() - interval '30 minutes',
  'a check-out cannot be earlier than the check-in');

select * from finish();
rollback;
