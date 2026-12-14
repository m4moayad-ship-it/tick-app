-- اختبار تزامن الحجز (ARCHITECTURE §5): مهمتان تحتاجان 6 كغ وفي المخزن 10، والفحص متوازٍ من اتصالين ← واحدة فقط جاهزة.
-- كلمة مرور قاعدة التطوير المحلية الافتراضية (نفسها في CI)، لا سر حقيقي.
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(4);

create function pg_temp.race_cleanup() returns void
language plpgsql
as $fn$
declare
  v_cos uuid[] := array(select id from public.companies where name ->> 'ar' = 'شركة سباق الحجز');
begin
  alter table public.stock_movements disable trigger stock_movements_no_update;
  alter table public.audit_log disable trigger audit_log_no_update;
  alter table public.task_events disable trigger task_events_no_update;
  perform set_config('app.allow_message_cleanup', 'on', true);
  alter table public.template_steps disable trigger template_steps_draft_only;
  alter table public.template_requirements disable trigger template_requirements_draft_only;
  delete from public.reservations where company_id = any (v_cos);
  delete from public.tasks where company_id = any (v_cos);
  delete from public.templates where company_id = any (v_cos);
  delete from public.stock_movements where company_id = any (v_cos);
  delete from public.batches where company_id = any (v_cos);
  delete from public.audit_log where company_id = any (v_cos);
  delete from public.companies where id = any (v_cos);
  alter table public.stock_movements enable trigger stock_movements_no_update;
  alter table public.audit_log enable trigger audit_log_no_update;
  alter table public.task_events enable trigger task_events_no_update;
  alter table public.template_steps enable trigger template_steps_draft_only;
  alter table public.template_requirements enable trigger template_requirements_draft_only;
  delete from auth.users where id in (select id from public.profiles where phone in ('+966500000121', '+966500000122'));
end;
$fn$;
select pg_temp.race_cleanup();

create temp table race as
select c.company_id as co, c.site_id as site,
       tests.create_user('مدير السباق', '+966500000121') as owner_u,
       tests.create_user('عامل السباق', '+966500000122') as worker_u
from tests.create_company('شركة سباق الحجز') c;
grant select on race to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from race;
select tests.add_member(worker_u, co, site, 'worker') from race;
alter table race add column claims text, add column conn text, add column item uuid, add column wh uuid, add column ta uuid, add column tb uuid;
update race set
  claims = json_build_object('sub', owner_u, 'role', 'authenticated', 'company_id', co)::text,
  conn = format('host=%s port=5432 dbname=postgres user=postgres password=postgres', host(inet_server_addr()));

select set_config('request.jwt.claims', (select claims from race), false);
set role authenticated;
insert into public.warehouses (company_id, site_id, name) select co, site, '{"ar": "مخزن"}' from race;
insert into public.items (company_id, name, unit_id) select co, '{"ar": "زيت"}', (select id from public.units u where u.company_id = race.co and u.code = 'l') from race;
reset role;
update race set wh = (select id from public.warehouses w where w.company_id = race.co), item = (select id from public.items i where i.company_id = race.co);
set role authenticated;
create temp table tpl as select public.tpl_create('{"ar": "قلي"}') as id;
grant select on tpl to authenticated;
insert into public.template_steps (company_id, version_id, position, title)
select co, (select id from public.template_versions where template_id = (select id from tpl)), 0, '{"ar": "اقلِ"}' from race;
insert into public.template_requirements (company_id, version_id, kind, item_id, qty_per_size, position)
select co, (select id from public.template_versions where template_id = (select id from tpl)), 'material', item, 6, 0 from race;
select public.tpl_publish((select id from public.template_versions where template_id = (select id from tpl)));
-- المهمتان تُنشآن والمخزن فارغ: كلتاهما متوقفة
reset role;
update race set
  ta = (select public.task_create((select id from tpl), site, now() + interval '1 hour', 1, worker_u)),
  tb = (select public.task_create((select id from tpl), site, now() + interval '2 hours', 1, worker_u));
-- الاستلام يضيف المهمتين للطابور؛ نفرّغه في نفس العملية لنختبر سباق الفحص المباشر
begin;
select set_config('request.jwt.claims', (select claims from race), true);
select public.inv_receive((select item from race), (select wh from race), 10);
delete from public.readiness_jobs where task_id in ((select ta from race), (select tb from race));
commit;
select set_config('request.jwt.claims', '', false);

select extensions.dblink_connect(c, (select conn from race)) from (values ('a'), ('b')) v(c);
select extensions.dblink_exec(c, 'begin') from (values ('a'), ('b')) v(c);
select extensions.dblink_exec(c, format('set local "request.jwt.claims" = %L', (select claims from race))) from (values ('a'), ('b')) v(c);
select extensions.dblink_exec(c, 'set local role authenticated') from (values ('a'), ('b')) v(c);

-- (أ) يفحص الأولى ويمسك أقفال الدفعات؛ (ب) يفحص الثانية فينتظر
select * from extensions.dblink('a', format('select public.task_check(%L)', (select ta from race))) as r(x text);
select extensions.dblink_send_query('b', format('select public.task_check(%L)', (select tb from race)));
select extensions.dblink_exec('a', 'commit');
select * from extensions.dblink_get_result('b') as r(x text);
select count(*) from extensions.dblink_get_result('b') as r(x text);
select extensions.dblink_exec('b', 'commit');
select extensions.dblink_disconnect(c) from (values ('a'), ('b')) v(c);

select is((select count(*)::int from public.tasks where id in ((select ta from race), (select tb from race)) and status = 'ready'), 1, 'exactly one of the two tasks is ready');
select is((select count(*)::int from public.tasks where id in ((select ta from race), (select tb from race)) and status = 'blocked'), 1, 'the other one is blocked');
select is((select sum(qty) from public.reservations where task_id in ((select ta from race), (select tb from race))), 6::numeric, 'only 6 kg is reserved in total, never 12');
select is((select qty from public.shortage_requests where task_id in ((select ta from race), (select tb from race)) and status = 'open'), 2::numeric, 'the blocked task asks the warehouse for the missing 2');

select * from finish();
select pg_temp.race_cleanup();
drop extension dblink;
