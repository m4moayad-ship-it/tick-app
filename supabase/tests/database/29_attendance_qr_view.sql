-- باركود الحضور يعمل والدوامات مطفأة، وسجله يظهر في العرض اليومي باسم من أكّده
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create temp table ctx as
select a.company_id as co, a.site_id as site,
       tests.create_user('مشرف', null) as sup,
       tests.create_user('موظف', null) as w1
from tests.create_company('شركة بلا دوامات') a;
grant select on ctx to authenticated, service_role;
select tests.add_member(sup, co, site, 'supervisor') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
create temp table toks (k text primary key, v text);
grant all on toks to authenticated, service_role;

select tests.act_as_admin();
update public.company_settings
set modules = modules || '{"shifts": false}',
    attendance = attendance || '{"methods": {"location": false, "qr": "only", "kiosk": false}}'
where company_id = (select co from ctx);

select tests.act_as(sup, co) from ctx;
select lives_ok($$ insert into toks select 'q', public.attendance_qr_issue((select site from ctx)) ->> 'token' $$,
  'the supervisor shows the QR with shifts off');
select is((public.attendance_qr_issue((select site from ctx)) ->> 'with_location')::boolean, false, 'QR only needs no location');

select tests.act_as(w1, co) from ctx;
select lives_ok($$ select public.attendance_check_in_qr((select v from toks where k = 'q')) $$, 'the worker checks in by scanning');

select tests.act_as(sup, co) from ctx;
create temp table rec as
select r from jsonb_array_elements(public.attendance_day((select site from ctx), (now() at time zone 'Asia/Riyadh')::date) -> 'people') p,
  jsonb_array_elements(p -> 'records') r;
grant select on rec to authenticated;
select is((select count(*)::int from rec), 1, 'the day view lists the QR check-in');
select is((select r ->> 'source' from rec), 'qr', 'marked as a QR check-in');
select is((select r -> 'verified_by' ->> 'ar' from rec), 'مشرف', 'with the name of who showed the QR');
select is((select r -> 'distance_m' from rec), 'null'::jsonb, 'and no distance');

select * from finish();
rollback;
