-- شعارات الشركات في التخزين وفحص السلسلة من الواجهة: كل شركة في مجلدها، وبصلاحية فقط.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create temp table ctx as
select a.company_id as co_a, a.site_id as site_a, b.company_id as co_b, b.site_id as site_b,
       tests.create_user('مالك أ', '+966500000061') as owner_a,
       tests.create_user('موظف أ', '+966500000062') as worker_a
from tests.create_company('شركة الشعار أ') a, tests.create_company('شركة الشعار ب') b;
grant select on ctx to authenticated;
select tests.add_member(owner_a, co_a, site_a, 'owner') from ctx;
select tests.add_member(worker_a, co_a, site_a, 'worker') from ctx;
insert into storage.objects (bucket_id, name) select 'company-assets', co_b || '/existing.png' from ctx;

select tests.act_as(owner_a, co_a) from ctx;
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('company-assets', %L) $$, (select co_a from ctx) || '/logo.png'),
  'an owner can upload a logo into their company folder'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('company-assets', %L) $$, (select co_b from ctx) || '/logo.png'),
  '42501', null, 'nobody can upload into another company folder'
);
select is_empty(
  format($$ select 1 from storage.objects where bucket_id = 'company-assets' and name like %L $$, (select co_b from ctx) || '/%'),
  'a company cannot list another company''s files'
);
select is(public.audit_chain_break(), null, 'an owner can check that the audit chain is intact');

select tests.act_as(worker_a, co_a) from ctx;
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('company-assets', %L) $$, (select co_a from ctx) || '/x.png'),
  '42501', null, 'a worker cannot change the company logo'
);
select throws_ok('select public.audit_chain_break()', '42501', 'not allowed', 'a worker cannot run the audit chain check');

set local role anon;
select throws_ok('select public.audit_chain_break()', '42501', null, 'anonymous visitors cannot call the chain check');

select * from finish();
rollback;
