-- طرق التحضير، باركود المشرف الدوّار، مفتاح الاستراحة، وتأكيد الرجوع منها
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

create temp table ctx as
select a.company_id as co, a.site_id as site, b.company_id as co_b, b.site_id as site_b,
       tests.create_user('مالك', null) as owner_u,
       tests.create_user('مشرف', null) as sup,
       tests.create_user('موظف 1', null) as w1,
       tests.create_user('موظف 2', null) as w2,
       tests.create_user('موظف 3', null) as w3,
       tests.create_user('موظف ب', null) as wb
from tests.create_company('شركة الخيارات') a, tests.create_company('شركة أخرى') b;
grant select on ctx to authenticated, service_role;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(sup, co, site, 'supervisor') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(w2, co, site, 'worker') from ctx;
select tests.add_member(w3, co, site, 'worker') from ctx;
select tests.add_member(wb, co_b, site_b, 'worker') from ctx;
update public.sites set lat = 21.42, lng = 39.82, radius_m = 150 where id = (select site from ctx);
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, service_role;
create temp table toks (k text primary key, v text);
grant all on toks to authenticated, service_role;

-- ── الإعدادات ────────────────────────────────────────────────────────────────
select tests.act_as_admin();
select throws_ok($$ update public.company_settings set attendance = attendance || '{"methods": {"location": false, "qr": "off", "kiosk": false}}'
  where company_id = (select co from ctx) $$, '23514', null, 'at least one attendance method stays on');
select throws_ok($$ update public.company_settings set attendance = attendance || '{"methods": {"qr": "photo"}}'
  where company_id = (select co from ctx) $$, '23514', null, 'the QR mode is off, only or with_location');
select throws_ok($$ update public.company_settings set field = field || '{"return_confirm": "anyone"}'
  where company_id = (select co from ctx) $$, '23514', null, 'the return confirmation is none, supervisor or peer');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.field_settings_set(60, false, 'none', 'tap') $$, '42501', null, 'a worker cannot change the break options');
select tests.act_as(owner_u, co) from ctx;
select throws_ok($$ select public.field_settings_set(60, true, 'boss', 'tap') $$, '22023', 'invalid_settings', 'unknown confirmation modes are refused');
select lives_ok($$ update public.company_settings set attendance = attendance || '{"methods": {"location": false, "qr": "only", "kiosk": false}}' $$,
  'the owner keeps only the supervisor QR');

-- ── الطريقة المطفأة ترفضها القاعدة ─────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.attendance_check_in(21.42, 39.82, 10) $$, '23514', 'method_disabled', 'location check-in is refused when the method is off');
select tests.act_as_admin();
select throws_ok($$ insert into public.attendance (company_id, site_id, user_id, check_in_lat, check_in_lng, check_in_distance_m, source)
  select co, site, w1, 21.42, 39.82, 0, 'kiosk' from ctx $$, '23514', 'method_disabled', 'kiosk check-in is refused when the method is off');
select throws_ok($$ insert into public.attendance (company_id, site_id, user_id, source) select co, site, w1, 'device' from ctx $$,
  '23514', null, 'only QR check-ins may have no location');

-- ── باركود المشرف ─────────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.attendance_qr_issue((select site from ctx)) $$, '42501', null, 'a worker cannot show the attendance QR');
select tests.act_as(sup, co) from ctx;
insert into toks select 'q1', public.attendance_qr_issue((select site from ctx)) ->> 'token';
select matches((select v from toks where k = 'q1'), '^[0-9a-f]{32}$', 'the supervisor gets a random token');
select tests.act_as_admin();
select is((select count(*)::int from app.attendance_qr where token_hash = (select v from toks where k = 'q1')), 0, 'the token itself is not stored');
select is((select count(*)::int from app.attendance_qr where token_hash = encode(extensions.digest((select v from toks where k = 'q1'), 'sha256'), 'hex')
  and expires_at <= now() + interval '45 seconds'), 1, 'only its fingerprint, valid 45 seconds');

select tests.act_as(sup, co) from ctx;
select throws_ok($$ select public.attendance_check_in_qr((select v from toks where k = 'q1')) $$, '23514', 'qr_self', 'the supervisor cannot check in with their own QR');
select tests.act_as(wb, co_b) from ctx;
select throws_ok($$ select public.attendance_check_in_qr((select v from toks where k = 'q1')) $$, '23514', null, 'another company cannot use the QR');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.attendance_check_in_qr('not-a-token') $$, '23514', 'qr_invalid', 'garbage is not a token');
select throws_ok($$ select public.attendance_check_in_qr(repeat('a', 32)) $$, '23514', 'qr_invalid', 'an unknown token is refused');
select lives_ok($$ insert into ids select 'att1', (public.attendance_check_in_qr((select v from toks where k = 'q1')) ->> 'id')::uuid $$,
  'the worker checks in by scanning the QR');
select is((select source from public.attendance where id = (select v from ids where k = 'att1')), 'qr', 'the source is qr');
select is((select verified_by from public.attendance where id = (select v from ids where k = 'att1')), (select sup from ctx), 'and who showed the QR');
select is((select check_in_lat from public.attendance where id = (select v from ids where k = 'att1')), null, 'QR only: no location is kept');
select throws_ok($$ select public.attendance_check_in_qr((select v from toks where k = 'q1')) $$, '23505', 'already_checked_in', 'no second check-in');

select tests.act_as_admin();
update app.attendance_qr set expires_at = now() - interval '1 second';
select tests.act_as(w2, co) from ctx;
select throws_ok($$ select public.attendance_check_in_qr((select v from toks where k = 'q1')) $$, '23514', 'qr_expired', 'an old QR (a photo of it) has expired');

-- الباركود مع الموقع: لازم الاثنين
select tests.act_as_admin();
update public.company_settings set attendance = attendance || '{"methods": {"location": false, "qr": "with_location", "kiosk": false}}'
where company_id = (select co from ctx);
select tests.act_as(sup, co) from ctx;
insert into toks select 'q2', public.attendance_qr_issue((select site from ctx)) ->> 'token';
select tests.act_as(w2, co) from ctx;
select throws_ok($$ select public.attendance_check_in_qr((select v from toks where k = 'q2')) $$, '23514', 'low_accuracy', 'QR with location needs the location');
select throws_ok($$ select public.attendance_check_in_qr((select v from toks where k = 'q2'), 21.45, 39.82, 10) $$, '23514', 'outside_geofence', 'and inside the site');
select lives_ok($$ insert into ids select 'att2', (public.attendance_check_in_qr((select v from toks where k = 'q2'), 21.42, 39.82, 10) ->> 'id')::uuid $$,
  'QR plus location inside the site works');
select is((select check_in_distance_m from public.attendance where id = (select v from ids where k = 'att2')), 0, 'and keeps the location');

-- ── مفتاح الاستراحة ───────────────────────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
select lives_ok($$ select public.field_settings_set(60, false, 'none', 'tap') $$, 'the owner turns breaks off');
select tests.act_as(w1, co) from ctx;
select is((public.field_my_day() ->> 'break_enabled')::boolean, false, 'the worker''s screen knows breaks are off');
select throws_ok($$ select public.field_status_set('break') $$, '23514', 'break_disabled', 'and the break tap is refused');
select is((public.field_status_set('off_site') ->> 'state'), 'off_site', 'off site still works');
select is((public.field_status_set('back') ->> 'state'), 'on_duty', 'and back from off site needs no confirmation');

-- ── تأكيد المشرف بضغطة ────────────────────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
select lives_ok($$ select public.field_settings_set(60, true, 'supervisor', 'tap') $$, 'the owner asks for supervisor confirmation');
select tests.act_as(w1, co) from ctx;
select public.field_status_set('break');
insert into ids select 'r1', (public.field_status_set('back') ->> 'pending_return')::uuid;
select is((public.field_my_day() ->> 'state'), 'break', '"back" waits on break until confirmed');
select is((public.field_my_day() -> 'pending_return' ->> 'id')::uuid, (select v from ids where k = 'r1'), 'the worker sees the pending return');
select tests.act_as_admin();
select is((select count(*)::int from public.notifications where user_id = (select sup from ctx) and kind = 'return_confirm'), 1,
  'the supervisor is asked to confirm');
select tests.act_as(w2, co) from ctx;
select throws_ok($$ select public.return_confirm((select v from ids where k = 'r1'), true) $$, '42501', null, 'a colleague cannot confirm in supervisor mode');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.return_confirm((select v from ids where k = 'r1'), true) $$, '42501', null, 'nobody confirms their own return');
select tests.act_as(sup, co) from ctx;
select is((public.field_board((select site from ctx)) -> 'returns' -> 0 ->> 'id')::uuid, (select v from ids where k = 'r1'), 'the board lists the pending return');
select lives_ok($$ select public.return_confirm((select v from ids where k = 'r1'), true) $$, 'the supervisor confirms');
select tests.act_as(w1, co) from ctx;
select is((public.field_my_day() ->> 'state'), 'on_duty', 'the worker is back on duty');
select ok((select at from public.staff_status where user_id = (select w1 from ctx) and status = 'back' order by at desc limit 1)
  = (select requested_at from public.return_confirmations where id = (select v from ids where k = 'r1')), 'counted from the "back" tap, not the confirmation');
select tests.act_as_admin();
select is((select (data ->> 'accepted')::boolean from public.notifications where user_id = (select w1 from ctx) and kind = 'return_decided'), true,
  'the worker hears it was confirmed');
select tests.act_as(sup, co) from ctx;
select throws_ok($$ select public.return_confirm((select v from ids where k = 'r1'), true) $$, '23514', 'return_not_pending', 'a decided return stays decided');

-- ── تأكيد زميل بمسح باركود الراجع ──────────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
select public.field_settings_set(60, true, 'peer', 'scan');
select tests.act_as(w1, co) from ctx;
select public.field_status_set('break');
insert into ids select 'r2', (public.field_status_set('back') ->> 'pending_return')::uuid;
insert into toks select 'rq', public.return_qr((select v from ids where k = 'r2')) ->> 'token';
select tests.act_as(w2, co) from ctx;
select throws_ok($$ select public.return_confirm((select v from ids where k = 'r2'), true) $$, '42501', null, 'scan mode: a colleague cannot just tap');
select throws_ok($$ select public.return_qr((select v from ids where k = 'r2')) $$, '42501', null, 'only the returning worker shows the QR');
select tests.act_as(w3, co) from ctx;
select throws_ok($$ select public.return_confirm_scan((select v from toks where k = 'rq')) $$, '42501', null, 'a colleague who is not on duty cannot confirm');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.return_confirm_scan((select v from toks where k = 'rq')) $$, '23514', 'qr_self', 'the worker cannot scan their own QR');
select tests.act_as(w2, co) from ctx;
select is((public.return_confirm_scan((select v from toks where k = 'rq')) -> 'name' ->> 'ar'), 'موظف 1', 'an on-duty colleague at the site scans and confirms');
select is((select count(*)::int from public.return_confirmations), 1, 'the confirmer sees only what they confirmed');
select tests.act_as(w3, co) from ctx;
select is((select count(*)::int from public.return_confirmations), 0, 'other workers see none');
select tests.act_as(wb, co_b) from ctx;
select is((select count(*)::int from public.return_confirmations), 0, 'another company sees none');
select throws_ok($$ insert into public.return_confirmations (company_id, site_id, user_id, break_at, mode, method)
  select co, site, w1, now(), 'peer', 'tap' from ctx $$, '42501', null, 'confirmations are written through the functions only');

-- ── لا تنبيه تجاوز لمن ينتظر التأكيد ───────────────────────────────────────────
select tests.act_as_admin();
insert into public.staff_status (company_id, site_id, user_id, status, at)
select co, site, w3, 'break', now() - interval '2 hours' from ctx;
insert into public.return_confirmations (company_id, site_id, user_id, break_at, requested_at, mode, method)
select co, site, w3, now() - interval '2 hours', now() - interval '90 minutes', 'peer', 'scan' from ctx;
select app.field_sweep();
select is((select count(*)::int from public.notifications where user_id = (select w3 from ctx) and kind = 'break_over'), 0,
  'no overdue alert while the return waits for confirmation');
select tests.act_as(w3, co) from ctx;
select lives_ok($$ select public.return_cancel((select id from public.return_confirmations where user_id = (select w3 from ctx) and status = 'pending')) $$,
  'the worker can withdraw the request');
select tests.act_as_admin();
select app.field_sweep();
select is((select count(*)::int from public.notifications where user_id = (select w3 from ctx) and kind = 'break_over'), 1,
  'then the overdue alert comes');

-- ── إشعار الجوال ──────────────────────────────────────────────────────────────
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
select w2, 'https://push.example/return-' || w2, repeat('a', 87), repeat('b', 22) from ctx;
insert into public.notifications (company_id, user_id, site_id, kind, data)
select co, w2, site, 'return_confirm', '{"mode": "peer"}' from ctx;
select is((select url from public.push_outbox where user_id = (select w2 from ctx) and kind = 'return_confirm' order by id desc limit 1),
  '/m/shift', 'a colleague''s confirm request opens my shift');

select * from finish();
rollback;
