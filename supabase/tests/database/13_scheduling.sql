-- الجدولة والأتمتة: التكرار، التوليد بلا تكرار، التقاويم، التنبؤ بلا حجز، الفحص المسبق،
-- الحضور، المناوبات والتناوب العادل، سلم التصعيد، والإشعارات.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

-- ── التكرار (مرآة packages/domain/src/rrule.ts) ─────────────────────────────
select ok(app.rrule_valid('FREQ=WEEKLY;BYDAY=SU,MO,TU'), 'a weekly rule with days is valid');
select ok(app.rrule_valid('FREQ=MONTHLY;BYDAY=-1TH'), 'the last Thursday of the month is valid');
select ok(not app.rrule_valid('FREQ=YEARLY'), 'yearly is not supported');
select ok(not app.rrule_valid('FREQ=WEEKLY;BYDAY=1FR'), 'an ordinal day only makes sense monthly');
select ok(not app.rrule_valid('FREQ=DAILY;INTERVAL=0'), 'an interval of zero is rejected');
select ok(not app.rrule_valid('FREQ=DAILY;COUNT=3'), 'unknown parts are rejected');
-- 2026-11-15 أحد
select ok(app.rrule_matches('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU', '2026-11-15', '2026-11-29') and not app.rrule_matches('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU', '2026-11-15', '2026-11-22'),
  'every other Sunday skips the week in between');
select ok(app.rrule_matches('FREQ=MONTHLY;BYDAY=-1TH', '2026-01-01', '2026-11-26') and not app.rrule_matches('FREQ=MONTHLY;BYDAY=-1TH', '2026-01-01', '2026-11-19'),
  'the last Thursday of November 2026 is the 26th');
select ok(not app.rrule_matches('FREQ=MONTHLY', '2026-01-31', '2027-02-28'), 'the 31st does not fall back to a shorter month');
select ok(app.rrule_matches('FREQ=MONTHLY;BYMONTHDAY=-1', '2026-01-01', '2027-02-28'), 'BYMONTHDAY=-1 is the last day of each month');
select ok(app.rrule_matches('FREQ=DAILY;INTERVAL=3', '2026-11-15', '2026-11-21') and not app.rrule_matches('FREQ=DAILY;INTERVAL=3', '2026-11-15', '2026-11-20'),
  'every third day counts from the start');
select ok(not app.rrule_matches('FREQ=DAILY;UNTIL=20261120', '2026-11-15', '2026-11-21'), 'nothing after UNTIL');

-- ── التجهيز ────────────────────────────────────────────────────────────────
create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('مالك', '+966500000131') as owner_u,
       tests.create_user('مشرف', '+966500000132') as super_u,
       tests.create_user('عامل 1', '+966500000133') as w1,
       tests.create_user('عامل 2', '+966500000134') as w2,
       tests.create_user('أمين', '+966500000135') as keeper,
       tests.create_user('من خارج الموقع', '+966500000136') as outsider
from tests.create_company('شركة الجدولة') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(super_u, co, site, 'supervisor') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(w2, co, site, 'worker') from ctx;
select tests.add_member(keeper, co, site, 'warehouse_keeper') from ctx;
update public.sites set lat = 21.4, lng = 39.85, radius_m = 150 where id = (select site from ctx);
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

select tests.act_as(owner_u, co) from ctx;
insert into public.warehouses (company_id, site_id, name, feeds_readiness) select co, site, '{"ar": "مخزن الموقع"}', true from ctx;
insert into public.warehouses (company_id, site_id, name, feeds_readiness) select co, site, '{"ar": "الرئيسي"}', false from ctx;
insert into ids select 'store', id from public.warehouses where name ->> 'ar' = 'مخزن الموقع' and company_id = (select co from ctx);
insert into ids select 'main', id from public.warehouses where name ->> 'ar' = 'الرئيسي' and company_id = (select co from ctx);
insert into ids select 'kg', id from public.units where company_id = (select co from ctx) and code = 'kg';
insert into public.items (company_id, name, unit_id) select co, '{"ar": "رز"}', (select v from ids where k = 'kg') from ctx;
insert into ids select 'rice', id from public.items where company_id = (select co from ctx);
select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'store'), 10, null, current_date + 30);
select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'main'), 50, null, current_date + 60);

insert into ids select 'tpl', public.tpl_create('{"ar": "رز مطبوخ"}');
insert into ids select 'ver', id from public.template_versions where template_id = (select v from ids where k = 'tpl');
update public.template_versions set needs_final_photo = false, default_size = 10 where id = (select v from ids where k = 'ver');
insert into public.template_steps (company_id, version_id, position, title) select co, (select v from ids where k = 'ver'), 0, '{"ar": "اطبخ"}' from ctx;
insert into public.template_requirements (company_id, version_id, kind, item_id, qty_per_size, unit_id, position)
select co, (select v from ids where k = 'ver'), 'material', (select v from ids where k = 'rice'), 0.5, (select v from ids where k = 'kg'), 0 from ctx;
select public.tpl_publish((select v from ids where k = 'ver'));

-- ── الصلاحيات والتحقق ──────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok(
  $$ select public.schedule_save(null, (select site from ctx), (select v from ids where k = 'tpl'), 'FREQ=DAILY', app.company_today((select co from ctx)) + 1, '{10:00}', 'person', null, (select w1 from ctx)) $$,
  '42501', null, 'a worker cannot create schedules'
);
select tests.act_as(owner_u, co) from ctx;
select throws_ok(
  $$ select public.schedule_save(null, (select site from ctx), (select v from ids where k = 'tpl'), 'FREQ=YEARLY', app.company_today((select co from ctx)) + 1, '{10:00}', 'person', null, (select w1 from ctx)) $$,
  '23514', 'invalid_rrule', 'an unsupported rule is rejected'
);

-- ── التوليد: موعد الغد يُنشأ مرة واحدة، ويُقيَّم تنبؤياً بلا حجز ────────────────────
insert into ids select 's1', public.schedule_save(null, (select site from ctx), (select v from ids where k = 'tpl'), 'FREQ=DAILY',
  app.company_today((select co from ctx)) + 1, '{10:00}', 'person', 10, (select w1 from ctx));
insert into ids select 't1', task_id from public.schedule_runs where schedule_id = (select v from ids where k = 's1');
select is((select count(*)::int from public.schedule_runs where schedule_id = (select v from ids where k = 's1')), 1, 'saving generates tomorrow''s occurrence once');
select is((select status || '/' || forecast from public.tasks where id = (select v from ids where k = 't1')), 'new/ready', 'tomorrow''s task stays new with a ready forecast');
select is((select count(*)::int from public.reservations where task_id = (select v from ids where k = 't1')), 0, 'a forecast does not reserve stock');
select tests.act_as_admin();
select app.generate_schedules();
select app.generate_schedules();
select tests.act_as(owner_u, co) from ctx;
select is((select count(*)::int from public.tasks where schedule_id = (select v from ids where k = 's1')), 1, 'running the generator again creates nothing new');

-- حجم أكبر من الرصيد: تنبؤ بالتوقف، بلا طلب نقص (يظهر في قائمة "بكرة")
insert into ids select 's2', public.schedule_save(null, (select site from ctx), (select v from ids where k = 'tpl'), 'FREQ=DAILY',
  app.company_today((select co from ctx)) + 1, '{12:00}', 'person', 30, (select w1 from ctx));
insert into ids select 't2', task_id from public.schedule_runs where schedule_id = (select v from ids where k = 's2');
select is((select forecast from public.tasks where id = (select v from ids where k = 't2')), 'blocked', '15 kg tomorrow with 10 in stock forecasts blocked');
select is((select count(*)::int from public.shortage_requests where task_id = (select v from ids where k = 't2')), 0, 'a forecast opens no shortage request');
select tests.act_as(keeper, co) from ctx;
select is((select (i ->> 'required')::numeric from jsonb_array_elements(public.precheck_tomorrow((select site from ctx)) -> 'items') i), 20::numeric,
  'tomorrow''s list adds up both tasks: 5 + 15 kg');
select is((select (i ->> 'shortfall')::numeric from jsonb_array_elements(public.precheck_tomorrow((select site from ctx)) -> 'items') i), 10::numeric,
  'with 10 kg on site the shortfall is 10 kg');
select is((select (i ->> 'main_available')::numeric from jsonb_array_elements(public.precheck_tomorrow((select site from ctx)) -> 'items') i), 50::numeric,
  'the list shows what the main warehouse can send');
select is((public.precheck_tomorrow((select site from ctx)) ->> 'blocked')::int, 1, 'one of tomorrow''s tasks is blocked');

-- ── التقاويم: تخطٍّ، تغيير الوقت، تغيير الحجم ─────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
insert into public.calendars (company_id, name, kind) select co, '{"ar": "إجازة"}', 'holiday' from ctx;
insert into ids select 'cal_off', id from public.calendars where name ->> 'ar' = 'إجازة';
insert into public.calendar_exceptions (company_id, calendar_id, name, starts_on, ends_on, action)
select co, (select v from ids where k = 'cal_off'), '{"ar": "يوم إجازة"}', app.company_today(co) + 1, app.company_today(co) + 1, 'skip' from ctx;
insert into public.calendars (company_id, name, kind) select co, '{"ar": "الموسم"}', 'season' from ctx;
insert into ids select 'cal_season', id from public.calendars where name ->> 'ar' = 'الموسم';
insert into public.calendar_exceptions (company_id, calendar_id, name, starts_on, ends_on, action, times)
select co, (select v from ids where k = 'cal_season'), '{"ar": "وقت الموسم"}', app.company_today(co) + 1, app.company_today(co) + 3, 'retime', '{17:30}' from ctx;
insert into public.calendar_exceptions (company_id, calendar_id, name, starts_on, ends_on, action, size_factor)
select co, (select v from ids where k = 'cal_season'), '{"ar": "حجم الموسم"}', app.company_today(co) + 1, app.company_today(co) + 3, 'resize', 0.5 from ctx;

insert into ids select 's_off', public.schedule_save(null, (select site from ctx), (select v from ids where k = 'tpl'), 'FREQ=DAILY',
  app.company_today((select co from ctx)) + 1, '{09:00}', 'person', 2, (select w1 from ctx), null, null, array[(select v from ids where k = 'cal_off')]);
select is((select outcome from public.schedule_runs where schedule_id = (select v from ids where k = 's_off')), 'skipped', 'a holiday skips the occurrence');
select is((select count(*)::int from public.tasks where schedule_id = (select v from ids where k = 's_off')), 0, 'and no task is created');

insert into ids select 's_season', public.schedule_save(null, (select site from ctx), (select v from ids where k = 'tpl'), 'FREQ=DAILY',
  app.company_today((select co from ctx)) + 1, '{09:00}', 'person', 4, (select w1 from ctx), null, null, array[(select v from ids where k = 'cal_season')]);
select is((select to_char(occurrence_at at time zone 'Asia/Riyadh', 'HH24:MI') from public.schedule_runs where schedule_id = (select v from ids where k = 's_season')),
  '17:30', 'the season moves the time');
select is((select size from public.tasks where schedule_id = (select v from ids where k = 's_season')), 2::numeric, 'and halves the size');
select is((select count(*)::int from public.schedule_week((select site from ctx), app.company_today((select co from ctx)) + 1, 3)
           where schedule_id = (select v from ids where k = 's_season')), 3, 'the week view shows the next three days');

-- موقف: لا يولّد شيئاً
select tests.act_as_admin();
insert into public.schedules (company_id, site_id, template_id, rrule, starts_on, times, assignment, assignee_id, paused)
select co, site, (select v from ids where k = 'tpl'), 'FREQ=DAILY', app.company_today(co) + 1, '{11:00}', 'person', w1, true from ctx;
insert into ids select 's_paused', id from public.schedules where paused and company_id = (select co from ctx);
select app.generate_schedules();
select is((select count(*)::int from public.schedule_runs where schedule_id = (select v from ids where k = 's_paused')), 0, 'a paused schedule generates nothing');

-- فشل التوليد يُسجَّل ويُبلَّغ مدير الجداول
update public.memberships set active = false where user_id = (select w2 from ctx);
insert into public.schedules (company_id, site_id, template_id, rrule, starts_on, times, assignment, assignee_id)
select co, site, (select v from ids where k = 'tpl'), 'FREQ=DAILY', app.company_today(co) + 1, '{13:00}', 'person', w2 from ctx;
insert into ids select 's_fail', id from public.schedules where assignee_id = (select w2 from ctx);
select app.generate_schedules();
select is((select outcome || ':' || reason from public.schedule_runs where schedule_id = (select v from ids where k = 's_fail')), 'failed:assignee_not_member', 'a failed occurrence is recorded with its reason');
select ok(exists (select 1 from public.notifications where kind = 'schedule_failed' and user_id = (select owner_u from ctx)), 'and the schedule managers are notified');
update public.memberships set active = true where user_id = (select w2 from ctx);

-- ── اليوم يأتي: التنبؤ يتحول لفحص كامل وحجز ───────────────────────────────────────
update public.tasks set due_at = now() + interval '1 hour' where id = (select v from ids where k = 't1');
select ok(app.enqueue_day_turn() >= 1, 'when its day comes the task is queued');
select app.process_readiness_jobs();
select is((select status || '/' || coalesce(forecast, '-') from public.tasks where id = (select v from ids where k = 't1')), 'ready/-', 'it is checked for real and becomes ready');
select is((select sum(qty) from public.reservations where task_id = (select v from ids where k = 't1')), 5::numeric, 'and now reserves its 5 kg');

-- ── الحضور ─────────────────────────────────────────────────────────────────
select tests.act_as(w2, co) from ctx;
select throws_ok($$ select public.attendance_check_in(21.41, 39.85, 10) $$, '23514', 'outside_geofence', 'checking in 1 km away is refused');
select throws_ok($$ select public.attendance_check_in(21.4, 39.85, 5, true) $$, '42501', null, 'a simulated position is only for demo companies');
select isnt(public.attendance_check_in(21.4005, 39.8502, 8), null, 'checking in inside the site works');
select throws_ok($$ select public.attendance_check_in(21.4, 39.85, 5) $$, '23505', 'already_checked_in', 'one open check-in at a time');
select is((select count(*)::int from public.attendance), 1, 'a worker sees only their own attendance');

-- ── المناوبات: التقاط للحاضر، وتناوب عادل للأقل حملاً ───────────────────────────────
select tests.act_as(owner_u, co) from ctx;
insert into public.shifts (company_id, site_id, name, starts, ends) select co, site, '{"ar": "الصباحية"}', '00:00', '23:59' from ctx;
insert into ids select 'shift', id from public.shifts where company_id = (select co from ctx);
insert into public.shift_members (company_id, shift_id, user_id) select co, (select v from ids where k = 'shift'), w1 from ctx;
insert into public.shift_members (company_id, shift_id, user_id) select co, (select v from ids where k = 'shift'), w2 from ctx;
select throws_ok(
  $$ insert into public.shift_members (company_id, shift_id, user_id) select co, (select v from ids where k = 'shift'), outsider from ctx $$,
  '23514', 'assignee_not_member', 'only members of the site can join its shift'
);

select tests.act_as_admin();
insert into public.schedules (company_id, site_id, template_id, rrule, starts_on, times, assignment, shift_id)
select co, site, (select v from ids where k = 'tpl'), 'FREQ=DAILY', app.company_today(co) + 7, '{08:00}', 'rotation', (select v from ids where k = 'shift') from ctx;
insert into ids select 's_rot', id from public.schedules where assignment = 'rotation' and company_id = (select co from ctx);
insert into ids select 't_rot', app.create_task(co, (select v from ids where k = 'tpl'), site, now() + interval '10 minutes', 2, null, null, 'normal', null,
  (select v from ids where k = 'shift'), (select v from ids where k = 's_rot'), now() + interval '10 minutes') from ctx;
select is((select assignee_id from public.tasks where id = (select v from ids where k = 't_rot')), null, 'a rotation task waits in the shift pool');
select app.bind_shift_tasks((select site from ctx));
select is((select assignee_id from public.tasks where id = (select v from ids where k = 't_rot')), (select w2 from ctx),
  'it goes to the present member (w1 is not checked in)');

insert into public.schedules (company_id, site_id, template_id, rrule, starts_on, times, assignment, shift_id)
select co, site, (select v from ids where k = 'tpl'), 'FREQ=DAILY', app.company_today(co) + 7, '{09:00}', 'shift', (select v from ids where k = 'shift') from ctx;
insert into ids select 't_pool', app.create_task(co, (select v from ids where k = 'tpl'), site, now() + interval '20 minutes', 2, null, null, 'normal', null,
  (select v from ids where k = 'shift'), (select id from public.schedules where assignment = 'shift' and company_id = (select co from ctx)), now() + interval '20 minutes') from ctx;
select app.bind_shift_tasks((select site from ctx));
select is((select assignee_id from public.tasks where id = (select v from ids where k = 't_pool')), null, 'a shift task is not auto-assigned');
select ok(app.can_take_shift_task((select t from public.tasks t where id = (select v from ids where k = 't_pool')), (select w2 from ctx))
          and not app.can_take_shift_task((select t from public.tasks t where id = (select v from ids where k = 't_pool')), (select w1 from ctx)),
  'only present members of the shift can pick it up');

-- التناوب العادل: w1 حضر أيضاً، لكن عليه 3 مهام هذا الأسبوع وعلى w2 مهمة واحدة
insert into public.attendance (company_id, site_id, user_id, check_in_lat, check_in_lng, check_in_distance_m)
select co, site, w1, 21.4, 39.85, 0 from ctx;
insert into ids select 't_rot2', app.create_task(co, (select v from ids where k = 'tpl'), site, now() + interval '10 minutes', 2, null, null, 'normal', null,
  (select v from ids where k = 'shift'), (select v from ids where k = 's_rot'), now() + interval '11 minutes') from ctx;
select app.bind_shift_tasks((select site from ctx));
select is((select assignee_id from public.tasks where id = (select v from ids where k = 't_rot2')), (select w2 from ctx),
  'with both present, the next rotation task goes to the less loaded member');

-- ── سلم التصعيد ─────────────────────────────────────────────────────────────
insert into ids select 't_late', app.create_task(co, (select v from ids where k = 'tpl'), site, now() - interval '15 minutes', 2, w1, null, 'normal', null) from ctx;
select app.scan_escalations();
select app.scan_escalations();
select is((select string_agg(level || ':' || notify_role || ':' || reason, ',' order by level) from public.escalations where task_id = (select v from ids where k = 't_late')),
  '1:supervisor:overdue', '15 minutes late reaches the first step only, once');
select ok(exists (select 1 from public.task_events where task_id = (select v from ids where k = 't_late') and kind = 'escalated'), 'the escalation is in the task history');

select tests.act_as(super_u, co) from ctx;
select is((select count(*)::int from public.notifications where kind = 'escalation'), 1, 'the supervisor gets one escalation notification');
select is(public.notifications_mark_read(), 1, 'and can mark it read');
select tests.act_as(w1, co) from ctx;
select is((select count(*)::int from public.notifications where kind = 'escalation'), 0, 'a worker does not see the supervisor''s notifications');

select * from finish();
rollback;
