-- إعادة ضبط العرض (زر + كل ليلة). شركات العرض فقط (is_demo)، ولا تلمس أي شركة حقيقية.
-- تبقى: الشركة والمواقع والأقسام والأدوار والعضويات والإعدادات والوحدات والحقول المخصصة ومحادثات المواقع والأقسام.
-- يُمسح كل ما سواها لشركات العرض، ثم يعيد app.demo_reseed() (يولّده scripts/gen-demo-seed.mjs) بناء بيانات العرض بتواريخ اليوم.

create table app.demo_state (
  id boolean primary key default true check (id),
  last_reset_at timestamptz
);
insert into app.demo_state (id) values (true);

-- الجداول التي تبقى كما هي في شركات العرض
create function app.demo_keep_tables() returns text[]
language sql immutable as $fn$
  select array['company_settings', 'custom_field_defs', 'departments', 'memberships', 'role_permissions', 'roles', 'sites', 'units', 'conversations']
$fn$;

create function app.demo_wipe() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_demo uuid[] := array(select id from public.companies where is_demo);
  v_tables text[];
  v_left text[];
  t text;
  pass integer;
  n integer := 0;
  c integer;
begin
  if cardinality(v_demo) = 0 then
    return 0;
  end if;
  select array_agg(c.relname::text order by c.relname) into v_tables
  from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
  where ns.nspname = 'public' and c.relkind = 'r'
    and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped)
    and c.relname <> all (app.demo_keep_tables());

  -- مشغّلات المستخدم (الإضافة فقط، التدقيق، التنبيهات، المحادثات) موقوفة أثناء المسح فقط؛ قيود المفاتيح تبقى
  foreach t in array v_tables || array['conversations', 'readiness_jobs'] loop
    execute format('alter table public.%I disable trigger user', t);
  end loop;

  delete from public.readiness_jobs j using public.tasks k where k.id = j.task_id and k.company_id = any (v_demo);
  -- بالترتيب الذي تسمح به المفاتيح: نعيد المحاولة حتى تفرغ كل الجداول
  v_left := v_tables;
  for pass in 1..12 loop
    exit when cardinality(v_left) = 0;
    foreach t in array v_left loop
      begin
        execute format('delete from public.%I where company_id = any ($1)', t) using v_demo;
        get diagnostics c = row_count;
        n := n + c;
        v_left := array_remove(v_left, t);
      exception when foreign_key_violation then
        null;
      end;
    end loop;
  end loop;
  if cardinality(v_left) > 0 then
    raise exception 'demo_wipe_incomplete: %', v_left;
  end if;
  -- محادثات المهام والمباشرة تُحذف؛ محادثات المواقع والأقسام تبقى فارغة
  delete from public.conversations where company_id = any (v_demo) and kind not in ('site', 'department');
  update public.conversations set last_message_at = null where company_id = any (v_demo);
  -- الشخص بلا عمليات معلّقة قديمة في الخادم
  delete from app.offline_ops o using public.memberships m where m.user_id = o.user_id and m.company_id = any (v_demo);

  foreach t in array v_tables || array['conversations', 'readiness_jobs'] loop
    execute format('alter table public.%I enable trigger user', t);
  end loop;
  return n;
end;
$fn$;

-- إعادة الضبط: من الخادم فقط (زر العرض عبر إجراء خادم، والمؤقت الليلي). مرة كل 10 دقائق على الأكثر من الزر.
create function public.demo_reset(p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_last timestamptz;
  v_wiped integer;
begin
  select last_reset_at into v_last from app.demo_state for update;
  if not p_force and v_last is not null and v_last > now() - interval '10 minutes' then
    return jsonb_build_object('ok', false, 'reason', 'too_soon', 'next_at', v_last + interval '10 minutes');
  end if;
  if to_regprocedure('app.demo_reseed()') is null then
    raise exception 'demo_reseed_missing';
  end if;
  v_wiped := app.demo_wipe();
  execute 'select app.demo_reseed()';
  update app.demo_state set last_reset_at = now() where id;
  return jsonb_build_object('ok', true, 'wiped', v_wiped, 'at', now());
end;
$fn$;
revoke execute on function public.demo_reset from public, anon, authenticated;
grant execute on function public.demo_reset to service_role;

-- كل ليلة الساعة 3 فجراً بتوقيت الرياض (00:00 UTC)
select cron.schedule('demo-reset-nightly', '0 0 * * *', $$select public.demo_reset(true)$$);

revoke execute on function app.demo_wipe() from public, anon, authenticated;
revoke execute on function app.demo_keep_tables() from public, anon, authenticated;
