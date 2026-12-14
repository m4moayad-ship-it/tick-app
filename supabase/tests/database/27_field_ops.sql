-- نقاط العمل، الحالة بضغطة، الاستراحة، سد النقص، التسليم، الطلبات، الكشك، والخريطة
begin;
create extension if not exists pgtap with schema extensions;
select plan(101);

create temp table ctx as
select a.company_id as co, a.site_id as site, b.company_id as co_b, b.site_id as site_b,
       tests.create_user('مالك', null) as owner_u,
       tests.create_user('مشرف', null) as sup,
       tests.create_user('موظف 1', null) as w1,
       tests.create_user('موظف 2', null) as w2,
       tests.create_user('موظف 3', null) as w3,
       tests.create_user('مالك ب', null) as owner_b
from tests.create_company('شركة ميدانية') a, tests.create_company('شركة أخرى') b;
grant select on ctx to authenticated, service_role;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(sup, co, site, 'supervisor') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(w2, co, site, 'worker') from ctx;
select tests.add_member(w3, co, site, 'worker') from ctx;
select tests.add_member(owner_b, co_b, site_b, 'owner') from ctx;
-- الموقع بدائرة 150 م، ومناوبة طوال اليوم
update public.sites set lat = 21.42, lng = 39.82, radius_m = 150 where id = (select site from ctx);
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, service_role;
create temp table toks (k text primary key, v text);
grant all on toks to authenticated, service_role;
insert into public.shifts (company_id, site_id, name, starts, ends)
select co, site, '{"ar": "اليوم"}', '00:00', '23:59' from ctx returning id;
insert into ids select 'shift', id from public.shifts where site_id = (select site from ctx);
create temp table d as select app.company_today((select co from ctx)) as today;
grant select on d to authenticated, service_role;

-- ── الصلاحية ─────────────────────────────────────────────────────────────────
select ok(exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id
  where r.company_id = (select co from ctx) and r.key = 'supervisor' and rp.permission_key = 'field.manage'),
  'a new company gives the supervisor field.manage');
select ok(not exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id
  where r.company_id = (select co from ctx) and r.key = 'worker' and rp.permission_key = 'field.manage'),
  'the worker does not manage field operations');

-- ── نقاط العمل ───────────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.point_save(null, (select site from ctx), '{"ar": "بوابة 3"}') $$,
  '42501', null, 'a worker cannot add a work point');
select tests.act_as(sup, co) from ctx;
insert into ids select 'p1', public.point_save(null, (select site from ctx), '{"ar": "بوابة 3", "en": "Gate 3"}', 1, 21.4201, 39.8201);
insert into ids select 'p2', public.point_save(null, (select site from ctx), '{"ar": "رصيف 2", "en": "Platform 2"}', 2);
select is((select count(*)::int from public.work_points where site_id = (select site from ctx)), 2, 'the supervisor adds two points');
select throws_ok($$ insert into public.work_points (company_id, site_id, name) values ((select co from ctx), (select site from ctx), '{"ar": "مباشر"}') $$,
  '42501', null, 'points are written through the functions only');
select throws_ok($$ select public.point_save(null, (select site from ctx), '{"ar": "نقطة"}', 1, 21.4, null) $$,
  '22023', 'invalid_location', 'a point needs both coordinates or none');
select tests.act_as(w1, co) from ctx;
select is((select count(*)::int from public.work_points), 2, 'workers see the points of their company');
select tests.act_as(owner_b, co_b) from ctx;
select is((select count(*)::int from public.work_points), 0, 'another company sees no points');
select throws_ok(format($$ select public.field_board(%L) $$, (select site from ctx)), '42501', null, 'nor the board of this site');

-- ── التوزيع اليومي ────────────────────────────────────────────────────────────
select tests.act_as(sup, co) from ctx;
insert into ids select 'a1', public.field_assign((select v from ids where k = 'p1'), (select today from d), (select w1 from ctx), (select v from ids where k = 'shift'));
insert into ids select 'a3', public.field_assign((select v from ids where k = 'p2'), (select today from d), (select w3 from ctx), (select v from ids where k = 'shift'));
select throws_ok($$ select public.field_assign((select v from ids where k = 'p2'), (select today from d), (select w1 from ctx), (select v from ids where k = 'shift')) $$,
  '23505', 'already_assigned', 'a person has one point per shift');
select throws_ok($$ select public.field_assign((select v from ids where k = 'p2'), (select today from d), (select owner_b from ctx)) $$,
  '23514', 'assignee_not_member', 'only members of the company can be assigned');
insert into ids select 'temp', public.field_assign((select v from ids where k = 'p1'), (select today from d), null, null, 'temp', 'عامل مؤقت');
select is((select user_id from public.point_assignments where id = (select v from ids where k = 'temp')), null, 'a temp worker is a name only');
select throws_ok($$ select public.field_assign((select v from ids where k = 'p1'), (select today from d), null, null, 'temp', ' ') $$,
  '22023', 'invalid_name', 'a temp worker needs a name');

-- ── الحالة بضغطة ─────────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.field_status_set('on_duty') $$, '23514', 'not_checked_in', 'attendance on: start needs a check-in');
select tests.act_as_admin();
insert into public.attendance (company_id, site_id, user_id, check_in_lat, check_in_lng, check_in_distance_m)
select co, site, w1, 21.42, 39.82, 0 from ctx;
select tests.act_as(w1, co) from ctx;
select is((public.field_my_day() ->> 'state'), 'on_duty', 'a check-in alone means on duty');
select is((public.field_status_set('break') ->> 'state'), 'break', 'the worker takes a break with one tap');
select throws_ok($$ select public.field_status_set('break') $$, '23514', 'invalid_transition', 'a second break tap is refused');
select throws_ok($$ select public.field_status_set('dance') $$, '22023', 'invalid_status', 'unknown statuses are refused');
select is((public.field_status_set('back') ->> 'state'), 'on_duty', '"back" is on duty again');
select is((public.field_my_day() -> 'assignments' -> 0 -> 'point' ->> 'id')::uuid, (select v from ids where k = 'p1'), 'the worker sees today''s place');
select is(jsonb_array_length(public.field_my_day() -> 'assignments' -> 0 -> 'mates'), 1, 'and who else is at the point');
select is((select count(*)::int from public.staff_status), 2, 'the worker reads their own status history');
select throws_ok($$ select public.field_board((select site from ctx)) $$, '42501', null, 'a worker cannot open the live board');
select tests.act_as(w2, co) from ctx;
select is((select count(*)::int from public.staff_status), 0, 'a colleague does not read another worker''s statuses');
select tests.act_as_admin();
select throws_ok($$ update public.staff_status set status = 'on_duty' $$, '42501', null, 'staff_status cannot be edited, even by the admin');
select throws_ok($$ delete from public.staff_status $$, '42501', null, 'nor deleted');

-- ── اللوحة الحية ─────────────────────────────────────────────────────────────
select tests.act_as(sup, co) from ctx;
create temp table board as select public.field_board((select site from ctx)) as b;
grant select on board to authenticated;
select is((select jsonb_array_length(b -> 'points') from board), 2, 'the board lists the points');
select ok((select b -> 'points' -> 0 -> 'people' @> jsonb_build_array(jsonb_build_object('user', (select w1 from ctx), 'state', 'on_duty')) from board),
  'with each person''s state now');
select ok((select b -> 'points' -> 0 -> 'people' @> '[{"state": "temp", "kind": "temp"}]' from board), 'and the temp worker');
select ok((select b -> 'free' @> jsonb_build_array(jsonb_build_object('user', (select w2 from ctx))) from board), 'unassigned staff are offered as reserve');
select is((select (b ->> 'break_minutes')::int from board), 60, 'the break limit is 60 minutes by default');

-- ── تجاوز الاستراحة والنقطة الفارغة (المؤقت) ───────────────────────────────────
select tests.act_as_admin();
insert into public.staff_status (company_id, site_id, user_id, status, at)
select co, site, w2, 'break', now() - interval '2 hours' from ctx;
select ok(app.field_sweep() >= 1, 'the sweep finds the overdue break');
select is((select count(*)::int from public.notifications where kind = 'break_over' and user_id = (select w2 from ctx)), 1, 'the worker is told the break ran over');
select is((select count(*)::int from public.notifications where kind = 'break_over' and user_id = (select sup from ctx)), 1, 'and the supervisor');
select is((select count(*)::int from public.notifications where kind = 'point_empty' and user_id = (select sup from ctx)), 1,
  'nobody at platform 2 after its shift started: the supervisor is told once');
select app.field_sweep();
select is((select count(*)::int from public.notifications where kind in ('break_over', 'point_empty') and user_id = (select sup from ctx)), 2,
  'the sweep does not repeat alerts');
select tests.act_as(sup, co) from ctx;
select ok((select b -> 'free' @> jsonb_build_array(jsonb_build_object('user', (select w2 from ctx), 'state', 'break', 'overdue', true))
           from (select public.field_board((select site from ctx)) b) x), 'the board marks the overdue break');
select tests.act_as_admin();
select throws_ok($$ update public.company_settings set field = '{"break_minutes": 300}' where company_id = (select co from ctx) $$,
  '23514', null, 'the break limit is between 5 and 240 minutes');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.field_settings_set(30, true, 'none', 'tap') $$, '42501', null, 'a worker cannot change the break limit');
select tests.act_as(owner_u, co) from ctx;
select lives_ok($$ select public.field_settings_set(45, true, 'none', 'tap') $$, 'the owner sets the break to 45 minutes');

-- ── سد النقص ─────────────────────────────────────────────────────────────────
select tests.act_as(sup, co) from ctx;
insert into ids select 'cover', public.cover_request((select v from ids where k = 'p2'), (select w2 from ctx), (select v from ids where k = 'shift'), 'غطِّ الرصيف');
select throws_ok($$ select public.cover_request((select v from ids where k = 'p2'), (select w2 from ctx), (select v from ids where k = 'shift')) $$,
  '23505', 'already_requested', 'one open cover request per person and point');
select tests.act_as(w2, co) from ctx;
select is(jsonb_array_length(public.field_my_day() -> 'covers'), 1, 'the asked worker sees the cover request');
select tests.act_as(w3, co) from ctx;
select throws_ok($$ select public.cover_answer((select v from ids where k = 'cover'), true) $$, '42501', null, 'only the asked worker answers');
select tests.act_as(w2, co) from ctx;
select lives_ok($$ select public.cover_answer((select v from ids where k = 'cover'), true) $$, 'the worker accepts');
select is((select kind from public.point_assignments where user_id = (select w2 from ctx) and day = (select today from d)), 'cover',
  'and is now at the empty point as cover');
select throws_ok($$ select public.cover_answer((select v from ids where k = 'cover'), false) $$, '23514', 'already_answered', 'a request is answered once');
select tests.act_as_admin();
select is((select count(*)::int from public.notifications where kind = 'cover_answered' and user_id = (select sup from ctx)), 1, 'the supervisor hears back');

-- ── تسليم الشفت ──────────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.handover_leave((select v from ids where k = 'p1'), ' ', '') $$, '22023', 'handover_empty', 'an empty handover is refused');
insert into ids select 'ho', public.handover_leave((select v from ids where k = 'p1'), 'تذكرتان معلقتان', 'الكاميرا 4 لا تعمل');
select throws_ok($$ select public.handover_receive((select v from ids where k = 'ho')) $$, '42501', null, 'the author cannot receive their own handover');
select tests.act_as(w3, co) from ctx;
select throws_ok($$ select public.handover_leave((select v from ids where k = 'p1'), 'x', '') $$, '42501', null,
  'someone not at the point cannot leave its handover');
select lives_ok($$ select public.handover_receive((select v from ids where k = 'ho')) $$, 'the incoming worker confirms "received"');
select throws_ok($$ select public.handover_receive((select v from ids where k = 'ho')) $$, '23514', 'already_received', 'once only');
select is((select received_by from public.shift_handovers where id = (select v from ids where k = 'ho')), (select w3 from ctx), 'who received it is kept');

-- ── الطلبات ───────────────────────────────────────────────────────────────────
select tests.act_as(sup, co) from ctx;
insert into ids select 'a1_tomorrow', public.field_assign((select v from ids where k = 'p1'), (select today + 1 from d), (select w1 from ctx), (select v from ids where k = 'shift'));
insert into ids select 'a2_tomorrow', public.field_assign((select v from ids where k = 'p1'), (select today + 2 from d), (select w2 from ctx), (select v from ids where k = 'shift'));
insert into ids select 'a3_tomorrow', public.field_assign((select v from ids where k = 'p2'), (select today + 2 from d), (select w3 from ctx), (select v from ids where k = 'shift'));
select tests.act_as(w1, co) from ctx;
insert into ids select 'leave', public.staff_request_create('leave', (select today + 1 from d), (select today + 1 from d), null, null, null, 'ظرف عائلي');
select throws_ok($$ select public.staff_request_create('leave', (select today + 1 from d), null, null, null, null, 'مرة ثانية') $$,
  '23505', 'already_requested', 'no overlapping requests of the same kind');
select throws_ok($$ select public.staff_request_create('permission', (select today from d), null, '11:00', '10:00', null, 'موعد') $$,
  '22023', 'invalid_request', 'a permission needs an end after its start');
select throws_ok($$ select public.staff_request_create('leave', (select today - 1 from d), null, null, null, null, 'متأخر') $$,
  '22023', 'invalid_day', 'no requests for past days');
select tests.act_as_admin();
select is((select count(*)::int from public.notifications where kind = 'field_request' and user_id = (select sup from ctx)), 1, 'the supervisor is told about the leave');
select tests.act_as(w2, co) from ctx;
select is((select count(*)::int from public.staff_requests where user_id = (select w1 from ctx)), 0, 'a colleague does not read the leave request');
select tests.act_as(sup, co) from ctx;
select lives_ok($$ select public.staff_request_decide((select v from ids where k = 'leave'), true, 'بالسلامة') $$, 'the supervisor approves the leave');
select is((select count(*)::int from public.point_assignments where user_id = (select w1 from ctx) and day = (select today + 1 from d)), 0,
  'the leave frees the worker''s place that day');
select throws_ok($$ select public.field_assign((select v from ids where k = 'p1'), (select today + 1 from d), (select w1 from ctx)) $$,
  '23514', 'on_leave', 'nobody is assigned on their leave day');
select tests.act_as_admin();
select ok(exists (select 1 from public.audit_log where company_id = (select co from ctx) and action = 'field' and entity = 'staff_requests'),
  'the decision is in the audit log');
-- تبديل شفت: الزميل أولاً ثم المشرف
select tests.act_as(w2, co) from ctx;
insert into ids select 'swap', public.staff_request_create('swap', (select today + 2 from d), null, null, null, (select w3 from ctx), 'ظرف');
select is((select status from public.staff_requests where id = (select v from ids where k = 'swap')), 'pending_peer', 'a swap waits for the colleague');
select tests.act_as(sup, co) from ctx;
select throws_ok($$ select public.staff_request_decide((select v from ids where k = 'swap'), true) $$, '23514', 'already_answered',
  'the supervisor cannot approve before the colleague');
select tests.act_as(w3, co) from ctx;
select lives_ok($$ select public.staff_request_peer((select v from ids where k = 'swap'), true) $$, 'the colleague agrees');
select tests.act_as(sup, co) from ctx;
select lives_ok($$ select public.staff_request_decide((select v from ids where k = 'swap'), true) $$, 'the supervisor approves the swap');
select is((select point_id from public.point_assignments where user_id = (select w2 from ctx) and day = (select today + 2 from d)),
  (select v from ids where k = 'p2'), 'the two swapped their points that day');
-- نسخ اليوم
select is(public.field_copy_day((select site from ctx), (select today from d), (select today + 1 from d)), 1,
  'copying today to tomorrow skips the worker on leave and the cover/temp places');

-- ── رمز الجهاز المشترك ──────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.pin_set('1234') $$, '22023', 'pin_weak', 'an easy PIN is refused');
select lives_ok($$ select public.pin_set('2580') $$, 'the worker sets a PIN');
select throws_ok($$ select * from app.member_pins $$, '42501', null, 'PIN hashes are not readable by clients');
select tests.act_as(w3, co) from ctx;
select throws_ok($$ select public.pin_reset_for((select w2 from ctx), '4826') $$, '42501', null, 'a worker cannot set a colleague''s PIN');
select tests.act_as(sup, co) from ctx;
select lives_ok($$ select public.pin_reset_for((select w2 from ctx), '4826') $$, 'the supervisor resets a worker''s PIN');

-- ── الكشك ────────────────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.kiosk_create((select site from ctx), 'تابلت البوابة', 21.42, 39.82) $$, '42501', null, 'a worker cannot register a kiosk');
select tests.act_as(sup, co) from ctx;
select throws_ok($$ select public.kiosk_create((select site from ctx), 'تابلت', 21.45, 39.85) $$, '23514', 'outside_geofence',
  'the kiosk must stand inside the site');
insert into toks select 'k', public.kiosk_create((select site from ctx), 'تابلت البوابة', 21.4201, 39.8201) ->> 'token';
select matches((select v from toks where k = 'k'), '^[0-9a-f]{64}$', 'the device gets a random token once');
select throws_ok($$ select token_hash from public.kiosks $$, '42501', null, 'the token fingerprint is not readable');
select throws_ok($$ select public.kiosk_roster((select v from toks where k = 'k')) $$, '42501', null, 'kiosk calls are for the server only');

set local role service_role;
select is(jsonb_array_length(public.kiosk_roster((select v from toks where k = 'k')) -> 'people'), 4, 'the kiosk lists the site''s people (not the owner)');
select throws_ok($$ select public.kiosk_roster(repeat('a', 64)) $$, '42501', 'kiosk_invalid', 'an unknown token is refused');
select is(public.kiosk_open((select v from toks where k = 'k'), (select w1 from ctx), '0000') ->> 'left', '4', 'a wrong PIN says how many tries are left');
select public.kiosk_open((select v from toks where k = 'k'), (select w1 from ctx), '0000') from generate_series(1, 3);
select is(public.kiosk_open((select v from toks where k = 'k'), (select w1 from ctx), '0000') ->> 'reason', 'locked', 'five wrong PINs lock the person');
select is(public.kiosk_open((select v from toks where k = 'k'), (select w1 from ctx), '2580') ->> 'reason', 'locked', 'even the right PIN waits 15 minutes');
select is(public.kiosk_open((select v from toks where k = 'k'), (select w3 from ctx), '2580') ->> 'reason', 'no_pin', 'a person without a PIN is told so');
insert into toks select 's', public.kiosk_open((select v from toks where k = 'k'), (select w2 from ctx), '4826') ->> 'session';
select ok((select v from toks where k = 's') is not null, 'the right PIN opens a short session');
select is(public.kiosk_act((select v from toks where k = 'k'), (select v from toks where k = 's'), 'check_in') -> 'person' ->> 'checked_in', 'true',
  'the worker checks in at the kiosk');
select is((select source from public.attendance where user_id = (select w2 from ctx) and check_out_at is null), 'kiosk', 'recorded as a kiosk check-in at its place');
select is(public.kiosk_act((select v from toks where k = 'k'), (select v from toks where k = 's'), 'back') -> 'person' ->> 'state', 'on_duty',
  'and comes back from the break on the kiosk');
select throws_ok($$ select public.kiosk_act((select v from toks where k = 'k'), 'nope', 'check_out') $$, '42501', 'kiosk_session_expired',
  'actions need the session');
update public.kiosks set fail_count = 19, fail_window_at = now() where token_hash = encode(extensions.digest((select v from toks where k = 'k'), 'sha256'), 'hex');
select is(public.kiosk_open((select v from toks where k = 'k'), (select w2 from ctx), '1357') ->> 'reason', 'kiosk_locked', '20 wrong PINs in 15 minutes lock the device');
reset role;
select tests.act_as(sup, co) from ctx;
select lives_ok($$ select public.kiosk_revoke((select id from public.kiosks where site_id = (select site from ctx))) $$, 'the supervisor revokes the kiosk');
set local role service_role;
select throws_ok($$ select public.kiosk_roster((select v from toks where k = 'k')) $$, '42501', 'kiosk_invalid', 'a revoked kiosk stops working');
reset role;

-- ── الخريطة ──────────────────────────────────────────────────────────────────
select tests.act_as_admin();
insert into public.attendance (company_id, site_id, user_id, check_in_lat, check_in_lng, check_in_distance_m, check_out_at, check_in_at)
select co, site, w3, 21.43, 39.83, 1200, now() - interval '1 minute', now() - interval '2 hours' from ctx;
select tests.act_as(sup, co) from ctx;
create temp table mp as select public.field_map((select site from ctx)) as m;
grant select on mp to authenticated;
select is((select jsonb_array_length(m -> 'points') from mp), 2, 'the map shows the work points');
select ok((select m -> 'attendance' @> '[{"in": {"outside": true}}]' from mp), 'and marks a check-in outside the boundary');
select ok((select m -> 'attendance' @> '[{"source": "kiosk"}]' from mp), 'kiosk check-ins appear at the kiosk''s place');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.field_map((select site from ctx)) $$, '42501', null, 'workers cannot open the map of everyone');

-- ── إشعار الجوال يفتح الصفحة الصحيحة ─────────────────────────────────────────
select tests.act_as_admin();
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
select w1, 'https://push.example/field-' || w1, repeat('a', 87), repeat('b', 22) from ctx;
insert into public.notifications (company_id, user_id, site_id, kind, data)
select co, w1, site, 'cover_request', '{}' from ctx;
insert into public.notifications (company_id, user_id, site_id, kind, data)
select co, w1, site, 'point_empty', '{}' from ctx;
select is((select url from public.push_outbox where user_id = (select w1 from ctx) and kind = 'cover_request' order by id desc limit 1),
  '/m/shift', 'a cover request push opens my shift');
select is((select url from public.push_outbox where user_id = (select w1 from ctx) and kind = 'point_empty' order by id desc limit 1),
  '/m/field', 'an empty-post push opens the live board');

-- ── الوحدة مطفأة ──────────────────────────────────────────────────────────────
select tests.act_as_admin();
update public.company_settings set modules = modules || '{"shifts": false}' where company_id = (select co from ctx);
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.field_my_day() $$, '55000', 'module_disabled', 'shifts off: the field screens refuse');
select is((select count(*)::int from public.work_points), 0, 'and the points are hidden');
select tests.act_as(sup, co) from ctx;
select is((select jsonb_array_length(m -> 'points') from (select public.field_map((select site from ctx)) m) x), 0,
  'the map keeps the boundary and check-ins but drops the points');

select * from finish();
rollback;
