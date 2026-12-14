-- اختبار تزامن (ARCHITECTURE §5): عمليتا صرف متوازيتان على آخر كمية ← واحدة فقط تنجح، والرصيد لا ينزل تحت الصفر.
-- اتصالان حقيقيان عبر dblink، فالتجهيز يُثبَّت (commit) ثم يُنظَّف في النهاية.
-- كلمة مرور قاعدة التطوير المحلية الافتراضية (نفسها في CI)، لا سر حقيقي.
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(4);

-- التنظيف في دالة واحدة = عملية ذرية: لو فشل أي جزء تعود حماية الدفتر وسجل التدقيق كما كانت.
-- يُستدعى في البداية (لبقايا تشغيل فاشل) وفي النهاية.
create function pg_temp.race_cleanup() returns void
language plpgsql
as $fn$
declare
  v_cos uuid[] := array(select id from public.companies where name ->> 'ar' = 'شركة اختبار التزامن');
begin
  alter table public.stock_movements disable trigger stock_movements_no_update;
  alter table public.audit_log disable trigger audit_log_no_update;
  delete from public.stock_movements where company_id = any (v_cos);
  delete from public.batches where company_id = any (v_cos);
  delete from public.audit_log where company_id = any (v_cos);
  delete from public.companies where id = any (v_cos);
  alter table public.stock_movements enable trigger stock_movements_no_update;
  alter table public.audit_log enable trigger audit_log_no_update;
  delete from auth.users where id in (select id from public.profiles where phone = '+966500000091');
end;
$fn$;
select pg_temp.race_cleanup();

create temp table race as
select c.company_id as co, c.site_id as site, tests.create_user('سباق', '+966500000091') as keeper
from tests.create_company('شركة اختبار التزامن') c;
grant select on race to authenticated;
select tests.add_member(keeper, co, site, 'warehouse_keeper') from race;
insert into public.warehouses (company_id, site_id, name) select co, site, '{"ar": "مخزن"}' from race;
insert into public.items (company_id, name, unit_id)
select co, '{"ar": "زيت"}', (select id from public.units u where u.company_id = race.co and u.code = 'l') from race;
alter table race add column wh uuid, add column item uuid, add column claims text, add column conn text;
update race set
  wh = (select id from public.warehouses w where w.company_id = race.co),
  item = (select id from public.items i where i.company_id = race.co),
  claims = json_build_object('sub', keeper, 'role', 'authenticated', 'company_id', co)::text,
  -- عنوان الخادم الشبكي (لا 127.0.0.1): هناك تُطلب كلمة المرور فعلاً، وهذا شرط dblink
  conn = format('host=%s port=5432 dbname=postgres user=postgres password=postgres', host(inet_server_addr()));

-- رصيد 10 لترات، مثبّت لترى الاتصالات الأخرى
select set_config('request.jwt.claims', (select claims from race), false);
set role authenticated;
select public.inv_receive((select item from race), (select wh from race), 10);
reset role;
select set_config('request.jwt.claims', '', false);

select extensions.dblink_connect(c, (select conn from race)) from (values ('a'), ('b')) v(c);
select extensions.dblink_exec(c, 'begin') from (values ('a'), ('b')) v(c);
select extensions.dblink_exec(c, format('set local "request.jwt.claims" = %L', (select claims from race))) from (values ('a'), ('b')) v(c);
select extensions.dblink_exec(c, 'set local role authenticated') from (values ('a'), ('b')) v(c);

-- (أ) يصرف كل الكمية ويمسك القفل بدون إنهاء؛ (ب) يحاول نفس الشيء فينتظر القفل
select * from extensions.dblink('a', format('select public.inv_issue(%L, %L, 10)::text', (select item from race), (select wh from race))) as r(x text);
select extensions.dblink_send_query('b', format('select public.inv_issue(%L, %L, 10)::text', (select item from race), (select wh from race)));
select extensions.dblink_exec('a', 'commit');

-- (ب) يكمل بعد فك القفل ويجد الرصيد صفراً
select count(*) from extensions.dblink_get_result('b', false) as r(x text);
select ok(extensions.dblink_error_message('b') like '%insufficient_stock%', 'the second concurrent issue is refused');
select extensions.dblink_exec('b', 'rollback', false);
select extensions.dblink_disconnect(c) from (values ('a'), ('b')) v(c);

select is((select sum(qty_on_hand) from public.batches where item_id = (select item from race)), 0::numeric, 'stock ends at exactly zero');
select is((select count(*)::int from public.stock_movements where item_id = (select item from race) and kind = 'issue'), 1, 'only one issue is in the ledger');
select is(
  (select sum(qty) from public.stock_movements where item_id = (select item from race)),
  (select sum(qty_on_hand) from public.batches where item_id = (select item from race)),
  'the ledger matches the balance'
);

select * from finish();
select pg_temp.race_cleanup();
drop extension dblink;
