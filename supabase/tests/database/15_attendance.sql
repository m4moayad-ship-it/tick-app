-- الحضور: السياج بـ PostGIS والحدود المضلعة، الموقع المؤقت، الدقة، العلامات، السيلفي، التأخير والخروج المبكر،
-- المراجعة، طلبات التصحيح، الغياب، العرض اليومي، وإيقاف الوحدة.
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('مالك', '+966500000151') as owner_u,
       tests.create_user('مشرف', '+966500000152') as super_u,
       tests.create_user('عامل 1', '+966500000153') as w1,
       tests.create_user('عامل 2', '+966500000154') as w2,
       tests.create_user('عامل 3', '+966500000155') as w3
from tests.create_company('شركة الحضور') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(super_u, co, site, 'supervisor') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(w2, co, site, 'worker') from ctx;
select tests.add_member(w3, co, site, 'worker') from ctx;
update public.sites set lat = 21.4, lng = 39.85, radius_m = 150 where id = (select site from ctx);
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- ── السياج ─────────────────────────────────────────────────────────────────
select is(app.geofence_distance((select s from public.sites s where id = (select site from ctx)), 21.4005, 39.8502), 0, 'inside the circle is distance 0');
select ok(app.geofence_distance((select s from public.sites s where id = (select site from ctx)), 21.41, 39.85) between 950 and 1000,
  '1.1 km from the centre is about 960 m outside a 150 m circle');

select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.site_set_boundary((select site from ctx), '[{"lat":21.4,"lng":39.85},{"lat":21.402,"lng":39.85},{"lat":21.402,"lng":39.853}]') $$,
  '42501', null, 'a worker cannot change the site boundary');
select tests.act_as(owner_u, co) from ctx;
select throws_ok($$ select public.site_set_boundary((select site from ctx), '[{"lat":21.4,"lng":39.85},{"lat":21.401,"lng":39.85}]') $$,
  '23514', 'boundary_invalid', 'a boundary needs at least three corners');
-- مستطيل حول الموقع يمتد شرقاً ~600 م (أبعد من الدائرة)
select public.site_set_boundary((select site from ctx),
  '[{"lat":21.399,"lng":39.849},{"lat":21.401,"lng":39.849},{"lat":21.401,"lng":39.856},{"lat":21.399,"lng":39.856}]');
select is(jsonb_array_length(public.site_boundary_points((select site from ctx))), 4, 'the four corners are kept');
select is(app.geofence_distance((select s from public.sites s where id = (select site from ctx)), 21.4, 39.8555), 0,
  'with a boundary, a point 590 m east is inside');
select ok(app.geofence_distance((select s from public.sites s where id = (select site from ctx)), 21.4035, 39.85) > 150,
  'and a point north of the boundary is outside');
select ok((select abs(lng - 39.8525) < 0.0005 from public.sites where id = (select site from ctx)), 'the site centre follows the boundary');

-- ── الرفض: الدقة، الموقع المؤقت، السيلفي، الوحدة ──────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.attendance_check_in(21.4, 39.851, 150) $$, '23514', 'low_accuracy', 'weak accuracy (150 m) is refused');
select throws_ok($$ select public.attendance_check_in(21.4, 39.851, null) $$, '23514', 'low_accuracy', 'unknown accuracy is refused');
select tests.act_as_admin();
update public.sites set active_from = app.company_today((select co from ctx)) - 10, active_to = app.company_today((select co from ctx)) - 1
where id = (select site from ctx);
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.attendance_check_in(21.4, 39.851, 10) $$, '23514', 'site_inactive', 'a temporary site after its end date refuses check-in');
select tests.act_as_admin();
update public.sites set active_from = null, active_to = null where id = (select site from ctx);
update public.company_settings set attendance = '{"grace_minutes": 5, "max_accuracy_m": 100, "selfie": "required"}' where company_id = (select co from ctx);
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.attendance_check_in(21.4, 39.851, 10) $$, '23514', 'selfie_required', 'a required selfie must be attached');
select tests.act_as_admin();
update public.company_settings set attendance = '{"grace_minutes": 5, "max_accuracy_m": 100, "selfie": "optional"}', modules = modules || '{"attendance": false}'
where company_id = (select co from ctx);
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.attendance_check_in(21.4, 39.851, 10) $$, '23514', 'module_disabled', 'with attendance turned off, nobody checks in');
select tests.act_as_admin();
update public.company_settings set modules = modules || '{"attendance": true}' where company_id = (select co from ctx);

-- ── التأخير والخروج المبكر ───────────────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
insert into public.shifts (company_id, site_id, name, starts, ends)
select co, site, '{"ar": "مناوبة الاختبار"}', ((now() at time zone 'Asia/Riyadh') - interval '30 minutes')::time,
       ((now() at time zone 'Asia/Riyadh') + interval '7 hours 30 minutes')::time from ctx;
insert into ids select 'shift', id from public.shifts where company_id = (select co from ctx);
insert into public.shift_members (company_id, shift_id, user_id) select co, (select v from ids where k = 'shift'), u from ctx, unnest(array[w1, w2, w3]) u;

select tests.act_as(w1, co) from ctx;
select is((public.attendance_check_in(21.4, 39.851, 12, false, 5, (select co from ctx)::text || '/' || (select w1 from ctx)::text || '/selfie.jpg') ->> 'late_minutes')::int, 25,
  '30 minutes after the shift start with 5 minutes grace is 25 minutes late');
select is((select shift_id from public.attendance where user_id = (select w1 from ctx)), (select v from ids where k = 'shift'), 'the check-in is tied to the shift');
select is((select review || ':' || cardinality(flags) from public.attendance where user_id = (select w1 from ctx)), 'ok:0', 'a normal check-in needs no review');
select is((select selfie_path is not null from public.attendance where user_id = (select w1 from ctx)), true, 'the optional selfie is kept');
select is((public.attendance_check_out(21.4, 39.851) ->> 'early_minutes')::int, 450, 'leaving now is 7.5 hours (450 min) early');

-- ── العلامات والمراجعة ─────────────────────────────────────────────────────
select tests.act_as(w2, co) from ctx;
select is(public.attendance_check_in(21.4, 39.851, 1) -> 'flags', '["mock_location"]'::jsonb, 'a 1 m accuracy is flagged as a possible fake location');
select is((select review from public.attendance where user_id = (select w2 from ctx)), 'pending', 'and sent for review');
select ok(app.is_present((select w2 from ctx), (select site from ctx)), 'a pending check-in still counts as present');
select tests.act_as(super_u, co) from ctx;
select ok(exists (select 1 from public.notifications where kind = 'attendance_review'), 'the supervisor is asked to review it');
select throws_ok($$ select public.attendance_review((select id from public.attendance where user_id = (select w2 from ctx)), false) $$,
  '23514', 'reason_required', 'rejecting needs a reason');
select public.attendance_review((select id from public.attendance where user_id = (select w2 from ctx)), false, 'الموقع غير حقيقي');
select ok(not app.is_present((select w2 from ctx), (select site from ctx)), 'a rejected check-in no longer counts as present');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.attendance_review((select id from public.attendance where user_id = (select w2 from ctx)), true) $$,
  '42501', null, 'a worker cannot review attendance');

-- ── طلبات التصحيح ───────────────────────────────────────────────────────────
select tests.act_as(w3, co) from ctx;
select throws_ok($$ select public.attendance_request('missed_check_in', now() - interval '1 day', null, null, 'لا') $$, '23514', 'reason_required', 'a request needs a real reason');
insert into ids select 'req', public.attendance_request('missed_check_in', now() - interval '20 hours', now() - interval '12 hours', null, 'الجوال فصل شحن');
select is((select count(*)::int from public.attendance_requests), 1, 'the worker sees their request');
select tests.act_as(w1, co) from ctx;
select is((select count(*)::int from public.attendance_requests), 0, 'another worker does not');
select throws_ok($$ select public.attendance_decide((select v from ids where k = 'req'), true) $$, '42501', null, 'and cannot decide it');
select tests.act_as(super_u, co) from ctx;
select public.attendance_decide((select v from ids where k = 'req'), true, 'تم التحقق من المشرف');
select is((select source || ':' || review from public.attendance where user_id = (select w3 from ctx)), 'correction:approved', 'approval creates a corrected record');
select is((select status from public.attendance_requests where id = (select v from ids where k = 'req')), 'approved', 'and closes the request');
select tests.act_as(w3, co) from ctx;
select ok(exists (select 1 from public.notifications where kind = 'attendance_decided'), 'the worker is told the decision');

-- ── الغياب والعرض اليومي ─────────────────────────────────────────────────────
select tests.act_as_admin();
delete from public.attendance where user_id = (select w3 from ctx);
select ok(app.scan_absences() >= 1, 'the shift started 30 min ago and w3 has not checked in');
select app.scan_absences();
select is((select count(*)::int from public.notifications where kind = 'absent' and user_id = (select super_u from ctx)), 1, 'the supervisor is told once');

select tests.act_as(super_u, co) from ctx;
select is(jsonb_array_length(public.attendance_day((select site from ctx), app.company_today((select co from ctx))) -> 'people'), 3,
  'the daily view lists everyone on the shift');
select is((select (p -> 'records' -> 0 ->> 'late_minutes')::int from jsonb_array_elements(public.attendance_day((select site from ctx), app.company_today((select co from ctx))) -> 'people') p
           where p ->> 'user_id' = (select w1 from ctx)::text), 25, 'with each person''s lateness');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.attendance_day((select site from ctx), current_date) $$, '42501', null, 'a worker cannot open the daily view');

-- ── الوحدة موقوفة: كل أعضاء المناوبة متاحون للإسناد ─────────────────────────────
select tests.act_as_admin();
update public.company_settings set modules = modules || '{"attendance": false}' where company_id = (select co from ctx);
select ok(app.is_present((select w3 from ctx), (select site from ctx)), 'with attendance off, shift members count as present');

select * from finish();
rollback;
