-- ═══════════════════════════════════════════════════════════════════════════
-- الجدولة والأتمتة
-- الجداول المتكررة (RRULE)، التقويمات والاستثناءات، المناوبات والحضور، توليد المهام بلا تكرار،
-- الفحص التنبؤي لمهام الغد بلا حجز، الفحص المسبق الليلي، سلم التصعيد، والإشعارات داخل التطبيق.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── المناوبات ─────────────────────────────────────────────────────────────────
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  site_id uuid not null,
  name public.i18n_text not null,
  starts time not null,
  ends time not null,
  -- أيام الأسبوع: 0 = الأحد
  days smallint[] not null default '{0,1,2,3,4,5,6}' check (days <@ '{0,1,2,3,4,5,6}' and cardinality(days) > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (starts <> ends),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade
);

create table public.shift_members (
  company_id uuid not null,
  shift_id uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (shift_id, user_id),
  foreign key (company_id, shift_id) references public.shifts (company_id, id) on delete cascade
);
create index shift_members_user_idx on public.shift_members (user_id);

-- ── الحضور (الدخول داخل نطاق الموقع) ────────────────────────────────────────────
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  site_id uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  check_in_at timestamptz not null default now(),
  check_in_lat double precision not null,
  check_in_lng double precision not null,
  check_in_accuracy_m numeric,
  check_in_distance_m integer not null,
  check_out_at timestamptz,
  check_out_distance_m integer,
  simulated boolean not null default false,
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  check (check_out_at is null or check_out_at >= check_in_at)
);
create unique index attendance_open on public.attendance (user_id) where check_out_at is null;
create index attendance_site_idx on public.attendance (site_id, check_in_at desc);

-- ── التقويمات والاستثناءات (رمضان، الحج، الإجازات، نوافذ الصيانة) ──────────────────
create table public.calendars (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  name public.i18n_text not null,
  kind text not null default 'custom' check (kind in ('season', 'holiday', 'maintenance', 'custom')),
  created_at timestamptz not null default now(),
  unique (company_id, id)
);

create table public.calendar_exceptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  calendar_id uuid not null,
  name public.i18n_text not null,
  starts_on date not null,
  ends_on date not null,
  -- نافذة وقت داخل اليوم (نوافذ الصيانة)؛ بدونها = اليوم كله
  from_time time,
  to_time time,
  -- skip: لا تُولَّد · retime: أوقات بديلة · resize: الحجم × معامل
  action text not null check (action in ('skip', 'retime', 'resize')),
  times time[],
  size_factor numeric check (size_factor is null or size_factor > 0),
  -- المصدر الهجري للعرض (السنة والشهر والأيام بتقويم أم القرى)
  hijri jsonb,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366),
  check ((from_time is null) = (to_time is null)),
  check (action <> 'retime' or cardinality(times) > 0),
  check (action <> 'resize' or size_factor is not null),
  unique (company_id, id),
  foreign key (company_id, calendar_id) references public.calendars (company_id, id) on delete cascade
);
create index calendar_exceptions_range_idx on public.calendar_exceptions (calendar_id, starts_on, ends_on);

-- ── الجداول ───────────────────────────────────────────────────────────────────
create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  site_id uuid not null,
  template_id uuid not null,
  title public.i18n_text,
  -- مجموعة فرعية من RFC 5545: FREQ (DAILY|WEEKLY|MONTHLY)، INTERVAL، BYDAY، BYMONTHDAY، UNTIL؛ الأسبوع يبدأ الأحد
  rrule text not null,
  starts_on date not null,
  times time[] not null check (cardinality(times) between 1 and 24),
  size numeric check (size is null or size > 0),
  priority text not null default 'normal' check (priority in ('normal', 'high', 'urgent')),
  assignment text not null check (assignment in ('person', 'group', 'shift', 'rotation')),
  assignee_id uuid references public.profiles,
  assignee_role_id uuid,
  shift_id uuid,
  calendar_ids uuid[] not null default '{}',
  paused boolean not null default false,
  paused_until date,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, id),
  check ((assignment = 'person') = (assignee_id is not null)),
  check ((assignment = 'group') = (assignee_role_id is not null)),
  check ((assignment in ('shift', 'rotation')) = (shift_id is not null)),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  foreign key (company_id, template_id) references public.templates (company_id, id),
  foreign key (company_id, assignee_role_id) references public.roles (company_id, id),
  foreign key (company_id, shift_id) references public.shifts (company_id, id)
);
create index schedules_company_idx on public.schedules (company_id, site_id) where active;

-- كل موعد يُولَّد مرة واحدة (المفتاح يمنع التكرار حتى لو اشتغل المولّد مرتين معاً)
create table public.schedule_runs (
  company_id uuid not null,
  schedule_id uuid not null,
  occurrence_at timestamptz not null,
  outcome text not null check (outcome in ('pending', 'created', 'skipped', 'failed')),
  reason text check (reason is null or length(reason) <= 200),
  task_id uuid,
  created_at timestamptz not null default now(),
  primary key (schedule_id, occurrence_at),
  foreign key (company_id, schedule_id) references public.schedules (company_id, id) on delete cascade
);

-- ── المهام: الربط بالجدول والمناوبة، ووقت آخر تغيير حالة، والتنبؤ لمهام الغد ──────────
alter table public.tasks
  add column schedule_id uuid,
  add column occurrence_at timestamptz,
  add column assignee_shift_id uuid,
  add column status_since timestamptz not null default now(),
  -- مهمة يومها لم يأتِ: تُقيَّم بلا حجز وتبقى "جديدة"، وهذه نتيجة التقييم
  add column forecast text check (forecast is null or forecast in ('ready', 'blocked', 'checking'));
update public.tasks set status_since = coalesce(started_at, created_at);
alter table public.tasks drop constraint tasks_check;
alter table public.tasks add constraint tasks_assignee_check
  check (assignee_id is not null or assignee_role_id is not null or assignee_shift_id is not null);
alter table public.tasks
  add constraint tasks_schedule_fk foreign key (company_id, schedule_id) references public.schedules (company_id, id) on delete set null (schedule_id),
  add constraint tasks_shift_fk foreign key (company_id, assignee_shift_id) references public.shifts (company_id, id);
create index tasks_schedule_idx on public.tasks (schedule_id, occurrence_at);
create index tasks_due_idx on public.tasks (company_id, due_at) where status in ('new', 'checking', 'blocked', 'ready');

alter table public.task_events drop constraint task_events_kind_check;
alter table public.task_events add constraint task_events_kind_check check (kind in (
  'created', 'transition', 'checked', 'confirmed', 'step', 'photo', 'flag', 'flag_cleared',
  'approved', 'rejected', 'assigned', 'escalated'));

create function app.tasks_status_since() returns trigger
language plpgsql set search_path = ''
as $fn$
begin
  if new.status is distinct from old.status then
    new.status_since := now();
  end if;
  return new;
end;
$fn$;
create trigger tasks_status_since before update of status on public.tasks
for each row execute function app.tasks_status_since();

-- يوم المهمة بتوقيت الشركة
create function app.task_day(p_company uuid, p_due timestamptz) returns date
language sql stable security definer set search_path = ''
as $fn$
  select (p_due at time zone coalesce((select c.timezone from public.companies c where c.id = p_company), 'Asia/Riyadh'))::date
$fn$;

-- مهمة مستقبلية تُقيَّم تنبؤياً بلا حجز: يومها لم يأتِ وموعدها بعد أكثر من 6 ساعات
-- (مهمة الفجر التي تُنشأ ليلاً تحجز فوراً)
create function app.task_is_future(p_company uuid, p_due timestamptz) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select app.task_day(p_company, p_due) > app.company_today(p_company) and p_due > now() + interval '6 hours'
$fn$;

-- ── التصعيد والإشعارات والفحص المسبق ───────────────────────────────────────────
create table public.escalations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  task_id uuid not null,
  level smallint not null check (level between 1 and 10),
  notify_role text not null,
  reason text not null check (reason in ('blocked', 'overdue')),
  after_minutes integer not null,
  created_at timestamptz not null default now(),
  unique (task_id, level),
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade
);

-- إشعار داخل التطبيق لكل مستخدم؛ النص يُبنى في الواجهة من النوع والبيانات (لا نصوص في القاعدة)
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  site_id uuid,
  kind text not null check (kind in ('escalation', 'precheck', 'schedule_failed', 'nobody_on_shift')),
  task_id uuid,
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.precheck_runs (
  company_id uuid not null,
  site_id uuid not null,
  day date not null,
  ran_at timestamptz not null default now(),
  summary jsonb not null,
  primary key (site_id, day),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade
);

-- ═══════════════════════════════════════════════════════════════════════════
-- التكرار (RRULE)
-- ═══════════════════════════════════════════════════════════════════════════

create function app.rrule_get(p_rrule text, p_key text) returns text
language sql immutable set search_path = ''
as $fn$
  select nullif(split_part(part, '=', 2), '')
  from unnest(string_to_array(upper(replace(p_rrule, ' ', '')), ';')) part
  where split_part(part, '=', 1) = p_key
  limit 1
$fn$;

-- هل يقع الموعد في هذا اليوم؟ (مرآة packages/domain/src/rrule.ts)
create function app.rrule_matches(p_rrule text, p_start date, p_day date) returns boolean
language plpgsql immutable set search_path = ''
as $fn$
declare
  v_freq text := app.rrule_get(p_rrule, 'FREQ');
  v_interval integer := coalesce(app.rrule_get(p_rrule, 'INTERVAL')::integer, 1);
  v_until text := app.rrule_get(p_rrule, 'UNTIL');
  v_byday text[] := string_to_array(app.rrule_get(p_rrule, 'BYDAY'), ',');
  v_bymd text[] := string_to_array(app.rrule_get(p_rrule, 'BYMONTHDAY'), ',');
  v_codes text[] := array['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  v_code text := v_codes[extract(dow from p_day)::integer + 1];
  v_months integer;
  v_last date;
  v_ord integer;
  d text;
begin
  if p_day < p_start or v_interval < 1 then
    return false;
  end if;
  if v_until is not null and p_day > to_date(left(v_until, 8), 'YYYYMMDD') then
    return false;
  end if;
  if v_freq = 'DAILY' then
    return (p_day - p_start) % v_interval = 0 and (v_byday is null or v_code = any (v_byday));
  elsif v_freq = 'WEEKLY' then
    -- رقم الأسبوع من أسبوع البداية (الأسبوع يبدأ الأحد)
    if (((p_day - extract(dow from p_day)::integer) - (p_start - extract(dow from p_start)::integer)) / 7) % v_interval <> 0 then
      return false;
    end if;
    return v_code = any (coalesce(v_byday, array[v_codes[extract(dow from p_start)::integer + 1]]));
  elsif v_freq = 'MONTHLY' then
    v_months := (extract(year from p_day)::integer * 12 + extract(month from p_day)::integer)
              - (extract(year from p_start)::integer * 12 + extract(month from p_start)::integer);
    if v_months % v_interval <> 0 then
      return false;
    end if;
    v_last := (date_trunc('month', p_day) + interval '1 month - 1 day')::date;
    if v_byday is not null then
      foreach d in array v_byday loop
        if right(d, 2) = v_code then
          if length(d) = 2 then
            return true;
          end if;
          v_ord := left(d, length(d) - 2)::integer;
          if v_ord = (extract(day from p_day)::integer - 1) / 7 + 1 or v_ord = -((v_last - p_day) / 7 + 1) then
            return true;
          end if;
        end if;
      end loop;
      return false;
    end if;
    if v_bymd is not null then
      foreach d in array v_bymd loop
        if d::integer = extract(day from p_day)::integer or (d::integer < 0 and p_day = v_last + d::integer + 1) then
          return true;
        end if;
      end loop;
      return false;
    end if;
    return extract(day from p_day) = extract(day from p_start);
  end if;
  return false;
end;
$fn$;

create function app.rrule_valid(p_rrule text) returns boolean
language plpgsql immutable set search_path = ''
as $fn$
declare
  part text;
  k text;
  v text;
  d text;
begin
  if p_rrule is null or length(p_rrule) > 300 or app.rrule_get(p_rrule, 'FREQ') is null then
    return false;
  end if;
  foreach part in array string_to_array(upper(replace(p_rrule, ' ', '')), ';') loop
    k := split_part(part, '=', 1);
    v := split_part(part, '=', 2);
    if v = '' then
      return false;
    end if;
    if k = 'FREQ' then
      if v not in ('DAILY', 'WEEKLY', 'MONTHLY') then return false; end if;
    elsif k = 'INTERVAL' then
      if v::integer not between 1 and 366 then return false; end if;
    elsif k = 'UNTIL' then
      perform to_date(left(v, 8), 'YYYYMMDD');
      if length(v) < 8 then return false; end if;
    elsif k = 'BYDAY' then
      foreach d in array string_to_array(v, ',') loop
        if right(d, 2) not in ('SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA') then return false; end if;
        if length(d) > 2 and (left(d, length(d) - 2)::integer not between -5 and 5 or left(d, length(d) - 2)::integer = 0
                              or app.rrule_get(p_rrule, 'FREQ') <> 'MONTHLY') then
          return false;
        end if;
      end loop;
    elsif k = 'BYMONTHDAY' then
      foreach d in array string_to_array(v, ',') loop
        if d::integer not between -31 and 31 or d::integer = 0 then return false; end if;
      end loop;
    else
      return false;
    end if;
  end loop;
  return true;
exception when others then
  return false;
end;
$fn$;

-- مواعيد الجدول في يوم بعد تطبيق استثناءات تقاويمه: الوقت، والحجم، وسبب التخطي إن وُجد
create function app.schedule_slots(p_schedule uuid, p_day date)
returns table (at time, size numeric, skipped_by uuid)
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  s public.schedules;
  v_times time[];
  v_factor numeric := 1;
  v_size numeric;
  x record;
  t time;
begin
  select * into s from public.schedules where id = p_schedule;
  v_times := s.times;
  select coalesce(s.size, tv.default_size) into v_size
  from public.template_versions tv where tv.template_id = s.template_id and tv.status = 'published';
  for x in
    select e.* from public.calendar_exceptions e
    where e.calendar_id = any (s.calendar_ids) and p_day between e.starts_on and e.ends_on
    order by e.created_at
  loop
    if x.action = 'retime' then
      v_times := x.times;
    elsif x.action = 'resize' then
      v_factor := v_factor * x.size_factor;
    end if;
  end loop;
  foreach t in array (select array_agg(distinct u order by u) from unnest(v_times) u) loop
    at := t;
    size := round(v_size * v_factor, 2);
    select e.id into skipped_by from public.calendar_exceptions e
    where e.calendar_id = any (s.calendar_ids) and p_day between e.starts_on and e.ends_on and e.action = 'skip'
      and (e.from_time is null or t between e.from_time and e.to_time)
    order by e.created_at limit 1;
    return next;
  end loop;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- إنشاء المهمة: دالة داخلية واحدة للمسار اليدوي والمولّد
-- ═══════════════════════════════════════════════════════════════════════════

create function app.create_task(
  p_company uuid, p_template uuid, p_site uuid, p_due_at timestamptz, p_size numeric,
  p_assignee uuid, p_assignee_role uuid, p_priority text, p_title jsonb,
  p_shift uuid default null, p_schedule uuid default null, p_occurrence timestamptz default null
) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_tpl public.templates;
  v_ver public.template_versions;
  v_size numeric;
  v_code integer;
  v_task uuid;
  v_row public.tasks;
begin
  select * into v_tpl from public.templates where id = p_template and company_id = p_company and active;
  select * into v_ver from public.template_versions where template_id = p_template and status = 'published';
  if v_tpl.id is null or v_ver.id is null then
    raise exception 'template_not_found' using errcode = 'no_data_found';
  end if;
  perform 1 from public.sites where id = p_site and company_id = p_company;
  if not found then
    raise exception 'site_not_found' using errcode = 'no_data_found';
  end if;
  if p_assignee is null and p_assignee_role is null and p_shift is null then
    raise exception 'assignee_required' using errcode = 'check_violation';
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.memberships m where m.user_id = p_assignee and m.company_id = p_company and m.site_id = p_site and m.active) then
    raise exception 'assignee_not_member' using errcode = 'check_violation';
  end if;
  if p_shift is not null and not exists (
    select 1 from public.shifts sh where sh.id = p_shift and sh.company_id = p_company and sh.site_id = p_site) then
    raise exception 'shift_not_found' using errcode = 'no_data_found';
  end if;
  v_size := coalesce(p_size, v_ver.default_size);
  if v_size <= 0 then
    raise exception 'invalid_quantity' using errcode = 'check_violation';
  end if;

  insert into public.task_counters (company_id, last) values (p_company, 1)
  on conflict (company_id) do update set last = public.task_counters.last + 1
  returning last into v_code;

  insert into public.tasks (company_id, site_id, code, template_version_id, title, size, priority, due_at,
    assignee_id, assignee_role_id, assignee_shift_id, department_id, expected_minutes, approval_chain, needs_final_photo,
    created_by, schedule_id, occurrence_at)
  values (p_company, p_site, 'T-' || lpad(v_code::text, 4, '0'), v_ver.id, coalesce(p_title, v_tpl.name), v_size,
    coalesce(p_priority, 'normal'), p_due_at, p_assignee,
    case when p_assignee is null then p_assignee_role end,
    case when p_assignee is null and p_assignee_role is null then p_shift end,
    v_tpl.department_id, v_ver.expected_minutes, v_ver.approval_chain, v_ver.needs_final_photo, auth.uid(),
    p_schedule, p_occurrence)
  returning id into v_task;

  insert into public.task_steps (company_id, task_id, position, title, instructions, photo_hint, needs_photo, expected_minutes, media_icon, media, form)
  select p_company, v_task, row_number() over (order by position) - 1, title, instructions, photo_hint, needs_photo,
         expected_minutes, media_icon, media, form
  from public.template_steps where version_id = v_ver.id;

  -- المواد بوحدة رصيد الصنف × الحجم؛ السابقة = آخر مهمة من القالب المطلوب في نفس الموقع لم تُلغَ وقبل هذه
  insert into public.task_requirements (company_id, task_id, kind, item_id, qty, label, predecessor_task_id, position)
  select p_company, v_task, r.kind, r.item_id,
         case when r.kind = 'material' then round(app.to_stock_qty(r.item_id, r.unit_id, r.qty_per_size) * v_size, 3) end,
         r.label,
         case when r.kind = 'predecessor' then (
           select t.id from public.tasks t join public.template_versions tv on tv.id = t.template_version_id
           where tv.template_id = r.predecessor_template_id and t.site_id = p_site and t.status <> 'cancelled'
             and t.id <> v_task and t.due_at <= p_due_at
           order by t.due_at desc limit 1) end,
         r.position
  from public.template_requirements r where r.version_id = v_ver.id;

  if exists (select 1 from public.task_requirements where task_id = v_task and kind = 'material' and qty is null) then
    raise exception 'unit_not_convertible' using errcode = 'check_violation';
  end if;
  select * into v_row from public.tasks where id = v_task;
  perform app.task_event(v_row, 'created', null, 'new', case when p_schedule is not null then 'scheduled' end, null,
    jsonb_strip_nulls(jsonb_build_object('version', v_ver.version, 'schedule', p_schedule)));
  perform app.apply_readiness(v_task);
  return v_task;
end;
$fn$;

create or replace function public.task_create(
  p_template uuid, p_site uuid, p_due_at timestamptz, p_size numeric default null,
  p_assignee uuid default null, p_assignee_role uuid default null, p_priority text default 'normal',
  p_title jsonb default null
) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
begin
  if v_company is null or not app.has_site_permission('schedule.manage', p_site) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return app.create_task(v_company, p_template, p_site, p_due_at, p_size, p_assignee, p_assignee_role, p_priority, p_title);
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الجاهزية: مهمة يومها لم يأتِ تُقيَّم تنبؤياً بلا حجز
-- ═══════════════════════════════════════════════════════════════════════════

-- التقييم نفسه، لكن الصلاحية (انتهاء الدفعات والمعايرة والوثائق) تُحسب ليوم المهمة إن كان بعد اليوم
create or replace function app.evaluate_task(p_task uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_task public.tasks;
  v_today date;
  v_outcome text;
  rq record;
  v_free numeric;
  v_own numeric;
  v_asset uuid;
  v_state text;
begin
  select * into v_task from public.tasks where id = p_task;
  v_today := greatest(app.company_today(v_task.company_id), app.task_day(v_task.company_id, v_task.due_at));

  for rq in select * from public.task_requirements where task_id = p_task and kind = 'material' loop
    select coalesce(sum(x.qty), 0) into v_own from public.reservations x where x.requirement_id = rq.id;
    select coalesce(sum(b.qty_on_hand - app.reserved_by_others(b.id, p_task)), 0) - v_own into v_free
    from app.readiness_batches(v_task.site_id, rq.item_id, v_today) b;
    v_free := greatest(v_free, 0);
    update public.task_requirements set
      shortage = greatest(0, rq.qty - v_own - v_free),
      state = case when v_own + v_free >= rq.qty then 'met' else 'missing' end,
      reason = case when v_own + v_free >= rq.qty then 'ok' else 'shortage' end
    where id = rq.id;
  end loop;

  for rq in select * from public.task_requirements where task_id = p_task and kind = 'asset' loop
    v_asset := rq.asset_id;
    if v_asset is null or (not rq.asset_pinned and app.asset_free(v_asset, p_task, v_today) <> 'ok') then
      select a.id into v_asset from public.assets a
      where a.company_id = v_task.company_id and a.site_id = v_task.site_id and a.kind = rq.asset_kind
        and app.asset_free(a.id, p_task, v_today) = 'ok'
      order by a.code limit 1;
      if v_asset is null then
        select a.id into v_asset from public.assets a
        where a.company_id = v_task.company_id and a.site_id = v_task.site_id and a.kind = rq.asset_kind and a.active
        order by a.code limit 1;
      end if;
      v_asset := coalesce(v_asset, rq.asset_id);
    end if;
    v_state := app.asset_free(v_asset, p_task, v_today);
    update public.task_requirements set
      asset_id = v_asset,
      state = case when v_state = 'ok' then 'met' else 'missing' end,
      reason = v_state
    where id = rq.id;
  end loop;

  update public.task_requirements q set
    state = case when v_task.assignee_id is null then 'pending'
                 when d.ok then 'met' else 'missing' end,
    reason = case when v_task.assignee_id is null then 'assignee_pending'
                  when d.ok then 'ok'
                  when d.any_doc then 'document_expired' else 'document_missing' end
  from (
    select q2.id,
      exists (select 1 from public.person_documents pd where pd.user_id = v_task.assignee_id and pd.company_id = v_task.company_id
              and pd.doc_type_id = q2.doc_type_id and (pd.expires_at is null or pd.expires_at >= v_today)) as ok,
      exists (select 1 from public.person_documents pd where pd.user_id = v_task.assignee_id and pd.company_id = v_task.company_id
              and pd.doc_type_id = q2.doc_type_id) as any_doc
    from public.task_requirements q2 where q2.task_id = p_task and q2.kind = 'person_qualification'
  ) d
  where q.id = d.id;

  update public.task_requirements set
    state = case when permit_valid_until is not null and permit_valid_until > now() then 'met' else 'missing' end,
    reason = case when permit_valid_until is null then 'permit_missing'
                  when permit_valid_until <= now() then 'permit_expired' else 'ok' end
  where task_id = p_task and kind = 'permit';

  update public.task_requirements r set
    state = case when r.photo_id is not null then 'met' else 'pending' end,
    reason = case when r.photo_id is not null then 'photo_submitted' else 'photo_required' end
  where r.task_id = p_task and r.kind = 'condition_photo';

  update public.task_requirements r set
    state = case when r.confirmed_at is not null then 'met' else 'pending' end,
    reason = case when r.confirmed_at is not null then 'ok' else 'check_required' end
  where r.task_id = p_task and r.kind = 'site_check';

  update public.task_requirements r set
    state = case when p.status = 'completed' then 'met' else 'pending' end,
    reason = case when p.status = 'completed' then 'ok' else 'waiting_predecessor' end
  from public.tasks p
  where r.task_id = p_task and r.kind = 'predecessor' and p.id = r.predecessor_task_id;
  update public.task_requirements r set state = 'pending', reason = 'waiting_predecessor'
  where r.task_id = p_task and r.kind = 'predecessor' and r.predecessor_task_id is null;

  select case
    when bool_or(state = 'missing') then 'blocked'
    when bool_or(state = 'pending') then 'checking'
    else 'ready' end
  into v_outcome
  from public.task_requirements where task_id = p_task;
  return coalesce(v_outcome, 'ready');
end;
$fn$;

create or replace function app.apply_readiness(p_task uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks;
  v_outcome text;
begin
  select * into v from public.tasks where id = p_task for update;
  if v.status not in ('new', 'checking', 'blocked', 'ready') then
    return v.status;
  end if;
  perform app.lock_task_resources(p_task);

  -- يومها لم يأتِ: تقييم تنبؤي فقط، بلا حجز ولا طلبات نقص (تظهر في قائمة "بكرة")
  if v.status = 'new' and app.task_is_future(v.company_id, v.due_at) then
    perform app.release_task(p_task);
    v_outcome := app.evaluate_task(p_task);
    update public.tasks set forecast = v_outcome where id = p_task;
    return 'new';
  end if;
  if v.forecast is not null then
    update public.tasks set forecast = null where id = p_task;
  end if;

  v_outcome := app.evaluate_task(p_task);
  if v.status = 'ready' and v.override_at is not null then
    perform app.sync_shortages(p_task);
    return 'ready';
  end if;
  if v_outcome = 'ready' then
    if not app.reserve_task(p_task) then
      perform app.release_task(p_task);
      v_outcome := app.evaluate_task(p_task);
      if v_outcome = 'ready' then
        v_outcome := 'blocked';
      end if;
    end if;
  else
    perform app.release_task(p_task);
    v_outcome := app.evaluate_task(p_task);
  end if;
  if v.status <> 'checking' and v.status <> v_outcome then
    perform app.check_transition(v.status, 'checking', null, true);
    update public.tasks set status = 'checking' where id = p_task;
    perform app.task_event(v, 'transition', v.status, 'checking');
    v.status := 'checking';
  end if;
  if v.status <> v_outcome then
    perform app.check_transition('checking', v_outcome, null, true);
    update public.tasks set status = v_outcome where id = p_task;
    perform app.task_event(v, 'transition', 'checking', v_outcome);
  end if;
  perform app.sync_shortages(p_task);
  return v_outcome;
end;
$fn$;

-- مهام الغد (جديدة) تتحدث تنبؤاتها مع حركة المخزون والمعدات والوثائق أيضاً
create or replace function app.enqueue_from_movement() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  insert into public.readiness_jobs (task_id)
  select distinct t.id from public.tasks t
  join public.task_requirements r on r.task_id = t.id and r.kind = 'material' and r.item_id = new.item_id
  join public.warehouses w on w.id = new.warehouse_id and w.site_id = t.site_id
  where t.status in ('new', 'checking', 'blocked', 'ready') and t.company_id = new.company_id
  on conflict (task_id) do nothing;
  return null;
end;
$fn$;

create or replace function app.enqueue_from_asset() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  insert into public.readiness_jobs (task_id)
  select distinct t.id from public.tasks t
  join public.task_requirements r on r.task_id = t.id and r.kind = 'asset'
    and (r.asset_id = new.id or r.asset_kind = new.kind)
  where t.site_id = new.site_id and t.status in ('new', 'checking', 'blocked', 'ready')
  on conflict (task_id) do nothing;
  return null;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الإشعارات
-- ═══════════════════════════════════════════════════════════════════════════

-- لكل من دوره بهذا المفتاح في الموقع (والمالك في أي موقع)
create function app.notify_role(p_company uuid, p_site uuid, p_role_key text, p_kind text, p_task uuid, p_data jsonb)
returns integer
language sql security definer set search_path = ''
as $fn$
  with ins as (
    insert into public.notifications (company_id, user_id, site_id, kind, task_id, data)
    select distinct m.company_id, m.user_id, p_site, p_kind, p_task, coalesce(p_data, '{}')
    from public.memberships m join public.roles r on r.id = m.role_id
    where m.company_id = p_company and m.active and r.key = p_role_key and (m.site_id = p_site or r.key = 'owner')
    returning 1
  )
  select count(*)::integer from ins
$fn$;

-- لكل من يملك الصلاحية في الموقع (والمالك)
create function app.notify_permission(p_company uuid, p_site uuid, p_perm text, p_kind text, p_task uuid, p_data jsonb)
returns integer
language sql security definer set search_path = ''
as $fn$
  with ins as (
    insert into public.notifications (company_id, user_id, site_id, kind, task_id, data)
    select distinct m.company_id, m.user_id, p_site, p_kind, p_task, coalesce(p_data, '{}')
    from public.memberships m join public.roles r on r.id = m.role_id
    where m.company_id = p_company and m.active and (
      r.key = 'owner' or (m.site_id = p_site and exists (
        select 1 from public.role_permissions rp where rp.role_id = m.role_id and rp.permission_key = p_perm)))
    returning 1
  )
  select count(*)::integer from ins
$fn$;

create function public.notifications_mark_read(p_ids uuid[] default null) returns integer
language sql security definer set search_path = ''
as $fn$
  with u as (
    update public.notifications set read_at = now()
    where user_id = auth.uid() and company_id = app.current_company_id() and read_at is null
      and (p_ids is null or id = any (p_ids))
    returning 1
  )
  select count(*)::integer from u
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الحضور
-- ═══════════════════════════════════════════════════════════════════════════

create function app.distance_m(p_lat1 double precision, p_lng1 double precision, p_lat2 double precision, p_lng2 double precision)
returns integer
language sql immutable set search_path = ''
as $fn$
  select round(2 * 6371000 * asin(sqrt(
    power(sin(radians(p_lat2 - p_lat1) / 2), 2)
    + cos(radians(p_lat1)) * cos(radians(p_lat2)) * power(sin(radians(p_lng2 - p_lng1) / 2), 2))))::integer
$fn$;

-- حاضر الآن داخل الموقع: دخول مفتوح خلال آخر 16 ساعة
create function app.is_present(p_user uuid, p_site uuid) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select exists (select 1 from public.attendance a
                 where a.user_id = p_user and a.site_id = p_site and a.check_out_at is null
                   and a.check_in_at > now() - interval '16 hours')
$fn$;

create function public.attendance_check_in(p_lat double precision, p_lng double precision, p_accuracy numeric default null,
  p_simulated boolean default false)
returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_site public.sites;
  v_dist integer;
  v_id uuid;
begin
  if v_company is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  -- موقع العضوية النشطة في الجلسة، وإلا أول عضوية للشخص في الشركة
  select s.* into v_site from public.sites s
  join public.memberships m on m.site_id = s.id and m.user_id = auth.uid() and m.active
  where s.company_id = v_company
  order by (m.id::text = coalesce(auth.jwt() ->> 'membership_id', '')) desc, m.created_at
  limit 1;
  if v_site.id is null then
    raise exception 'site_not_found' using errcode = 'no_data_found';
  end if;
  -- موقع تجريبي مُحاكى لشركات العرض فقط (العارض ليس في الموقع)
  if p_simulated and not exists (select 1 from public.companies where id = v_company and is_demo) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v_site.lat is null or v_site.lng is null then
    raise exception 'site_location_missing' using errcode = 'check_violation';
  end if;
  v_dist := app.distance_m(p_lat, p_lng, v_site.lat, v_site.lng);
  if v_dist > v_site.radius_m then
    raise exception 'outside_geofence' using errcode = 'check_violation', hint = v_dist::text;
  end if;
  -- دخول قديم لم يُغلق (أكثر من 16 ساعة) يُغلق تلقائياً
  update public.attendance set check_out_at = check_in_at + interval '16 hours'
  where user_id = auth.uid() and check_out_at is null and check_in_at <= now() - interval '16 hours';
  if exists (select 1 from public.attendance where user_id = auth.uid() and check_out_at is null) then
    raise exception 'already_checked_in' using errcode = 'unique_violation';
  end if;
  insert into public.attendance (company_id, site_id, user_id, check_in_lat, check_in_lng, check_in_accuracy_m, check_in_distance_m, simulated)
  values (v_company, v_site.id, auth.uid(), p_lat, p_lng, p_accuracy, v_dist, p_simulated)
  returning id into v_id;
  -- مهام المناوبة تُسند الآن لمن حضر
  perform app.bind_shift_tasks(v_site.id);
  return v_id;
end;
$fn$;

create function public.attendance_check_out(p_lat double precision default null, p_lng double precision default null)
returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.attendance;
begin
  select * into v from public.attendance
  where user_id = auth.uid() and company_id = app.current_company_id() and check_out_at is null for update;
  if v.id is null then
    raise exception 'not_checked_in' using errcode = 'no_data_found';
  end if;
  update public.attendance set check_out_at = now(),
    check_out_distance_m = case when p_lat is not null then
      (select app.distance_m(p_lat, p_lng, s.lat, s.lng) from public.sites s where s.id = v.site_id) end
  where id = v.id;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- المناوبات: من يُسند له (حسب المناوبة = أي حاضر مؤهل يلتقطها؛ تناوب عادل = الأقل حملاً)
-- ═══════════════════════════════════════════════════════════════════════════

-- يحق للشخص التقاط مهمة مناوبة: عضو فيها وحاضر في موقعها ومؤهل
create function app.can_take_shift_task(p_task public.tasks, p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select p_task.assignee_shift_id is not null
    and exists (select 1 from public.shift_members sm where sm.shift_id = p_task.assignee_shift_id and sm.user_id = p_user)
    and app.is_present(p_user, p_task.site_id)
    and app.missing_qualifications(p_task.template_version_id, p_user, p_task.company_id) = 0
$fn$;

create or replace function app.is_task_doer(p_task public.tasks) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select p_task.assignee_id = auth.uid()
      or (p_task.assignee_id is null and p_task.assignee_role_id is not null and exists (
        select 1 from public.memberships m
        where m.user_id = auth.uid() and m.company_id = p_task.company_id and m.active
          and m.role_id = p_task.assignee_role_id and m.site_id = p_task.site_id))
      or (p_task.assignee_id is null and app.can_take_shift_task(p_task, auth.uid()))
$fn$;

-- مرشح التناوب العادل (مرآة packages/domain/src/rotation.ts): الأقل عدداً ثم دقائق متوقعة خلال 7 أيام، ثم الأقدم إسناداً
create function app.rotation_pick(p_task public.tasks) returns uuid
language sql stable security definer set search_path = ''
as $fn$
  select sm.user_id
  from public.shift_members sm
  left join lateral (
    select count(*) as n, coalesce(sum(t.expected_minutes), 0) as minutes, max(t.created_at) as last_at
    from public.tasks t
    where t.assignee_id = sm.user_id and t.company_id = p_task.company_id and t.status <> 'cancelled'
      and t.due_at > now() - interval '7 days' and t.id <> p_task.id
  ) load on true
  where sm.shift_id = p_task.assignee_shift_id
    and app.is_present(sm.user_id, p_task.site_id)
    and app.missing_qualifications(p_task.template_version_id, sm.user_id, p_task.company_id) = 0
  order by load.n, load.minutes, load.last_at asc nulls first, sm.user_id
  limit 1
$fn$;

-- يُسند مهام التناوب عند بدء مناوبتها (أو قبل موعدها بربع ساعة) لأقل الحاضرين حملاً
create function app.bind_shift_tasks(p_site uuid default null) returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  t public.tasks;
  v_user uuid;
  v_tz text;
  v_start timestamptz;
  n integer := 0;
begin
  for t in
    select tk.* from public.tasks tk
    join public.schedules s on s.id = tk.schedule_id and s.assignment = 'rotation'
    where tk.assignee_id is null and tk.assignee_shift_id is not null
      and tk.status in ('new', 'checking', 'blocked', 'ready')
      and (p_site is null or tk.site_id = p_site)
      and not app.task_is_future(tk.company_id, tk.due_at)
    order by tk.due_at
    for update of tk skip locked
  loop
    select coalesce(c.timezone, 'Asia/Riyadh') into v_tz from public.companies c where c.id = t.company_id;
    select (app.task_day(t.company_id, t.due_at) + sh.starts) at time zone v_tz into v_start
    from public.shifts sh where sh.id = t.assignee_shift_id;
    if now() >= least(coalesce(v_start, t.due_at) + interval '15 minutes', t.due_at - interval '15 minutes') then
      v_user := app.rotation_pick(t);
      if v_user is not null then
        update public.tasks set assignee_id = v_user where id = t.id;
        perform app.task_event(t, 'assigned', null, null, 'rotation', null, jsonb_build_object('assignee', v_user));
        perform app.apply_readiness(t.id);
        n := n + 1;
      elsif now() >= t.due_at - interval '15 minutes' and not exists (
        select 1 from public.notifications x where x.task_id = t.id and x.kind = 'nobody_on_shift') then
        perform app.notify_permission(t.company_id, t.site_id, 'task.approve', 'nobody_on_shift', t.id,
          jsonb_build_object('code', t.code, 'title', t.title, 'shift', t.assignee_shift_id));
      end if;
    end if;
  end loop;
  return n;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- المولّد: كل موعد مرة واحدة، من اليوم حتى نهاية الغد
-- ═══════════════════════════════════════════════════════════════════════════

create function app.generate_schedules(p_company uuid default null, p_schedule uuid default null) returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  s public.schedules;
  v_tz text;
  v_today date;
  v_day date;
  v_at timestamptz;
  sl record;
  v_task uuid;
  v_inserted integer;
  v_site public.sites;
  n integer := 0;
begin
  for s in
    select sc.* from public.schedules sc
    where sc.active and not sc.paused
      and (p_company is null or sc.company_id = p_company)
      and (p_schedule is null or sc.id = p_schedule)
  loop
    select coalesce(c.timezone, 'Asia/Riyadh') into v_tz from public.companies c where c.id = s.company_id;
    select * into v_site from public.sites where id = s.site_id;
    v_today := app.company_today(s.company_id);
    for v_day in select generate_series(v_today, v_today + 1, interval '1 day')::date loop
      if app.rrule_matches(s.rrule, s.starts_on, v_day)
         and (s.paused_until is null or v_day > s.paused_until)
         and (v_site.active_from is null or v_day >= v_site.active_from)
         and (v_site.active_to is null or v_day <= v_site.active_to) then
        for sl in select * from app.schedule_slots(s.id, v_day) loop
          v_at := (v_day + sl.at) at time zone v_tz;
          -- لا نولّد مواعيد فاتت (قبل إنشاء الجدول، أو قبل أكثر من نصف ساعة)
          if v_at >= greatest(s.created_at, now() - interval '30 minutes') then
            insert into public.schedule_runs (company_id, schedule_id, occurrence_at, outcome, reason)
            values (s.company_id, s.id, v_at, case when sl.skipped_by is null then 'pending' else 'skipped' end,
                    case when sl.skipped_by is not null then 'calendar:' || sl.skipped_by end)
            on conflict (schedule_id, occurrence_at) do nothing;
            get diagnostics v_inserted = row_count;
            if v_inserted = 1 and sl.skipped_by is null then
              begin
                v_task := app.create_task(s.company_id, s.template_id, s.site_id, v_at, sl.size,
                  case when s.assignment = 'person' then s.assignee_id end,
                  case when s.assignment = 'group' then s.assignee_role_id end,
                  s.priority, s.title,
                  case when s.assignment in ('shift', 'rotation') then s.shift_id end,
                  s.id, v_at);
                update public.schedule_runs set outcome = 'created', task_id = v_task
                where schedule_id = s.id and occurrence_at = v_at;
                n := n + 1;
              exception when others then
                update public.schedule_runs set outcome = 'failed', reason = left(sqlerrm, 200)
                where schedule_id = s.id and occurrence_at = v_at;
                perform app.notify_permission(s.company_id, s.site_id, 'schedule.manage', 'schedule_failed', null,
                  jsonb_build_object('schedule', s.id, 'title', s.title, 'at', v_at, 'reason', left(sqlerrm, 200)));
              end;
            end if;
          end if;
        end loop;
      end if;
    end loop;
  end loop;
  return n;
end;
$fn$;

-- اليوم الجديد: مهام اليوم التي قُيّمت تنبؤياً تدخل الفحص الكامل والحجز
create function app.enqueue_day_turn() returns integer
language sql security definer set search_path = ''
as $fn$
  with ins as (
    insert into public.readiness_jobs (task_id)
    select t.id from public.tasks t
    where t.status = 'new' and t.forecast is not null
      and not app.task_is_future(t.company_id, t.due_at)
    on conflict (task_id) do nothing
    returning 1
  )
  select count(*)::integer from ins
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الفحص المسبق: قائمة النواقص الموحدة لمهام الغد في موقع
-- ═══════════════════════════════════════════════════════════════════════════

create function app.precheck_summary(p_site uuid, p_day date) returns jsonb
language sql stable security definer set search_path = ''
as $fn$
  with day_tasks as (
    select t.* from public.tasks t
    where t.site_id = p_site and t.status in ('new', 'checking', 'blocked', 'ready')
      and app.task_day(t.company_id, t.due_at) = p_day
  ),
  need as (
    select r.item_id, sum(r.qty) as required
    from public.task_requirements r join day_tasks t on t.id = r.task_id
    where r.kind = 'material'
    group by r.item_id
  ),
  stock as (
    select n.item_id, n.required,
      coalesce((select sum(b.qty_on_hand) from public.batches b join public.warehouses w on w.id = b.warehouse_id
                where b.item_id = n.item_id and w.site_id = p_site and w.feeds_readiness and w.active
                  and (b.expires_on is null or b.expires_on >= p_day)), 0)
      - coalesce((select sum(x.qty) from public.reservations x join public.batches b on b.id = x.batch_id
                  join public.warehouses w on w.id = b.warehouse_id
                  join public.tasks t2 on t2.id = x.task_id
                  where b.item_id = n.item_id and w.site_id = p_site and w.feeds_readiness
                    and app.task_day(t2.company_id, t2.due_at) < p_day), 0) as available,
      coalesce((select sum(b.qty_on_hand) from public.batches b join public.warehouses w on w.id = b.warehouse_id
                join public.sites s on s.id = p_site
                where b.item_id = n.item_id and w.company_id = s.company_id and not w.feeds_readiness and w.active
                  and (b.expires_on is null or b.expires_on >= p_day)), 0) as main_available
    from need n
  )
  select jsonb_build_object(
    'day', p_day,
    'tasks', (select count(*) from day_tasks),
    'blocked', (select count(*) from day_tasks where coalesce(forecast, status) = 'blocked'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'item_id', st.item_id, 'required', st.required, 'available', greatest(st.available, 0),
        'shortfall', greatest(st.required - greatest(st.available, 0), 0), 'main_available', st.main_available)
        order by greatest(st.required - greatest(st.available, 0), 0) desc, st.item_id)
      from stock st), '[]'),
    'task_list', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'code', t.code, 'title', t.title, 'due_at', t.due_at, 'size', t.size,
        'state', coalesce(t.forecast, t.status),
        'missing', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'reason', r.reason, 'item_id', r.item_id,
                                                               'shortage', r.shortage, 'asset_kind', r.asset_kind, 'label', r.label))
                             from public.task_requirements r where r.task_id = t.id and r.state = 'missing'), '[]'))
        order by t.due_at)
      from day_tasks t), '[]')
  )
$fn$;

-- للواجهة: قائمة الغد الحية لموقع (يقرؤها من يرى المخزون أو المهام فيه)
create function public.precheck_tomorrow(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_day date;
begin
  if v_company is null or not exists (select 1 from public.sites where id = p_site and company_id = v_company)
     or not (app.has_site_permission('inventory.view', p_site) or app.has_site_permission('task.view', p_site)) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  v_day := app.company_today(v_company) + 1;
  return app.precheck_summary(p_site, v_day) || jsonb_build_object(
    'ran_at', (select ran_at from public.precheck_runs where site_id = p_site and day = v_day));
end;
$fn$;

-- يشتغل عند وقت الفحص المسبق لكل موقع، مرة لكل يوم: يولّد ويعيد تقييم مهام الغد ويحفظ اللقطة ويبلّغ
create function app.run_prechecks() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  st record;
  t uuid;
  v_summary jsonb;
  n integer := 0;
begin
  for st in
    select s.id, s.company_id, app.company_today(s.company_id) + 1 as day
    from public.sites s join public.companies c on c.id = s.company_id
    where (now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::time >= s.precheck_at
      and not exists (select 1 from public.precheck_runs r where r.site_id = s.id and r.day = app.company_today(s.company_id) + 1)
  loop
    perform app.generate_schedules(st.company_id);
    for t in
      select tk.id from public.tasks tk
      where tk.site_id = st.id and tk.status = 'new' and app.task_day(tk.company_id, tk.due_at) = st.day
    loop
      perform app.apply_readiness(t);
    end loop;
    v_summary := app.precheck_summary(st.id, st.day);
    insert into public.precheck_runs (company_id, site_id, day, summary) values (st.company_id, st.id, st.day, v_summary)
    on conflict do nothing;
    if (v_summary ->> 'tasks')::integer > 0 then
      perform app.notify_permission(st.company_id, st.id, 'inventory.issue', 'precheck', null,
        jsonb_build_object('day', st.day, 'tasks', v_summary -> 'tasks', 'blocked', v_summary -> 'blocked',
          'short_items', (select count(*) from jsonb_array_elements(v_summary -> 'items') i where (i ->> 'shortfall')::numeric > 0)));
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- سلم التصعيد: المهمة "في خطر" إذا تأخرت عن موعدها دون بدء، أو توقفت خلال الساعة قبل موعدها
-- ═══════════════════════════════════════════════════════════════════════════

create function app.scan_escalations() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  t record;
  st record;
  v_since timestamptz;
  v_reason text;
  v_level integer;
  v_row public.tasks;
  n integer := 0;
begin
  for t in
    select tk.*, s.escalation as steps from public.tasks tk join public.sites s on s.id = tk.site_id
    where tk.status in ('checking', 'blocked', 'ready')
      and tk.due_at <= now() + interval '1 hour'
  loop
    if t.due_at <= now() then
      v_reason := case when t.status = 'blocked' then 'blocked' else 'overdue' end;
      v_since := case when t.status = 'blocked' then least(greatest(t.status_since, t.due_at - interval '1 hour'), t.due_at) else t.due_at end;
    elsif t.status = 'blocked' then
      v_reason := 'blocked';
      v_since := greatest(t.status_since, t.due_at - interval '1 hour');
    else
      v_since := null;
    end if;
    if v_since is not null then
      v_level := 0;
      for st in
        select (e ->> 'after_minutes')::integer as after_minutes, e ->> 'notify' as notify
        from jsonb_array_elements(t.steps) e
        order by (e ->> 'after_minutes')::integer
      loop
        v_level := v_level + 1;
        if now() >= v_since + make_interval(mins => st.after_minutes) then
          insert into public.escalations (company_id, task_id, level, notify_role, reason, after_minutes)
          values (t.company_id, t.id, v_level, st.notify, v_reason, st.after_minutes)
          on conflict (task_id, level) do nothing;
          if found then
            select * into v_row from public.tasks where id = t.id;
            perform app.task_event(v_row, 'escalated', null, null, v_reason, null,
              jsonb_build_object('level', v_level, 'notify', st.notify, 'after_minutes', st.after_minutes));
            perform app.notify_role(t.company_id, t.site_id, st.notify, 'escalation', t.id,
              jsonb_build_object('level', v_level, 'reason', v_reason, 'code', t.code, 'title', t.title,
                                 'after_minutes', st.after_minutes, 'due_at', t.due_at));
            n := n + 1;
          end if;
        end if;
      end loop;
    end if;
  end loop;
  return n;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الواجهة: حفظ الجداول وإيقافها ومعاينة الأسبوع
-- ═══════════════════════════════════════════════════════════════════════════

create function public.schedule_save(
  p_id uuid, p_site uuid, p_template uuid, p_rrule text, p_starts_on date, p_times time[],
  p_assignment text, p_size numeric default null, p_assignee uuid default null, p_role uuid default null,
  p_shift uuid default null, p_calendars uuid[] default '{}', p_priority text default 'normal', p_title jsonb default null
) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_id uuid := p_id;
  v_ver uuid;
begin
  if v_company is null or not app.has_site_permission('schedule.manage', p_site) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not app.rrule_valid(p_rrule) then
    raise exception 'invalid_rrule' using errcode = 'check_violation';
  end if;
  if p_times is null or cardinality(p_times) = 0 then
    raise exception 'times_required' using errcode = 'check_violation';
  end if;
  select tv.id into v_ver from public.templates tp join public.template_versions tv on tv.template_id = tp.id and tv.status = 'published'
  where tp.id = p_template and tp.company_id = v_company and tp.active;
  if v_ver is null then
    raise exception 'template_not_found' using errcode = 'no_data_found';
  end if;
  if p_assignment = 'person' then
    if not exists (select 1 from public.memberships m where m.user_id = p_assignee and m.site_id = p_site and m.active) then
      raise exception 'assignee_not_member' using errcode = 'check_violation';
    end if;
    if app.missing_qualifications(v_ver, p_assignee, v_company) > 0 then
      raise exception 'assignee_not_qualified' using errcode = 'check_violation';
    end if;
  elsif p_assignment in ('shift', 'rotation') then
    if not exists (select 1 from public.shifts where id = p_shift and site_id = p_site and company_id = v_company) then
      raise exception 'shift_not_found' using errcode = 'no_data_found';
    end if;
  end if;
  if exists (select 1 from unnest(coalesce(p_calendars, '{}')) c
             where not exists (select 1 from public.calendars k where k.id = c and k.company_id = v_company)) then
    raise exception 'calendar_not_found' using errcode = 'no_data_found';
  end if;

  if v_id is null then
    insert into public.schedules (company_id, site_id, template_id, title, rrule, starts_on, times, size, priority,
      assignment, assignee_id, assignee_role_id, shift_id, calendar_ids, created_by)
    values (v_company, p_site, p_template, p_title, upper(replace(p_rrule, ' ', '')), p_starts_on, p_times, p_size,
      coalesce(p_priority, 'normal'), p_assignment,
      case when p_assignment = 'person' then p_assignee end,
      case when p_assignment = 'group' then p_role end,
      case when p_assignment in ('shift', 'rotation') then p_shift end,
      coalesce(p_calendars, '{}'), auth.uid())
    returning id into v_id;
  else
    update public.schedules set site_id = p_site, template_id = p_template, title = p_title,
      rrule = upper(replace(p_rrule, ' ', '')), starts_on = p_starts_on, times = p_times, size = p_size,
      priority = coalesce(p_priority, 'normal'), assignment = p_assignment,
      assignee_id = case when p_assignment = 'person' then p_assignee end,
      assignee_role_id = case when p_assignment = 'group' then p_role end,
      shift_id = case when p_assignment in ('shift', 'rotation') then p_shift end,
      calendar_ids = coalesce(p_calendars, '{}'), updated_at = now()
    where id = v_id and company_id = v_company and active;
    if not found then
      raise exception 'schedule_not_found' using errcode = 'no_data_found';
    end if;
  end if;
  perform app.generate_schedules(v_company, v_id);
  return v_id;
end;
$fn$;

create function public.schedule_set_paused(p_id uuid, p_paused boolean, p_until date default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  s public.schedules;
begin
  select * into s from public.schedules where id = p_id and company_id = app.current_company_id() and active;
  if s.id is null or not app.has_site_permission('schedule.manage', s.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  -- الإيقاف حتى تاريخ: يبقى الجدول شغالاً ويتخطى الأيام حتى ذلك التاريخ
  update public.schedules set paused = p_paused and p_until is null, paused_until = case when p_paused then p_until end,
    updated_at = now() where id = p_id;
  if not p_paused or p_until is not null then
    perform app.generate_schedules(s.company_id, p_id);
  end if;
end;
$fn$;

create function public.schedule_archive(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  s public.schedules;
begin
  select * into s from public.schedules where id = p_id and company_id = app.current_company_id() and active;
  if s.id is null or not app.has_site_permission('schedule.manage', s.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  update public.schedules set active = false, updated_at = now() where id = p_id;
end;
$fn$;

-- مواعيد الأيام القادمة لجداول موقع (لعرض الأسبوع): ما سيُولَّد، والمتخطى، والمهمة إن وُلدت
create function public.schedule_week(p_site uuid, p_from date, p_days integer default 7)
returns table (schedule_id uuid, day date, at time, occurrence_at timestamptz, size numeric, skipped_by uuid, task_id uuid, task_status text)
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_tz text;
  s public.schedules;
  v_site public.sites;
  v_day date;
  sl record;
begin
  if v_company is null or not exists (select 1 from public.sites where id = p_site and company_id = v_company)
     or not app.has_permission('task.view') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(c.timezone, 'Asia/Riyadh') into v_tz from public.companies c where c.id = v_company;
  select * into v_site from public.sites where id = p_site;
  for s in select * from public.schedules sc where sc.site_id = p_site and sc.active order by sc.created_at loop
    for v_day in select generate_series(p_from, p_from + least(greatest(p_days, 1), 42) - 1, interval '1 day')::date loop
      if app.rrule_matches(s.rrule, s.starts_on, v_day)
         and (v_site.active_from is null or v_day >= v_site.active_from)
         and (v_site.active_to is null or v_day <= v_site.active_to) then
        for sl in select * from app.schedule_slots(s.id, v_day) loop
          schedule_id := s.id;
          day := v_day;
          at := sl.at;
          occurrence_at := (v_day + sl.at) at time zone v_tz;
          size := sl.size;
          skipped_by := sl.skipped_by;
          select r.task_id, t.status into task_id, task_status
          from public.schedule_runs r left join public.tasks t on t.id = r.task_id
          where r.schedule_id = s.id and r.occurrence_at = (v_day + sl.at) at time zone v_tz;
          return next;
        end loop;
      end if;
    end loop;
  end loop;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- المؤقت: دقة دقيقة واحدة لكل الأتمتة
-- ═══════════════════════════════════════════════════════════════════════════

-- شركات العرض فقط: أعضاء المناوبات حاضرون أثناء مناوباتهم (حضور مُحاكى، مرة لكل مناوبة)، فيعمل التناوب
-- والالتقاط في العرض والعارض ليس في الموقع. لا يمس أي شركة حقيقية.
create function app.refresh_demo_presence() returns integer
language sql security definer set search_path = ''
as $fn$
  with due as (
    select distinct on (sm.user_id) sh.company_id, sh.site_id, sm.user_id, s.lat, s.lng,
      ((now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::date + sh.starts) at time zone coalesce(c.timezone, 'Asia/Riyadh') as shift_start
    from public.shifts sh
    join public.companies c on c.id = sh.company_id and c.is_demo
    join public.shift_members sm on sm.shift_id = sh.id
    join public.sites s on s.id = sh.site_id and s.lat is not null and s.lng is not null
    where sh.active
      and extract(dow from now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::smallint = any (sh.days)
      and (now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::time >= sh.starts
      and (sh.ends < sh.starts or (now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::time < sh.ends)
    order by sm.user_id, sh.starts
  ),
  ins as (
    insert into public.attendance (company_id, site_id, user_id, check_in_at, check_in_lat, check_in_lng, check_in_distance_m, simulated)
    select d.company_id, d.site_id, d.user_id, now(), d.lat, d.lng, 0, true
    from due d
    where not exists (select 1 from public.attendance a where a.user_id = d.user_id and a.check_in_at >= d.shift_start)
      and not exists (select 1 from public.attendance a where a.user_id = d.user_id and a.check_out_at is null)
    returning 1
  )
  select count(*)::integer from ins
$fn$;

create function app.scheduler_tick() returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_generated integer;
  v_turned integer;
  v_bound integer;
  v_prechecks integer;
  v_escalated integer;
begin
  -- دخول قديم لم يُغلق يُغلق بعد 16 ساعة
  update public.attendance set check_out_at = check_in_at + interval '16 hours'
  where check_out_at is null and check_in_at <= now() - interval '16 hours';
  perform app.refresh_demo_presence();
  v_generated := app.generate_schedules();
  v_turned := app.enqueue_day_turn();
  perform app.process_readiness_jobs();
  v_bound := app.bind_shift_tasks();
  v_prechecks := app.run_prechecks();
  v_escalated := app.scan_escalations();
  return jsonb_build_object('generated', v_generated, 'day_turn', v_turned, 'bound', v_bound,
    'prechecks', v_prechecks, 'escalated', v_escalated);
end;
$fn$;

select cron.schedule('scheduler-tick', '* * * * *', 'select app.scheduler_tick()');

-- ═══════════════════════════════════════════════════════════════════════════
-- الأمان
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.shifts enable row level security;
alter table public.shift_members enable row level security;
alter table public.attendance enable row level security;
alter table public.calendars enable row level security;
alter table public.calendar_exceptions enable row level security;
alter table public.schedules enable row level security;
alter table public.schedule_runs enable row level security;
alter table public.escalations enable row level security;
alter table public.notifications enable row level security;
alter table public.precheck_runs enable row level security;

-- المناوبات والتقويمات: يقرؤها أعضاء الشركة، ويكتبها schedule.manage
do $do$
declare t text;
begin
  foreach t in array array['shifts', 'shift_members', 'calendars', 'calendar_exceptions']
  loop
    execute format($f$
      create policy %1$I_select on public.%1$I for select to authenticated
        using (company_id = app.current_company_id());
      create policy %1$I_write on public.%1$I for all to authenticated
        using (company_id = app.current_company_id() and app.has_permission('schedule.manage'))
        with check (company_id = app.current_company_id() and app.has_permission('schedule.manage'));
    $f$, t);
  end loop;
end $do$;

-- عضو المناوبة لازم يكون عضواً في موقعها
create function app.shift_members_guard() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  if not exists (select 1 from public.shifts sh join public.memberships m on m.site_id = sh.site_id and m.company_id = sh.company_id
                 where sh.id = new.shift_id and m.user_id = new.user_id and m.active) then
    raise exception 'assignee_not_member' using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;
create trigger shift_members_guard before insert or update on public.shift_members
for each row execute function app.shift_members_guard();

-- الجداول: قراءة لمن يرى المهام، والكتابة عبر الدوال فقط
create policy schedules_select on public.schedules for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('task.view'));
create policy schedule_runs_select on public.schedule_runs for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('task.view'));
create policy escalations_select on public.escalations for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('task.view'));
create policy precheck_runs_select on public.precheck_runs for select to authenticated
  using (company_id = app.current_company_id() and (app.has_permission('inventory.view') or app.has_permission('task.view')));
revoke insert, update, delete, truncate on public.schedules, public.schedule_runs, public.escalations, public.precheck_runs from authenticated;

-- الحضور: الشخص يرى سجله، ومن يملك attendance.view يرى الكل؛ الكتابة عبر الدوال
create policy attendance_select on public.attendance for select to authenticated
  using (company_id = app.current_company_id() and (user_id = auth.uid() or app.has_permission('attendance.view')));
revoke insert, update, delete, truncate on public.attendance from authenticated;

-- الإشعارات: كل شخص إشعاراته فقط؛ القراءة تُعلَّم عبر الدالة
create policy notifications_select on public.notifications for select to authenticated
  using (company_id = app.current_company_id() and user_id = auth.uid());
revoke insert, update, delete, truncate on public.notifications from authenticated;

alter publication supabase_realtime add table public.notifications, public.attendance;
