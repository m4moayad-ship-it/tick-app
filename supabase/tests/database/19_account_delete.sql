-- حذف الحساب: إخفاء الهوية بدل حذف السجلات، إغلاق الدخول، وحماية آخر مالك.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('مالك', '+966500000191') as owner_u,
       tests.create_user('عامل يغادر', '+966500000192') as w1
from tests.create_company('شركة الخصوصية') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
insert into public.attendance (company_id, site_id, user_id, check_in_lat, check_in_lng, check_in_distance_m, check_out_at)
select co, site, w1, 21.4, 39.85, 0, now() from ctx;

select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.account_delete('yes') $$, '23514', 'reason_required', 'deletion needs the explicit confirmation word');
select lives_ok($$ select public.account_delete('delete') $$, 'a worker deletes their account');

select tests.act_as_admin();
select is((select full_name ->> 'ar' from public.profiles where id = (select w1 from ctx)), 'مستخدم محذوف', 'the name is replaced');
select is((select phone from public.profiles where id = (select w1 from ctx)), null, 'the phone number is removed');
select is((select count(*)::int from public.memberships where user_id = (select w1 from ctx) and active), 0, 'every membership is closed');
select ok((select banned_until > now() and email like 'deleted-%@invalid.tick' from auth.users where id = (select w1 from ctx)),
  'sign-in is blocked and the email is gone');
select is((select count(*)::int from public.attendance where user_id = (select w1 from ctx)), 1,
  'the company keeps its attendance record, now anonymous');
select ok(exists (select 1 from public.audit_log where action = 'account_deleted' and actor_id = (select w1 from ctx)),
  'the deletion is in the audit log');

select tests.act_as(owner_u, co) from ctx;
select throws_ok($$ select public.account_delete('delete') $$, '23514', 'last_owner', 'the only owner cannot leave the company without an owner');

select * from finish();
rollback;
