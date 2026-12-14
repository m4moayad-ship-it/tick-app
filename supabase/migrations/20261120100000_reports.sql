-- المؤشرات اللحظية والتقارير (من السجل الفعلي لا من أرقام مولّدة).
-- كل دالة تقرير: لصاحب reports.view في شركته، بفترة (حتى سنة) وموقع اختياري، وبتوقيت الشركة.
-- البدء "في الوقت" = خلال 5 دقائق من الموعد (مرآة packages/domain/src/reports.ts).

-- ── سبب التوقف يُحفظ مع الحدث (المتطلبات الناقصة لحظة التوقف) ──────────────────────
create function app.task_event_block_reasons() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  if new.kind = 'transition' and new.to_status = 'blocked' and not coalesce(new.data ? 'missing', false) then
    new.data := coalesce(new.data, '{}') || jsonb_build_object('missing', coalesce(
      (select jsonb_agg(distinct r.kind) from public.task_requirements r where r.task_id = new.task_id and r.state = 'missing'), '[]'));
  end if;
  return new;
end;
$fn$;
create trigger task_events_block_reasons before insert on public.task_events
for each row execute function app.task_event_block_reasons();

-- ── أدوات مشتركة ───────────────────────────────────────────────────────────────
create function app.company_tz(p_company uuid) returns text
language sql stable security definer set search_path = ''
as $fn$
  select coalesce((select timezone from public.companies where id = p_company), 'Asia/Riyadh')
$fn$;

-- صاحب التقرير: الشركة النشطة وصلاحية التقارير، والموقع (إن حُدد) من شركته
create function app.report_company(p_site uuid, p_from date, p_to date) returns uuid
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.current_company_id();
begin
  if v_co is null or not app.has_permission('reports.view') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_site is not null and not exists (select 1 from public.sites where id = p_site and company_id = v_co) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'invalid_time' using errcode = 'check_violation';
  end if;
  return v_co;
end;
$fn$;

create function app.on_time(p_started timestamptz, p_due timestamptz) returns boolean
language sql immutable as $fn$ select p_started is not null and p_started <= p_due + interval '5 minutes' $fn$;

-- ── اللحظي: لوحة اليوم ووضع غرفة العمليات ──────────────────────────────────────────
create function public.ops_snapshot(p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.current_company_id();
  v_tz text;
  v_from timestamptz;
  v_to timestamptz;
  v jsonb;
begin
  if v_co is null or not app.has_permission('task.view') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_site is not null and not exists (select 1 from public.sites where id = p_site and company_id = v_co) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  v_tz := app.company_tz(v_co);
  v_from := app.company_today(v_co)::timestamp at time zone v_tz;
  v_to := v_from + interval '1 day';

  select jsonb_build_object(
    'total', count(*),
    'completed', count(*) filter (where t.status = 'completed'),
    'pending_approval', count(*) filter (where t.status = 'pending_approval'),
    'in_progress', count(*) filter (where t.status = 'in_progress'),
    'blocked', count(*) filter (where t.status = 'blocked'),
    'ready', count(*) filter (where t.status = 'ready'),
    'waiting', count(*) filter (where t.status in ('new', 'checking')),
    'late', count(*) filter (where t.status in ('new', 'checking', 'blocked', 'ready') and t.due_at < now()),
    'at_risk', count(*) filter (where t.status in ('new', 'checking', 'blocked') and t.due_at >= now() and t.due_at < now() + interval '2 hours'),
    'started', count(*) filter (where t.started_at is not null),
    'on_time', count(*) filter (where app.on_time(t.started_at, t.due_at)),
    'flagged', count(*) filter (where t.flagged),
    'overrides', count(*) filter (where t.override_at >= v_from))
  into v
  from public.tasks t
  where t.company_id = v_co and (p_site is null or t.site_id = p_site)
    and t.status <> 'cancelled' and t.due_at >= v_from and t.due_at < v_to;

  return v || jsonb_build_object(
    'day', app.company_today(v_co),
    'shortages', (select count(*) from public.shortage_requests s
                  where s.company_id = v_co and s.status <> 'resolved' and (p_site is null or s.site_id = p_site)),
    'shortage_list', coalesce((
      select jsonb_agg(x order by x.created_at) from (
        select s.id, s.qty, s.status, s.created_at, i.name as item, i.unit_id, t.code as task_code, t.id as task_id
        from public.shortage_requests s
        join public.items i on i.id = s.item_id
        join public.tasks t on t.id = s.task_id
        where s.company_id = v_co and s.status <> 'resolved' and (p_site is null or s.site_id = p_site)
        order by s.created_at limit 6) x), '[]'),
    'low_stock', (select count(*) from public.items i
                  where i.company_id = v_co and i.min_qty > 0
                    and coalesce((select sum(b.qty_on_hand) from public.batches b join public.warehouses w on w.id = b.warehouse_id
                                  where b.item_id = i.id and (p_site is null or w.site_id = p_site)), 0) < i.min_qty),
    'present', (select count(distinct a.user_id) from public.attendance a
                where a.company_id = v_co and a.check_out_at is null and a.review <> 'rejected'
                  and a.check_in_at > now() - interval '16 hours' and (p_site is null or a.site_id = p_site)),
    'expected', (select count(distinct sm.user_id) from public.shifts sh join public.shift_members sm on sm.shift_id = sh.id
                 where sh.company_id = v_co and sh.active and (p_site is null or sh.site_id = p_site)
                   and extract(dow from now() at time zone v_tz)::smallint = any (sh.days)),
    'escalations', (select count(*) from public.task_events e join public.tasks t on t.id = e.task_id
                    where e.company_id = v_co and e.kind = 'escalated' and e.at >= v_from
                      and (p_site is null or t.site_id = p_site)));
end;
$fn$;

-- ── 1. الالتزام: لكل يوم، المستحق والمنجز والمبدوء في الوقت ─────────────────────────────
create function public.report_compliance(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(p_site, p_from, p_to);
  v_tz text := app.company_tz(v_co);
begin
  return (
    with t as (
      select (t.due_at at time zone v_tz)::date as d, t.status, t.started_at, t.due_at
      from public.tasks t
      where t.company_id = v_co and (p_site is null or t.site_id = p_site) and t.status <> 'cancelled'
        and t.due_at >= p_from::timestamp at time zone v_tz and t.due_at < (p_to + 1)::timestamp at time zone v_tz
    ), days as (
      select g::date as d from generate_series(p_from, p_to, interval '1 day') g
    )
    select jsonb_build_object(
      'days', coalesce((select jsonb_agg(jsonb_build_object(
          'day', days.d,
          'due', (select count(*) from t where t.d = days.d),
          'completed', (select count(*) from t where t.d = days.d and t.status = 'completed'),
          'started', (select count(*) from t where t.d = days.d and t.started_at is not null),
          'on_time', (select count(*) from t where t.d = days.d and app.on_time(t.started_at, t.due_at))) order by days.d) from days), '[]'),
      'due', (select count(*) from t),
      'completed', (select count(*) from t where status = 'completed'),
      'started', (select count(*) from t where started_at is not null),
      'on_time', (select count(*) from t where app.on_time(started_at, due_at)))
  );
end;
$fn$;

-- ── 2. التأخير: توزيع دقائق تأخر البدء، والقوالب الأكثر تأخراً ───────────────────────────
create function public.report_delays(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(p_site, p_from, p_to);
  v_tz text := app.company_tz(v_co);
begin
  return (
    with t as (
      select t.id, t.status, t.due_at, t.started_at, tv.template_id,
             greatest(0, extract(epoch from (t.started_at - t.due_at)) / 60)::numeric as late_min
      from public.tasks t join public.template_versions tv on tv.id = t.template_version_id
      where t.company_id = v_co and (p_site is null or t.site_id = p_site) and t.status <> 'cancelled'
        and t.due_at >= p_from::timestamp at time zone v_tz and t.due_at < (p_to + 1)::timestamp at time zone v_tz
    )
    select jsonb_build_object(
      'started', (select count(*) from t where started_at is not null),
      'late', (select count(*) from t where started_at is not null and not app.on_time(started_at, due_at)),
      'avg_late_min', (select round(avg(late_min)) from t where started_at is not null and not app.on_time(started_at, due_at)),
      'not_started_overdue', (select count(*) from t where started_at is null and status in ('new', 'checking', 'blocked', 'ready') and due_at < now()),
      'buckets', jsonb_build_object(
        'on_time', (select count(*) from t where app.on_time(started_at, due_at)),
        'm15', (select count(*) from t where started_at is not null and late_min > 5 and late_min <= 15),
        'm30', (select count(*) from t where started_at is not null and late_min > 15 and late_min <= 30),
        'm60', (select count(*) from t where started_at is not null and late_min > 30 and late_min <= 60),
        'over60', (select count(*) from t where started_at is not null and late_min > 60)),
      'templates', coalesce((select jsonb_agg(x order by x.avg_late_min desc) from (
          select tp.name, count(*) as tasks, round(avg(t.late_min)) as avg_late_min
          from t join public.templates tp on tp.id = t.template_id
          where t.started_at is not null
          group by tp.id, tp.name having avg(t.late_min) > 5
          order by avg(t.late_min) desc limit 6) x), '[]'))
  );
end;
$fn$;

-- ── 3. التوقف حسب السبب: فترات التوقف وساعاتها، بالمتطلبات الناقصة لحظة التوقف ──────────────
create function public.report_blockage(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(p_site, p_from, p_to);
  v_tz text := app.company_tz(v_co);
begin
  return (
    with b as (
      select e.task_id, e.at as began, e.data,
             coalesce((select min(e2.at) from public.task_events e2
                       where e2.task_id = e.task_id and e2.id > e.id and e2.kind = 'transition' and e2.from_status = 'blocked'), now()) as ended
      from public.task_events e join public.tasks t on t.id = e.task_id
      where e.company_id = v_co and e.kind = 'transition' and e.to_status = 'blocked'
        and (p_site is null or t.site_id = p_site)
        and e.at >= p_from::timestamp at time zone v_tz and e.at < (p_to + 1)::timestamp at time zone v_tz
    ), r as (
      select b.task_id, extract(epoch from (b.ended - b.began)) / 3600 as hours,
             coalesce(nullif(x.kind, ''), 'unknown') as reason
      from b left join lateral jsonb_array_elements_text(
        case when jsonb_array_length(coalesce(b.data -> 'missing', '[]')) = 0 then '[""]'::jsonb else b.data -> 'missing' end) as x(kind) on true
    )
    select jsonb_build_object(
      'episodes', (select count(*) from b),
      'tasks', (select count(distinct task_id) from b),
      'hours', (select round(coalesce(sum(extract(epoch from (ended - began)) / 3600), 0)::numeric, 1) from b),
      'reasons', coalesce((select jsonb_agg(x order by x.hours desc) from (
          select reason, count(distinct task_id) as tasks, round(sum(hours)::numeric, 1) as hours
          from r group by reason) x), '[]'))
  );
end;
$fn$;

-- ── 4. التجاوزات لكل مشرف وأسبابها ────────────────────────────────────────────────
create function public.report_overrides(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(p_site, p_from, p_to);
  v_tz text := app.company_tz(v_co);
begin
  return (
    with o as (
      select t.override_by, t.override_reason, t.status
      from public.tasks t
      where t.company_id = v_co and (p_site is null or t.site_id = p_site) and t.override_at is not null
        and t.override_at >= p_from::timestamp at time zone v_tz and t.override_at < (p_to + 1)::timestamp at time zone v_tz
    )
    select jsonb_build_object(
      'total', (select count(*) from o),
      'reasons', coalesce((select jsonb_object_agg(coalesce(override_reason, 'other'), n) from (
          select override_reason, count(*) as n from o group by override_reason) x), '{}'),
      'people', coalesce((select jsonb_agg(x order by x.total desc) from (
          select o.override_by as user_id, p.full_name as name, count(*) as total,
                 count(*) filter (where o.status = 'completed') as completed,
                 (select jsonb_object_agg(z.r, z.n) from (
                    select coalesce(o2.override_reason, 'other') as r, count(*) as n from o o2
                    where o2.override_by is not distinct from o.override_by group by 1) z) as reasons
          from o left join public.profiles p on p.id = o.override_by
          group by o.override_by, p.full_name) x), '[]'))
  );
end;
$fn$;

-- ── 5. الاستهلاك والتالف لكل صنف ───────────────────────────────────────────────
create function public.report_consumption(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(p_site, p_from, p_to);
  v_tz text := app.company_tz(v_co);
begin
  return (
    with m as (
      select sm.item_id, sm.kind, abs(sm.qty) as qty, sm.reason
      from public.stock_movements sm join public.warehouses w on w.id = sm.warehouse_id
      where sm.company_id = v_co and sm.kind in ('consume', 'issue', 'damaged') and (p_site is null or w.site_id = p_site)
        and sm.at >= p_from::timestamp at time zone v_tz and sm.at < (p_to + 1)::timestamp at time zone v_tz
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(x order by x.used + x.damaged desc) from (
          select i.id, i.name, i.unit_id,
                 coalesce(sum(m.qty) filter (where m.kind in ('consume', 'issue')), 0) as used,
                 coalesce(sum(m.qty) filter (where m.kind = 'damaged'), 0) as damaged
          from m join public.items i on i.id = m.item_id
          group by i.id, i.name, i.unit_id
          order by sum(m.qty) desc limit 20) x), '[]'),
      'damage_reasons', coalesce((select jsonb_object_agg(coalesce(reason, 'other'), n) from (
          select reason, count(*) as n from m where kind = 'damaged' group by reason) x), '{}'))
  );
end;
$fn$;

-- ── 6. الحضور لكل شخص: أيام، تأخير، خروج مبكر، علامات، غياب ───────────────────────────
create function public.report_attendance(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(p_site, p_from, p_to);
  v_tz text := app.company_tz(v_co);
begin
  return (
    with a as (
      select a.user_id, (a.check_in_at at time zone v_tz)::date as d, a.late_minutes, a.early_minutes, a.flags, a.review
      from public.attendance a
      where a.company_id = v_co and (p_site is null or a.site_id = p_site) and a.review <> 'rejected'
        and a.check_in_at >= p_from::timestamp at time zone v_tz and a.check_in_at < (p_to + 1)::timestamp at time zone v_tz
    ), ab as (
      select distinct n.data ->> 'user' as user_id, n.data ->> 'starts_at' as starts_at
      from public.notifications n
      where n.company_id = v_co and n.kind = 'absent' and (p_site is null or n.site_id = p_site)
        and n.created_at >= p_from::timestamp at time zone v_tz and n.created_at < (p_to + 1)::timestamp at time zone v_tz
    ), people as (
      select user_id from a union select user_id::uuid from ab
    )
    select jsonb_build_object(
      'people', coalesce((select jsonb_agg(x order by x.late_minutes desc, x.name ->> 'ar') from (
          select pe.user_id, pr.full_name as name,
                 (select count(distinct d) from a where a.user_id = pe.user_id) as days,
                 (select count(*) from a where a.user_id = pe.user_id and a.late_minutes > 0) as late_days,
                 (select coalesce(sum(late_minutes), 0) from a where a.user_id = pe.user_id) as late_minutes,
                 (select coalesce(sum(early_minutes), 0) from a where a.user_id = pe.user_id) as early_minutes,
                 (select count(*) from a where a.user_id = pe.user_id and cardinality(a.flags) > 0) as flagged,
                 (select count(*) from ab where ab.user_id = pe.user_id::text) as absences
          from people pe left join public.profiles pr on pr.id = pe.user_id) x), '[]'),
      'checkins', (select count(*) from a),
      'late', (select count(*) from a where late_minutes > 0),
      'absences', (select count(*) from ab))
  );
end;
$fn$;

-- ── 7. قراءات النماذج خارج النطاق ────────────────────────────────────────────────
create function public.report_out_of_range(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(p_site, p_from, p_to);
  v_tz text := app.company_tz(v_co);
begin
  return (
    with r as (
      select t.id as task_id, t.code, t.title as task_title, s.title as step_title, s.done_at, f.key as field,
             (select el -> 'label' from jsonb_array_elements(s.form) el where el ->> 'id' = f.key limit 1) as label,
             (select el ->> 'unit' from jsonb_array_elements(s.form) el where el ->> 'id' = f.key limit 1) as unit,
             (select el -> 'min' from jsonb_array_elements(s.form) el where el ->> 'id' = f.key limit 1) as min,
             (select el -> 'max' from jsonb_array_elements(s.form) el where el ->> 'id' = f.key limit 1) as max,
             s."values" -> f.key as value
      from public.task_steps s join public.tasks t on t.id = s.task_id
      cross join lateral unnest(s.out_of_range) as f(key)
      where t.company_id = v_co and (p_site is null or t.site_id = p_site) and cardinality(s.out_of_range) > 0
        and s.done_at >= p_from::timestamp at time zone v_tz and s.done_at < (p_to + 1)::timestamp at time zone v_tz
    )
    select jsonb_build_object(
      'total', (select count(*) from r),
      'fields', coalesce((select jsonb_agg(x order by x.n desc) from (
          select label, unit, count(*) as n from r group by label, unit) x), '[]'),
      'rows', coalesce((select jsonb_agg(x order by x.done_at desc) from (
          select * from r order by done_at desc limit 50) x), '[]'))
  );
end;
$fn$;

-- ── 8. العائد: ساعات توقف تم تجنبها، وقت حل النقص، البدء في الوقت قبل وبعد ──────────────
-- النقص الذي حُل قبل موعد المهمة كان سيُكتشف عند البدء لولا الفحص المسبق؛ مدة حله = توقف تم تجنبه.
create function public.report_roi(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(p_site, p_from, p_to);
  v_tz text := app.company_tz(v_co);
  v_start timestamptz;
begin
  -- "قبل": أول أسبوعين من استخدام الشركة
  select min(t.due_at) into v_start from public.tasks t
  where t.company_id = v_co and (p_site is null or t.site_id = p_site) and t.status <> 'cancelled';
  return (
    with s as (
      select s.created_at, s.resolved_at, t.due_at,
             extract(epoch from (s.resolved_at - s.created_at)) / 3600 as hours
      from public.shortage_requests s join public.tasks t on t.id = s.task_id
      where s.company_id = v_co and (p_site is null or s.site_id = p_site) and s.status = 'resolved'
        and s.resolved_at >= p_from::timestamp at time zone v_tz and s.resolved_at < (p_to + 1)::timestamp at time zone v_tz
    ), now_t as (
      -- "بعد": آخر أسبوعين من الفترة المختارة
      select t.started_at, t.due_at from public.tasks t
      where t.company_id = v_co and (p_site is null or t.site_id = p_site) and t.status <> 'cancelled' and t.started_at is not null
        and t.due_at >= greatest(p_from, p_to - 13)::timestamp at time zone v_tz and t.due_at < (p_to + 1)::timestamp at time zone v_tz
    ), before_t as (
      select t.started_at, t.due_at from public.tasks t
      where t.company_id = v_co and (p_site is null or t.site_id = p_site) and t.status <> 'cancelled' and t.started_at is not null
        and t.due_at >= v_start and t.due_at < v_start + interval '14 days'
    ), saved as (
      -- مهام توقفت ثم بدأت في الوقت: الجاهزية أنقذتها
      select count(distinct t.id) as n from public.tasks t
      where t.company_id = v_co and (p_site is null or t.site_id = p_site) and app.on_time(t.started_at, t.due_at)
        and t.due_at >= p_from::timestamp at time zone v_tz and t.due_at < (p_to + 1)::timestamp at time zone v_tz
        and exists (select 1 from public.task_events e where e.task_id = t.id and e.kind = 'transition' and e.to_status = 'blocked')
    )
    select jsonb_build_object(
      'shortages_resolved', (select count(*) from s),
      'avg_resolve_hours', (select round(avg(hours)::numeric, 1) from s),
      'avoided_hours', (select round(coalesce(sum(hours) filter (where resolved_at <= due_at), 0)::numeric, 1) from s),
      'protected_tasks', (select count(*) from s where resolved_at <= due_at),
      'saved_tasks', (select n from saved),
      'shortages_open', (select count(*) from public.shortage_requests x
                         where x.company_id = v_co and x.status <> 'resolved' and (p_site is null or x.site_id = p_site)),
      'before', jsonb_build_object('from', (v_start at time zone v_tz)::date,
                                   'started', (select count(*) from before_t),
                                   'on_time', (select count(*) from before_t where app.on_time(started_at, due_at))),
      'after', jsonb_build_object('from', greatest(p_from, p_to - 13), 'started', (select count(*) from now_t),
                                  'on_time', (select count(*) from now_t where app.on_time(started_at, due_at))))
  );
end;
$fn$;

-- ── 9. تقرير على حقل مخصص (المواقع، الأشخاص، الأصناف) ───────────────────────────────
create function public.report_custom(p_field uuid, p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(p_site, p_from, p_to);
  v_tz text := app.company_tz(v_co);
  v_def public.custom_field_defs;
  v_a timestamptz := p_from::timestamp at time zone v_tz;
  v_b timestamptz := (p_to + 1)::timestamp at time zone v_tz;
begin
  select * into v_def from public.custom_field_defs where id = p_field and company_id = v_co and reportable;
  if v_def.id is null or v_def.entity not in ('site', 'person', 'item') then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if v_def.entity = 'site' then
    return jsonb_build_object('entity', 'site', 'groups', coalesce((select jsonb_agg(x order by x.value) from (
      select coalesce(s.custom ->> v_def.key, '') as value, count(distinct s.id) as entities,
             count(t.id) as tasks, count(t.id) filter (where t.status = 'completed') as completed,
             count(t.id) filter (where app.on_time(t.started_at, t.due_at)) as on_time
      from public.sites s
      left join public.tasks t on t.site_id = s.id and t.status <> 'cancelled' and t.due_at >= v_a and t.due_at < v_b
      where s.company_id = v_co and (p_site is null or s.id = p_site)
      group by 1) x), '[]'));
  elsif v_def.entity = 'person' then
    return jsonb_build_object('entity', 'person', 'groups', coalesce((select jsonb_agg(x order by x.value) from (
      select coalesce(m.custom ->> v_def.key, '') as value, count(distinct m.user_id) as entities,
             (select count(*) from public.tasks t where t.assignee_id = any (array_agg(m.user_id)) and t.company_id = v_co
                and t.status = 'completed' and t.due_at >= v_a and t.due_at < v_b) as completed,
             (select coalesce(sum(a.late_minutes), 0) from public.attendance a where a.user_id = any (array_agg(m.user_id))
                and a.company_id = v_co and a.check_in_at >= v_a and a.check_in_at < v_b) as late_minutes
      from public.memberships m
      where m.company_id = v_co and m.active and (p_site is null or m.site_id = p_site)
      group by 1) x), '[]'));
  end if;
  return jsonb_build_object('entity', 'item', 'groups', coalesce((select jsonb_agg(x order by x.value) from (
    select coalesce(i.custom ->> v_def.key, '') as value, count(distinct i.id) as entities,
           count(sm.id) filter (where sm.kind in ('consume', 'issue')) as used_moves,
           count(sm.id) filter (where sm.kind = 'damaged') as damaged_moves
    from public.items i
    left join public.stock_movements sm on sm.item_id = i.id and sm.at >= v_a and sm.at < v_b
    where i.company_id = v_co
    group by 1) x), '[]'));
end;
$fn$;

grant execute on function public.ops_snapshot, public.report_compliance, public.report_delays, public.report_blockage,
  public.report_overrides, public.report_consumption, public.report_attendance, public.report_out_of_range,
  public.report_roi, public.report_custom to authenticated;
