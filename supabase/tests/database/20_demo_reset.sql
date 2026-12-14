-- إعادة ضبط العرض: تمس شركات العرض فقط، تعيد البيانات كاملة، ومحدودة من الزر.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

-- شركة حقيقية ببيانات يجب ألا تُمس
create temp table ctx as
select c.company_id as co, c.site_id as site, tests.create_user('مالك حقيقي', '+966500000201') as owner_u
from tests.create_company('شركة حقيقية') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.act_as(owner_u, co) from ctx;
insert into public.items (company_id, name, unit_id) select co, '{"ar": "صنف حقيقي"}', (select id from public.units where company_id = co and code = 'kg') from ctx;
select public.chat_send((select id from public.conversations where kind = 'site' and site_id = (select site from ctx)), 'رسالة حقيقية');
select tests.act_as_admin();
create temp table before as
select (select count(*) from public.items where company_id = (select co from ctx)) items,
       (select count(*) from public.messages where company_id = (select co from ctx)) msgs,
       (select count(*) from public.audit_log where company_id = (select co from ctx)) audit;

-- عبث في العرض: مهمة إضافية واسم شركة مغيّر
update public.companies set name = '{"ar": "اسم عابث"}' where id = '11111111-0000-4000-8000-000000000001';
create temp table demo_before as
select count(*) as tasks from public.tasks where company_id in (select id from public.companies where is_demo);

select is((public.demo_reset(true) ->> 'ok')::boolean, true, 'the reset runs');
select is((select count(*) from public.items where company_id = (select co from ctx)), (select items from before), 'a real company keeps its items');
select is((select count(*) from public.messages where company_id = (select co from ctx)), (select msgs from before), 'and its messages');
select ok((select count(*) from public.audit_log where company_id = (select co from ctx)) >= (select audit from before), 'and its audit log');
select is((select name ->> 'ar' from public.companies where id = '11111111-0000-4000-8000-000000000001'), 'مطابخ الضيافة المركزية',
  'the demo company name is restored');
select is((select count(*) from public.tasks where company_id in (select id from public.companies where is_demo)), (select tasks from demo_before),
  'the demo is rebuilt with the same amount of work');
select is((public.demo_reset(false) ->> 'reason'), 'too_soon', 'the button cannot reset again within 10 minutes');

select * from finish();
rollback;
