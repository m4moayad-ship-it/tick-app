-- بداية نظيفة وحتمية لكل تشغيل e2e — على القاعدة المحلية فقط، من e2e/global-setup.ts.
-- يحذف حسابات الاختبار (@e2e.test) والشركات غير العرضية التي أنشأتها، ثم يعيد بناء شركات العرض.
-- شركة التجربة المحلية (…099) وشركات العرض نفسها تبقى. مشغّلات المستخدم (الإضافة فقط، التدقيق) موقوفة أثناء المسح فقط.
do $reset$
declare
  v_users uuid[] := array(select id from auth.users where email like '%@e2e.test');
  v_cos uuid[];
  v_all text[];
  v_scoped text[];
  v_left text[];
  t text;
  pass integer;
begin
  -- صفوف المنصة (بلا company_id) التي أنشأها مسؤول اختبار، أو بقيت بعد حذف منشئها: إعلانات ومكتبة القوالب وغيرها
  for t in
    select c.relname::text from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
    where ns.nspname = 'public' and c.relkind = 'r' and c.relname <> 'companies'
      and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'created_by' and not a.attisdropped)
      and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped)
  loop
    execute format(
      'delete from public.%I x where x.created_by = any ($1) or (x.created_by is not null and not exists (select 1 from auth.users u where u.id = x.created_by))',
      t) using v_users;
  end loop;

  if cardinality(v_users) = 0 then
    return;
  end if;
  v_cos := array(
    select c.id from public.companies c
    where not c.is_demo and c.id <> '11111111-0000-4000-8000-000000000099'
      and (c.created_by = any (v_users)
        or exists (select 1 from public.memberships m where m.company_id = c.id and m.user_id = any (v_users))));

  select array_agg(c.relname::text order by c.relname) into v_all
  from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
  where ns.nspname = 'public' and c.relkind = 'r';
  select array_agg(c.relname::text order by c.relname) into v_scoped
  from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
  where ns.nspname = 'public' and c.relkind = 'r'
    and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped);

  foreach t in array v_all loop
    execute format('alter table public.%I disable trigger user', t);
  end loop;

  -- بالترتيب الذي تسمح به المفاتيح: نعيد المحاولة حتى تفرغ كل الجداول
  delete from public.readiness_jobs j using public.tasks k where k.id = j.task_id and k.company_id = any (v_cos);
  v_left := v_scoped;
  for pass in 1..15 loop
    exit when cardinality(v_left) = 0;
    foreach t in array v_left loop
      begin
        execute format('delete from public.%I where company_id = any ($1)', t) using v_cos;
        v_left := array_remove(v_left, t);
      exception when foreign_key_violation then
        null;
      end;
    end loop;
  end loop;
  if cardinality(v_left) > 0 then
    raise exception 'e2e_reset_incomplete: %', v_left;
  end if;
  delete from public.companies where id = any (v_cos);

  -- مهام وجداول شركات العرض المسندة لحسابات الاختبار تعود بلا مسند؛ demo_reset يعيد بناءها بعدها
  update public.tasks set assignee_id = null where assignee_id = any (v_users);
  update public.schedules set assignee_id = null where assignee_id = any (v_users);
  delete from app.offline_ops where user_id = any (v_users);
  delete from auth.users where id = any (v_users);

  foreach t in array v_all loop
    execute format('alter table public.%I enable trigger user', t);
  end loop;
end;
$reset$;

select public.demo_reset(true);
