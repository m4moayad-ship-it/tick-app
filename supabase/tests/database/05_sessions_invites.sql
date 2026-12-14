-- الأجهزة والدعوات
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('المالك', '+966500000041') as owner_u,
       tests.create_user('الموظف', '+966500000042') as worker_u,
       tests.create_user('المنضم', '+966500000043') as newbie
from tests.create_company('شركة الدعوات') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(worker_u, co, site, 'worker') from ctx;

-- ── الأجهزة ───────────────────────────────────────────────────────────────────
select tests.act_as(worker_u, co) from ctx;
select isnt(public.record_sign_in('Pixel 7 · Chrome'), null, 'signing in registers the device');
select is((select count(*) from public.devices), 1::bigint, 'a user sees only their own devices');
select lives_ok($$ select public.revoke_device((select id from public.devices limit 1)) $$, 'a user can revoke their device');
select isnt((select revoked_at from public.devices limit 1), null, 'the device is marked revoked');

-- ── الدعوات ───────────────────────────────────────────────────────────────────
select throws_ok(
  format($$ select public.invite_create_personal(%L, (select id from public.roles where key = 'worker' and company_id = %L), 'x@test.tick') $$,
         (select site from ctx), (select co from ctx)),
  '42501', null, 'a worker cannot create invites'
);

select tests.act_as(owner_u, co) from ctx;
create temp table tok as
select public.invite_create_personal(site, (select id from public.roles where key = 'worker' and company_id = co),
                                     (select newbie from ctx) || '@test.tick') as t from ctx;
grant select on tok to authenticated;

select tests.act_as(newbie, null) from ctx;
select is((public.join_with_code((select t from tok)) ->> 'status'), 'joined', 'a valid personal invite creates a membership');
select is((public.join_with_code((select t from tok)) ->> 'error'), 'expired', 'an invite cannot be used twice');

select * from finish();
rollback;
