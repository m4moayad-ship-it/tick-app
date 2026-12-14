-- خطاف الجلسة: الشركة والدور في الرمز يأتيان من العضوية المختارة فقط.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

create temp table ctx as
select a.company_id as a_co, a.site_id as a_site, b.company_id as b_co, b.site_id as b_site,
       tests.create_user('متعدد الشركات', '+966500000031') as u,
       tests.create_user('بلا عضوية', '+966500000032') as lonely
from tests.create_company('أ') a, tests.create_company('ب') b;

create temp table m as
select tests.add_member(u, a_co, a_site, 'worker') as m_a, tests.add_member(u, b_co, b_site, 'supervisor') as m_b from ctx;

create function pg_temp.claims(p_user uuid) returns jsonb language sql as $$
  select public.custom_access_token_hook(jsonb_build_object('user_id', p_user, 'claims', jsonb_build_object('sub', p_user, 'role', 'authenticated'))) -> 'claims'
$$;

select is((pg_temp.claims((select u from ctx)) ->> 'company_id')::uuid, (select a_co from ctx),
  'without a preference, the oldest membership is active');
select is(pg_temp.claims((select u from ctx)) ->> 'app_role', 'worker', 'the role key is added to the token');

insert into public.user_preferences (user_id, active_membership_id) select u, m_b from ctx, m;
select is((pg_temp.claims((select u from ctx)) ->> 'company_id')::uuid, (select b_co from ctx),
  'switching the active membership switches the company in the token');

update public.memberships set active = false where id = (select m_b from m);
select is((pg_temp.claims((select u from ctx)) ->> 'company_id')::uuid, (select a_co from ctx),
  'a deactivated membership is never used, even if preferred');

select ok(not (pg_temp.claims((select lonely from ctx)) ? 'company_id'), 'a user without memberships gets no company claim');

select * from finish();
rollback;
