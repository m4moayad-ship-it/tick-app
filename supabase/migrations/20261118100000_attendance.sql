-- ═══════════════════════════════════════════════════════════════════════════
-- الحضور الكامل (وحدة قابلة للإيقاف)
-- سياج بـ PostGIS (دائرة أو حدود مضلعة)، المواقع المؤقتة، رفض الدقة الضعيفة، علامات الموقع المشبوه،
-- سيلفي اختياري، حساب التأخير والخروج المبكر، المراجعة وطلبات التصحيح، الغياب، والعرض اليومي.
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists postgis with schema extensions;

-- حدود الموقع المضلعة (اختيارية): إن وُجدت فهي السياج، وإلا الدائرة حول المركز
alter table public.sites add column boundary extensions.geography(Polygon, 4326);

-- إعدادات الحضور للشركة
alter table public.company_settings
  add column attendance jsonb not null default '{"grace_minutes": 5, "max_accuracy_m": 100, "selfie": "off"}'
    check (jsonb_typeof(attendance) = 'object');

insert into public.permissions (key, label) values
  ('attendance.manage', '{"ar": "إدارة الحضور", "en": "Manage attendance"}')
on conflict do nothing;
-- المالك ومدير الفرع والمشرف يراجعون الحضور
insert into public.role_permissions (company_id, role_id, permission_key)
select r.company_id, r.id, 'attendance.manage' from public.roles r
where r.key in ('owner', 'branch_manager', 'supervisor')
on conflict do nothing;

create function app.roles_default_attendance() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  if new.key = 'supervisor' and new.is_system then
    insert into public.role_permissions (company_id, role_id, permission_key)
    values (new.company_id, new.id, 'attendance.manage') on conflict do nothing;
  end if;
  return null;
end;
$fn$;
create trigger roles_default_attendance after insert on public.roles
for each row execute function app.roles_default_attendance();

alter table public.attendance
  add column shift_id uuid,
  add column late_minutes integer not null default 0 check (late_minutes >= 0),
  add column early_minutes integer not null default 0 check (early_minutes >= 0),
  add column flags text[] not null default '{}'
    check (flags <@ array['low_accuracy', 'mock_location', 'stale_position', 'impossible_speed', 'repeated_position', 'offline']::text[]),
  add column review text not null default 'ok' check (review in ('ok', 'pending', 'approved', 'rejected')),
  add column reviewed_by uuid,
  add column reviewed_at timestamptz,
  add column review_note text check (review_note is null or length(review_note) <= 500),
  add column selfie_path text,
  add column source text not null default 'device' check (source in ('device', 'correction')),
  add column check_out_lat double precision,
  add column check_out_lng double precision,
  add constraint attendance_shift_fk foreign key (company_id, shift_id) references public.shifts (company_id, id) on delete set null (shift_id);

-- المراجعة والقرار يُسجَّلان بإجراء صريح في سجل التدقيق
alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('insert', 'update', 'delete', 'sign_in', 'override', 'custom', 'attendance_review', 'attendance_decide'));

-- طلبات التصحيح (نسيت الدخول أو الخروج)
create table public.attendance_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  site_id uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('missed_check_in', 'missed_check_out')),
  attendance_id uuid,
  check_in_at timestamptz,
  check_out_at timestamptz,
  reason text not null check (length(btrim(reason)) between 3 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  unique (company_id, id),
  check (kind <> 'missed_check_in' or check_in_at is not null),
  check (kind <> 'missed_check_out' or (attendance_id is not null and check_out_at is not null)),
  check (check_out_at is null or check_in_at is null or check_out_at > check_in_at),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  foreign key (company_id, attendance_id) references public.attendance (company_id, id) on delete cascade
);
create index attendance_requests_site_idx on public.attendance_requests (site_id, status, created_at desc);

-- تنبيهات الحضور
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'escalation', 'precheck', 'schedule_failed', 'nobody_on_shift',
  'attendance_review', 'attendance_request', 'attendance_decided', 'absent'));

-- ═══════════════════════════════════════════════════════════════════════════
-- السياج
-- ═══════════════════════════════════════════════════════════════════════════

-- المسافة بالمتر خارج السياج (0 = داخله): الحدود المضلعة إن وُجدت، وإلا الدائرة
create function app.geofence_distance(p_site public.sites, p_lat double precision, p_lng double precision) returns integer
language sql stable security definer set search_path = ''
as $fn$
  select case
    when p_site.boundary is not null then
      case when extensions.st_covers(p_site.boundary, extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography) then 0
           else ceil(extensions.st_distance(p_site.boundary, extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography))::integer end
    when p_site.lat is null or p_site.lng is null then null
    else greatest(0, ceil(extensions.st_distance(
      extensions.st_setsrid(extensions.st_makepoint(p_site.lng, p_site.lat), 4326)::extensions.geography,
      extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography)) - p_site.radius_m)::integer
  end
$fn$;

-- حدود الموقع من أركان يمشيها المشرف (3 أركان على الأقل)، أو مسحها
create function public.site_set_boundary(p_site uuid, p_points jsonb) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_wkt text;
  v_poly extensions.geography;
begin
  if not exists (select 1 from public.sites where id = p_site and company_id = app.current_company_id())
     or not app.has_permission('settings.manage') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_points is null or jsonb_array_length(p_points) = 0 then
    update public.sites set boundary = null where id = p_site;
    return;
  end if;
  if jsonb_array_length(p_points) < 3 or jsonb_array_length(p_points) > 100 then
    raise exception 'boundary_invalid' using errcode = 'check_violation';
  end if;
  select 'POLYGON((' || string_agg((p ->> 'lng') || ' ' || (p ->> 'lat'), ', ' order by o) || ', '
         || (p_points -> 0 ->> 'lng') || ' ' || (p_points -> 0 ->> 'lat') || '))'
  into v_wkt from jsonb_array_elements(p_points) with ordinality as x(p, o);
  begin
    v_poly := extensions.st_geogfromtext('SRID=4326;' || v_wkt);
  exception when others then
    raise exception 'boundary_invalid' using errcode = 'check_violation';
  end;
  if not extensions.st_isvalid(v_poly::extensions.geometry) or extensions.st_area(v_poly) < 100 or extensions.st_area(v_poly) > 25000000 then
    raise exception 'boundary_invalid' using errcode = 'check_violation';
  end if;
  -- المركز يتبع الحدود (للخريطة والمسافة الظاهرة)
  update public.sites set boundary = v_poly,
    lat = extensions.st_y(extensions.st_centroid(v_poly::extensions.geometry)),
    lng = extensions.st_x(extensions.st_centroid(v_poly::extensions.geometry))
  where id = p_site;
end;
$fn$;

-- أركان الحدود للواجهة
create function public.site_boundary_points(p_site uuid) returns jsonb
language sql stable security definer set search_path = ''
as $fn$
  select coalesce((
    select jsonb_agg(jsonb_build_object('lat', extensions.st_y(d.geom), 'lng', extensions.st_x(d.geom)) order by d.path)
    from public.sites s, extensions.st_dumppoints(s.boundary::extensions.geometry) d
    where s.id = p_site and s.company_id = app.current_company_id() and s.boundary is not null
      and d.path[2] < extensions.st_npoints(s.boundary::extensions.geometry)
  ), '[]')
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- المناوبة والتأخير
-- ═══════════════════════════════════════════════════════════════════════════

-- مناوبة الشخص في الموقع لهذا الوقت: الجارية، أو التي تبدأ خلال ساعتين (يحضر قبلها)
create function app.current_shift(p_user uuid, p_site uuid, p_at timestamptz)
returns table (shift_id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = ''
as $fn$
  with tz as (
    select coalesce(c.timezone, 'Asia/Riyadh') as tz from public.sites s join public.companies c on c.id = s.company_id where s.id = p_site
  ),
  cand as (
    select sh.id, d.day,
      (d.day + sh.starts) at time zone tz.tz as starts_at,
      (d.day + sh.ends + case when sh.ends <= sh.starts then interval '1 day' else interval '0' end) at time zone tz.tz as ends_at
    from public.shifts sh
    join public.shift_members sm on sm.shift_id = sh.id and sm.user_id = p_user
    cross join tz
    cross join lateral (values ((p_at at time zone tz.tz)::date - 1), ((p_at at time zone tz.tz)::date)) d(day)
    where sh.site_id = p_site and sh.active and extract(dow from d.day)::smallint = any (sh.days)
  )
  select id, starts_at, ends_at from cand
  where p_at between starts_at - interval '2 hours' and ends_at
  order by abs(extract(epoch from (p_at - starts_at))) limit 1
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الدخول والخروج
-- ═══════════════════════════════════════════════════════════════════════════

drop function public.attendance_check_in(double precision, double precision, numeric, boolean);

create function public.attendance_check_in(
  p_lat double precision, p_lng double precision, p_accuracy numeric default null,
  p_simulated boolean default false, p_position_age_s integer default 0, p_selfie_path text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_site public.sites;
  v_cfg jsonb;
  v_dist integer;
  v_id uuid;
  v_flags text[] := '{}';
  v_prev public.attendance;
  v_shift record;
  v_late integer := 0;
  v_today date;
  v_hours numeric;
begin
  if v_company is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not app.module_enabled(v_company, 'attendance') then
    raise exception 'module_disabled' using errcode = 'check_violation';
  end if;
  select s.* into v_site from public.sites s
  join public.memberships m on m.site_id = s.id and m.user_id = auth.uid() and m.active
  where s.company_id = v_company
  order by (m.id::text = coalesce(auth.jwt() ->> 'membership_id', '')) desc, m.created_at
  limit 1;
  if v_site.id is null then
    raise exception 'site_not_found' using errcode = 'no_data_found';
  end if;
  -- محاكاة الموقع لشركات العرض فقط
  if p_simulated and not exists (select 1 from public.companies where id = v_company and is_demo) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  -- الموقع المؤقت خارج فترة تشغيله
  v_today := app.company_today(v_company);
  if (v_site.active_from is not null and v_today < v_site.active_from) or (v_site.active_to is not null and v_today > v_site.active_to) then
    raise exception 'site_inactive' using errcode = 'check_violation';
  end if;
  select attendance into v_cfg from public.company_settings where company_id = v_company;
  -- الدقة الضعيفة تُرفض: الجهاز لا يعرف مكانك بما يكفي
  if p_accuracy is null or p_accuracy > coalesce((v_cfg ->> 'max_accuracy_m')::numeric, 100) then
    raise exception 'low_accuracy' using errcode = 'check_violation', hint = coalesce(round(p_accuracy)::text, '');
  end if;
  v_dist := app.geofence_distance(v_site, p_lat, p_lng);
  if v_dist is null then
    raise exception 'site_location_missing' using errcode = 'check_violation';
  end if;
  if v_dist > 0 then
    raise exception 'outside_geofence' using errcode = 'check_violation', hint = v_dist::text;
  end if;
  if coalesce(v_cfg ->> 'selfie', 'off') = 'required' and p_selfie_path is null then
    raise exception 'selfie_required' using errcode = 'check_violation';
  end if;
  if p_selfie_path is not null and split_part(p_selfie_path, '/', 1) <> v_company::text then
    raise exception 'invalid_path' using errcode = 'check_violation';
  end if;

  update public.attendance set check_out_at = check_in_at + interval '16 hours'
  where user_id = auth.uid() and check_out_at is null and check_in_at <= now() - interval '16 hours';
  if exists (select 1 from public.attendance where user_id = auth.uid() and check_out_at is null) then
    raise exception 'already_checked_in' using errcode = 'unique_violation';
  end if;

  -- علامات الموقع المشبوه (مرآة packages/domain/src/attendance.ts) — لا تمنع، بل تُرسل للمراجعة
  if not p_simulated then
    if p_accuracy < 3 then
      v_flags := array_append(v_flags, 'mock_location');
    end if;
    if p_position_age_s > 120 then
      v_flags := array_append(v_flags, 'stale_position');
    end if;
    select * into v_prev from public.attendance where user_id = auth.uid() and not simulated order by check_in_at desc limit 1;
    if v_prev.id is not null then
      if round(v_prev.check_in_lat::numeric, 6) = round(p_lat::numeric, 6) and round(v_prev.check_in_lng::numeric, 6) = round(p_lng::numeric, 6) then
        v_flags := array_append(v_flags, 'repeated_position');
      end if;
      v_hours := greatest(extract(epoch from (now() - coalesce(v_prev.check_out_at, v_prev.check_in_at))) / 3600, 1.0 / 60);
      if app.distance_m(coalesce(v_prev.check_out_lat, v_prev.check_in_lat), coalesce(v_prev.check_out_lng, v_prev.check_in_lng), p_lat, p_lng) / 1000.0 / v_hours > 250 then
        v_flags := array_append(v_flags, 'impossible_speed');
      end if;
    end if;
  end if;

  select * into v_shift from app.current_shift(auth.uid(), v_site.id, now());
  if v_shift.shift_id is not null then
    v_late := greatest(0, floor(extract(epoch from (now() - v_shift.starts_at)) / 60)::integer - coalesce((v_cfg ->> 'grace_minutes')::integer, 5));
  end if;

  insert into public.attendance (company_id, site_id, user_id, check_in_lat, check_in_lng, check_in_accuracy_m, check_in_distance_m,
    simulated, shift_id, late_minutes, flags, review, selfie_path)
  values (v_company, v_site.id, auth.uid(), p_lat, p_lng, p_accuracy, v_dist, p_simulated, v_shift.shift_id, v_late,
    v_flags, case when cardinality(v_flags) > 0 then 'pending' else 'ok' end, p_selfie_path)
  returning id into v_id;

  if cardinality(v_flags) > 0 then
    perform app.notify_permission(v_company, v_site.id, 'attendance.manage', 'attendance_review', null,
      jsonb_build_object('attendance', v_id, 'user', auth.uid(), 'name', (select full_name from public.profiles where id = auth.uid()), 'flags', v_flags));
  end if;
  perform app.bind_shift_tasks(v_site.id);
  return jsonb_build_object('id', v_id, 'late_minutes', v_late, 'flags', v_flags, 'shift', v_shift.shift_id);
end;
$fn$;

drop function public.attendance_check_out(double precision, double precision);

create function public.attendance_check_out(p_lat double precision default null, p_lng double precision default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.attendance;
  v_early integer := 0;
  v_ends timestamptz;
  v_site public.sites;
begin
  select * into v from public.attendance
  where user_id = auth.uid() and company_id = app.current_company_id() and check_out_at is null for update;
  if v.id is null then
    raise exception 'not_checked_in' using errcode = 'no_data_found';
  end if;
  if v.shift_id is not null then
    select ends_at into v_ends from app.current_shift(auth.uid(), v.site_id, v.check_in_at) where shift_id = v.shift_id;
    if v_ends is not null then
      v_early := greatest(0, floor(extract(epoch from (v_ends - now())) / 60)::integer);
    end if;
  end if;
  select * into v_site from public.sites where id = v.site_id;
  update public.attendance set check_out_at = now(), early_minutes = v_early,
    check_out_lat = p_lat, check_out_lng = p_lng,
    check_out_distance_m = case when p_lat is not null then app.geofence_distance(v_site, p_lat, p_lng) end
  where id = v.id;
  return jsonb_build_object('id', v.id, 'early_minutes', v_early);
end;
$fn$;

-- حاضر: دخول مفتوح غير مرفوض خلال 16 ساعة. الحضور موقوف في الشركة = كل أعضاء المناوبة حاضرون
create or replace function app.is_present(p_user uuid, p_site uuid) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select case
    when not app.module_enabled((select company_id from public.sites where id = p_site), 'attendance') then true
    else exists (select 1 from public.attendance a
                 where a.user_id = p_user and a.site_id = p_site and a.check_out_at is null and a.review <> 'rejected'
                   and a.check_in_at > now() - interval '16 hours')
  end
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- المراجعة والتصحيح
-- ═══════════════════════════════════════════════════════════════════════════

create function public.attendance_review(p_attendance uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.attendance;
begin
  select * into v from public.attendance where id = p_attendance and company_id = app.current_company_id() for update;
  if v.id is null or not app.has_site_permission('attendance.manage', v.site_id) or v.user_id = auth.uid() then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not p_approve and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  update public.attendance set review = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(btrim(p_note), '')
  where id = v.id;
  perform app.append_audit(v.company_id, auth.uid(), 'attendance_review', 'attendance', v.id::text, null, jsonb_build_object('approve', p_approve, 'note', p_note));
end;
$fn$;

create function public.attendance_request(p_kind text, p_check_in_at timestamptz default null, p_check_out_at timestamptz default null,
  p_attendance uuid default null, p_reason text default null) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_site uuid;
  v_id uuid;
begin
  select m.site_id into v_site from public.memberships m
  where m.user_id = auth.uid() and m.company_id = v_company and m.active
  order by (m.id::text = coalesce(auth.jwt() ->> 'membership_id', '')) desc, m.created_at limit 1;
  if v_site is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  if coalesce(p_check_in_at, p_check_out_at) > now() or coalesce(p_check_in_at, p_check_out_at) < now() - interval '7 days' then
    raise exception 'invalid_time' using errcode = 'check_violation';
  end if;
  if p_kind = 'missed_check_out' and not exists (
    select 1 from public.attendance where id = p_attendance and user_id = auth.uid() and check_in_at < p_check_out_at) then
    raise exception 'invalid_time' using errcode = 'check_violation';
  end if;
  insert into public.attendance_requests (company_id, site_id, user_id, kind, attendance_id, check_in_at, check_out_at, reason)
  values (v_company, v_site, auth.uid(), p_kind, case when p_kind = 'missed_check_out' then p_attendance end,
    p_check_in_at, p_check_out_at, btrim(p_reason))
  returning id into v_id;
  perform app.notify_permission(v_company, v_site, 'attendance.manage', 'attendance_request', null,
    jsonb_build_object('request', v_id, 'kind', p_kind, 'name', (select full_name from public.profiles where id = auth.uid())));
  return v_id;
end;
$fn$;

create function public.attendance_decide(p_request uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  r public.attendance_requests;
  v_site public.sites;
  v_att uuid;
  v_shift record;
  v_cfg jsonb;
begin
  select * into r from public.attendance_requests where id = p_request and company_id = app.current_company_id() for update;
  if r.id is null or r.status <> 'pending' or not app.has_site_permission('attendance.manage', r.site_id) or r.user_id = auth.uid() then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not p_approve and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  if p_approve then
    select * into v_site from public.sites where id = r.site_id;
    select attendance into v_cfg from public.company_settings where company_id = r.company_id;
    if r.kind = 'missed_check_in' then
      select * into v_shift from app.current_shift(r.user_id, r.site_id, r.check_in_at);
      insert into public.attendance (company_id, site_id, user_id, check_in_at, check_in_lat, check_in_lng, check_in_distance_m,
        check_out_at, shift_id, late_minutes, source, review, reviewed_by, reviewed_at)
      values (r.company_id, r.site_id, r.user_id, r.check_in_at, coalesce(v_site.lat, 0), coalesce(v_site.lng, 0), 0,
        r.check_out_at, v_shift.shift_id,
        case when v_shift.shift_id is not null then greatest(0, floor(extract(epoch from (r.check_in_at - v_shift.starts_at)) / 60)::integer
                                                           - coalesce((v_cfg ->> 'grace_minutes')::integer, 5)) else 0 end,
        'correction', 'approved', auth.uid(), now())
      returning id into v_att;
    else
      update public.attendance set check_out_at = r.check_out_at where id = r.attendance_id and check_out_at is null;
      v_att := r.attendance_id;
    end if;
  end if;
  update public.attendance_requests set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(p_note), ''), attendance_id = coalesce(v_att, attendance_id)
  where id = r.id;
  perform app.append_audit(r.company_id, auth.uid(), 'attendance_decide', 'attendance_requests', r.id::text, null, jsonb_build_object('approve', p_approve, 'note', p_note));
  insert into public.notifications (company_id, user_id, site_id, kind, data)
  values (r.company_id, r.user_id, r.site_id, 'attendance_decided', jsonb_build_object('request', r.id, 'approved', p_approve, 'kind', r.kind));
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الغياب: مناوبة بدأت ومرّت المهلة + 15 دقيقة بلا دخول ⇒ يُبلَّغ مراجعو الحضور مرة لكل مناوبة
-- ═══════════════════════════════════════════════════════════════════════════

create function app.scan_absences() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  x record;
  n integer := 0;
begin
  for x in
    with tz as (select c.id as company_id, coalesce(c.timezone, 'Asia/Riyadh') as tz from public.companies c)
    select sh.id as shift_id, sh.company_id, sh.site_id, sh.name, sm.user_id,
      ((now() at time zone tz.tz)::date + sh.starts) at time zone tz.tz as starts_at,
      coalesce((cs.attendance ->> 'grace_minutes')::integer, 5) as grace
    from public.shifts sh
    join tz on tz.company_id = sh.company_id
    join public.company_settings cs on cs.company_id = sh.company_id
    join public.shift_members sm on sm.shift_id = sh.id
    join public.sites s on s.id = sh.site_id
    where sh.active and app.module_enabled(sh.company_id, 'attendance')
      and extract(dow from now() at time zone tz.tz)::smallint = any (sh.days)
      and (s.active_to is null or (now() at time zone tz.tz)::date <= s.active_to)
      and (s.active_from is null or (now() at time zone tz.tz)::date >= s.active_from)
  loop
    if now() >= x.starts_at + make_interval(mins => x.grace + 15) and now() < x.starts_at + interval '4 hours'
       and not exists (select 1 from public.attendance a where a.user_id = x.user_id and a.check_in_at >= x.starts_at - interval '2 hours')
       and not exists (select 1 from public.notifications nt where nt.kind = 'absent' and nt.company_id = x.company_id
                       and nt.data ->> 'user' = x.user_id::text and (nt.data ->> 'starts_at')::timestamptz = x.starts_at) then
      perform app.notify_permission(x.company_id, x.site_id, 'attendance.manage', 'absent', null,
        jsonb_build_object('user', x.user_id, 'name', (select full_name from public.profiles where id = x.user_id),
                           'shift', x.name, 'starts_at', x.starts_at));
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$fn$;

-- حضور العرض: كل شخص يصل في دقيقة ثابتة (0–14) بعد بداية مناوبته، فيظهر التأخير بعد السماح كما في الواقع،
-- ويُسجَّل انصرافه عند نهاية المناوبة. (الغياب يُرصد بعد السماح + 15 فلا يُطلق في العرض)
create or replace function app.refresh_demo_presence() returns integer
language sql security definer set search_path = ''
as $fn$
  with closed as (
    update public.attendance a set check_out_at = a.check_in_at + (sh.ends - sh.starts)
    from public.shifts sh
    where a.shift_id = sh.id and a.simulated and a.check_out_at is null and sh.ends > sh.starts
      and now() >= a.check_in_at + (sh.ends - sh.starts)
      and exists (select 1 from public.companies c where c.id = a.company_id and c.is_demo)
    returning 1
  ),
  due as (
    select distinct on (sm.user_id) sh.id as shift_id, sh.company_id, sh.site_id, sm.user_id, s.lat, s.lng,
      ((now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::date + sh.starts) at time zone coalesce(c.timezone, 'Asia/Riyadh') as shift_start,
      abs(hashtext(sm.user_id::text || (now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::date::text)) % 15 as arrive,
      coalesce((cs.attendance ->> 'grace_minutes')::integer, 5) as grace
    from public.shifts sh
    join public.companies c on c.id = sh.company_id and c.is_demo
    left join public.company_settings cs on cs.company_id = sh.company_id
    join public.shift_members sm on sm.shift_id = sh.id
    join public.sites s on s.id = sh.site_id and s.lat is not null and s.lng is not null
    where sh.active
      and extract(dow from now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::smallint = any (sh.days)
      and (now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::time >= sh.starts
      and (sh.ends < sh.starts or (now() at time zone coalesce(c.timezone, 'Asia/Riyadh'))::time < sh.ends)
    order by sm.user_id, sh.starts
  ),
  ins as (
    insert into public.attendance (company_id, site_id, user_id, shift_id, check_in_at, check_in_lat, check_in_lng,
                                   check_in_accuracy_m, check_in_distance_m, simulated, late_minutes)
    select d.company_id, d.site_id, d.user_id, d.shift_id, d.shift_start + make_interval(mins => d.arrive), d.lat, d.lng,
           8, 0, true, greatest(0, d.arrive - d.grace)
    from due d
    where now() >= d.shift_start + make_interval(mins => d.arrive)
      and not exists (select 1 from public.attendance a where a.user_id = d.user_id and a.check_in_at >= d.shift_start - interval '2 hours')
      and not exists (select 1 from public.attendance a where a.user_id = d.user_id and a.check_out_at is null)
    returning 1
  )
  select (select count(*)::integer from ins) + 0 * (select count(*) from closed)
$fn$;

create or replace function app.scheduler_tick() returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_generated integer;
  v_turned integer;
  v_bound integer;
  v_prechecks integer;
  v_escalated integer;
  v_absent integer;
begin
  update public.attendance set check_out_at = check_in_at + interval '16 hours'
  where check_out_at is null and check_in_at <= now() - interval '16 hours';
  perform app.refresh_demo_presence();
  v_generated := app.generate_schedules();
  v_turned := app.enqueue_day_turn();
  perform app.process_readiness_jobs();
  v_bound := app.bind_shift_tasks();
  v_prechecks := app.run_prechecks();
  v_escalated := app.scan_escalations();
  v_absent := app.scan_absences();
  return jsonb_build_object('generated', v_generated, 'day_turn', v_turned, 'bound', v_bound,
    'prechecks', v_prechecks, 'escalated', v_escalated, 'absent', v_absent);
end;
$fn$;

-- إشعارات الحضور تصل الجوال (فئة الحضور)
create or replace function app.notification_to_push() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.queue_push(new.company_id, new.user_id,
    case new.kind when 'escalation' then 'escalation' when 'precheck' then 'precheck'
                  when 'attendance_review' then 'attendance' when 'attendance_request' then 'attendance'
                  when 'attendance_decided' then 'attendance' when 'absent' then 'attendance'
                  else 'schedule' end,
    new.kind, new.data,
    case when new.kind = 'precheck' then '/m/requests'
         when new.kind in ('attendance_review', 'attendance_request', 'absent') then '/console/attendance'
         when new.kind = 'attendance_decided' then '/m/attendance'
         when new.task_id is not null then '/m/tasks/' || new.task_id
         else '/m' end,
    new.kind || ':' || coalesce(new.task_id::text, new.id::text),
    new.kind in ('escalation', 'nobody_on_shift'));
  return null;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- العرض اليومي: من عليه مناوبة اليوم أو حضر، بدخوله وخروجه وتأخيره وعلاماته وطلباته
-- ═══════════════════════════════════════════════════════════════════════════

create function public.attendance_day(p_site uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_tz text;
  v_cfg jsonb;
begin
  if v_company is null or not exists (select 1 from public.sites where id = p_site and company_id = v_company)
     or not app.has_site_permission('attendance.view', p_site) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(timezone, 'Asia/Riyadh') into v_tz from public.companies where id = v_company;
  select attendance into v_cfg from public.company_settings where company_id = v_company;
  return jsonb_build_object(
    'day', p_day,
    'grace_minutes', coalesce((v_cfg ->> 'grace_minutes')::integer, 5),
    'people', coalesce((
      with shift_people as (
        select sm.user_id, sh.id as shift_id, sh.name,
          (p_day + sh.starts) at time zone v_tz as starts_at,
          (p_day + sh.ends + case when sh.ends <= sh.starts then interval '1 day' else interval '0' end) at time zone v_tz as ends_at
        from public.shifts sh join public.shift_members sm on sm.shift_id = sh.id
        where sh.site_id = p_site and sh.active and extract(dow from p_day)::smallint = any (sh.days)
      ),
      day_records as (
        select a.* from public.attendance a
        where a.site_id = p_site and (a.check_in_at at time zone v_tz)::date = p_day
      ),
      everyone as (
        select user_id from shift_people union select user_id from day_records
      )
      select jsonb_agg(jsonb_build_object(
        'user_id', e.user_id,
        'name', p.full_name,
        'shifts', coalesce((select jsonb_agg(jsonb_build_object('id', sp.shift_id, 'name', sp.name, 'starts_at', sp.starts_at, 'ends_at', sp.ends_at) order by sp.starts_at)
                            from shift_people sp where sp.user_id = e.user_id), '[]'),
        'records', coalesce((select jsonb_agg(jsonb_build_object(
                               'id', d.id, 'check_in_at', d.check_in_at, 'check_out_at', d.check_out_at, 'late_minutes', d.late_minutes,
                               'early_minutes', d.early_minutes, 'flags', d.flags, 'review', d.review, 'review_note', d.review_note,
                               'distance_m', d.check_in_distance_m, 'accuracy_m', d.check_in_accuracy_m, 'selfie_path', d.selfie_path,
                               'source', d.source, 'simulated', d.simulated) order by d.check_in_at)
                             from day_records d where d.user_id = e.user_id), '[]'),
        'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'check_in_at', r.check_in_at,
                               'check_out_at', r.check_out_at, 'reason', r.reason, 'status', r.status, 'created_at', r.created_at))
                              from public.attendance_requests r
                              where r.user_id = e.user_id and r.site_id = p_site
                                and (r.status = 'pending' or (coalesce(r.check_in_at, r.check_out_at) at time zone v_tz)::date = p_day)), '[]')
      ) order by p.full_name ->> 'ar')
      from everyone e join public.profiles p on p.id = e.user_id
    ), '[]'));
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الأمان
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.attendance_requests enable row level security;
create policy attendance_requests_select on public.attendance_requests for select to authenticated
  using (company_id = app.current_company_id() and (user_id = auth.uid() or app.has_permission('attendance.view')));
revoke insert, update, delete, truncate on public.attendance_requests from authenticated;

-- سيلفي الحضور: مخزن خاص، مجلد لكل شركة ثم شخص؛ يرفع صاحبه، ويقرؤه هو ومن يرى الحضور
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attendance-photos', 'attendance-photos', false, 3145728, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;
create policy attendance_photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'attendance-photos'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and (storage.foldername(name))[2] = auth.uid()::text);
create policy attendance_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'attendance-photos'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and ((storage.foldername(name))[2] = auth.uid()::text or app.has_permission('attendance.view')));

-- إعدادات الحضور يكتبها settings.manage (سياسة company_settings القائمة)؛ والمعامل الجديد ضمنها
alter publication supabase_realtime add table public.attendance_requests;
