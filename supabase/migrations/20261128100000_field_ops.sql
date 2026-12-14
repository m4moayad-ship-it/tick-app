-- التشغيل الميداني والشفتات والخريطة.
-- 1) نقاط العمل والتوزيع اليومي ("مكانك اليوم").
-- 2) الحالة بضغطة (سجل إضافة فقط) وعدّاد الاستراحة وتنبيه التجاوز، ولوحة المشرف الحية.
-- 3) سد النقص: تنبيه النقطة الفارغة، طلب تغطية يقبله الموظف، أو احتياطي ومؤقت.
-- 4) تسليم الشفت بتأكيد "استلمت".
-- 5) طلبات الإجازة والاستئذان وتبديل الشفت بموافقة المشرف.
-- 6) الجهاز المشترك (كشك): رمز الجهاز ورموز الموظفين مشفّرة، بحد للمحاولات، ودواله للخادم فقط.
-- 7) الخريطة: حدود الموقع والنقاط ومن فيها وأماكن الحضور والانصراف — وقت التسجيل فقط.
-- كل ما سبق يتبع وحدة "الشفتات والاستراحات"، والحضور في الكشك وطبقته في الخريطة تتبع وحدة "الحضور".

-- ═══════════════════════════════════════════════════════════════════════════
-- 0) الصلاحية والإعدادات والتنبيهات
-- ═══════════════════════════════════════════════════════════════════════════

insert into public.permissions (key, label) values
  ('field.manage', '{"ar": "إدارة التشغيل الميداني", "en": "Manage field operations"}')
on conflict do nothing;
insert into public.role_permissions (company_id, role_id, permission_key)
select r.company_id, r.id, 'field.manage' from public.roles r
where r.key in ('owner', 'branch_manager', 'supervisor')
on conflict do nothing;

-- المالك ومدير الفرع يأخذان كل الصلاحيات عند التجهيز؛ المشرف يأخذ هذه هنا
create function app.roles_default_field() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  if new.key = 'supervisor' and new.is_system then
    insert into public.role_permissions (company_id, role_id, permission_key)
    values (new.company_id, new.id, 'field.manage') on conflict do nothing;
  end if;
  return null;
end;
$fn$;
create trigger roles_default_field after insert on public.roles
for each row execute function app.roles_default_field();

-- مدة الاستراحة للشركة (5–240 دقيقة)
alter table public.company_settings
  add column field jsonb not null default '{"break_minutes": 60}'
    check (jsonb_typeof(field) = 'object'
           and coalesce((field ->> 'break_minutes')::integer, 60) between 5 and 240);

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'escalation', 'precheck', 'schedule_failed', 'nobody_on_shift',
  'attendance_review', 'attendance_request', 'attendance_decided', 'absent', 'join_request', 'role_changed',
  'break_over', 'point_empty', 'cover_request', 'cover_answered', 'handover', 'field_request', 'field_request_decided',
  'swap_request'));

-- الحضور من الجهاز المشترك
alter table public.attendance drop constraint attendance_source_check;
alter table public.attendance add constraint attendance_source_check check (source in ('device', 'correction', 'kiosk'));

alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('insert', 'update', 'delete', 'sign_in', 'override', 'custom', 'attendance_review', 'attendance_decide',
                    'account_deleted', 'platform_access', 'team', 'field'));

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) الجداول
-- ═══════════════════════════════════════════════════════════════════════════

create table public.work_points (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  site_id uuid not null,
  name public.i18n_text not null,
  -- أقل عدد يغطي النقطة
  min_staff smallint not null default 1 check (min_staff between 1 and 50),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  position integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((lat is null) = (lng is null)),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade
);
create index work_points_site_idx on public.work_points (site_id, position);

create table public.point_assignments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  site_id uuid not null,
  point_id uuid not null,
  day date not null,
  -- فارغ = طوال اليوم
  shift_id uuid,
  -- المؤقت بلا حساب: اسم فقط
  user_id uuid references public.profiles on delete cascade,
  temp_name text check (temp_name is null or length(btrim(temp_name)) between 2 and 80),
  kind text not null default 'regular' check (kind in ('regular', 'cover', 'reserve', 'temp')),
  created_by uuid,
  created_at timestamptz not null default now(),
  check ((user_id is null) = (kind = 'temp' and temp_name is not null)),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  foreign key (company_id, point_id) references public.work_points (company_id, id) on delete cascade,
  foreign key (company_id, shift_id) references public.shifts (company_id, id) on delete cascade
);
-- الشخص في نقطة واحدة لكل مناوبة في اليوم
create unique index point_assignments_person on public.point_assignments (day, user_id, shift_id) nulls not distinct
  where user_id is not null;
create index point_assignments_day_idx on public.point_assignments (site_id, day);
create index point_assignments_user_idx on public.point_assignments (user_id, day);

-- الحالة بضغطة: سجل إضافة فقط، والحالي = آخر حدث
create table public.staff_status (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  site_id uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  status text not null check (status in ('on_duty', 'break', 'off_site', 'back')),
  source text not null default 'device' check (source in ('device', 'kiosk')),
  -- وقت الضغطة نفسها (لا وقت بداية المعاملة)
  at timestamptz not null default clock_timestamp(),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade
);
create index staff_status_user_idx on public.staff_status (user_id, at desc);
create index staff_status_site_idx on public.staff_status (site_id, at desc);

create function app.staff_status_immutable() returns trigger
language plpgsql set search_path = ''
as $fn$
begin
  raise exception 'staff_status is append-only' using errcode = 'insufficient_privilege';
end;
$fn$;
create trigger staff_status_no_update before update or delete on public.staff_status
for each row execute function app.staff_status_immutable();
create trigger staff_status_no_truncate before truncate on public.staff_status
for each statement execute function app.staff_status_immutable();

create table public.cover_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  site_id uuid not null,
  point_id uuid not null,
  day date not null,
  shift_id uuid,
  user_id uuid not null references public.profiles on delete cascade,
  note text check (note is null or length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  requested_by uuid not null,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  foreign key (company_id, point_id) references public.work_points (company_id, id) on delete cascade,
  foreign key (company_id, shift_id) references public.shifts (company_id, id) on delete cascade
);
create index cover_requests_user_idx on public.cover_requests (user_id, status);
create index cover_requests_site_idx on public.cover_requests (site_id, day);

create table public.shift_handovers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  site_id uuid not null,
  point_id uuid not null,
  day date not null,
  from_user uuid not null references public.profiles on delete cascade,
  pending text not null default '' check (length(pending) <= 1000),
  issues text not null default '' check (length(issues) <= 1000),
  received_by uuid references public.profiles on delete set null,
  received_at timestamptz,
  created_at timestamptz not null default now(),
  check (length(btrim(pending)) + length(btrim(issues)) > 0),
  check ((received_by is null) = (received_at is null)),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  foreign key (company_id, point_id) references public.work_points (company_id, id) on delete cascade
);
create index shift_handovers_point_idx on public.shift_handovers (point_id, created_at desc);

create table public.staff_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  site_id uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('leave', 'permission', 'swap')),
  from_day date not null,
  to_day date not null,
  -- الاستئذان: من ساعة إلى ساعة في يوم واحد
  from_time time,
  to_time time,
  swap_with uuid references public.profiles on delete cascade,
  reason text not null check (length(btrim(reason)) between 3 and 500),
  status text not null default 'pending' check (status in ('pending_peer', 'pending', 'approved', 'rejected', 'cancelled')),
  peer_answered_at timestamptz,
  decided_by uuid,
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  check (to_day >= from_day and to_day - from_day <= 60),
  check (kind <> 'permission' or (from_day = to_day and from_time is not null and to_time is not null and to_time > from_time)),
  check (kind = 'permission' or (from_time is null and to_time is null)),
  check (kind <> 'swap' or (swap_with is not null and from_day = to_day and swap_with <> user_id)),
  check (kind = 'swap' or swap_with is null),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade
);
create index staff_requests_user_idx on public.staff_requests (user_id, created_at desc);
create index staff_requests_site_idx on public.staff_requests (site_id, status);

-- الجهاز المشترك: بصمة رمزه فقط (العمود لا يقرؤه أي عميل)
create table public.kiosks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  site_id uuid not null,
  name text not null check (length(btrim(name)) between 2 and 60),
  token_hash text not null unique,
  -- مكان الجهاز الثابت: الحضور منه يُسجَّل به
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  created_by uuid,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  -- حد المحاولات على مستوى الجهاز
  fail_window_at timestamptz,
  fail_count integer not null default 0,
  locked_until timestamptz,
  check ((lat is null) = (lng is null)),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade
);

-- رموز الموظفين وجلسات الكشك: داخلية (لا تصلها واجهة البيانات)
create table app.member_pins (
  company_id uuid not null references public.companies on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  pin_hash text not null,
  fail_count integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

create table app.kiosk_sessions (
  token_hash text primary key,
  company_id uuid not null references public.companies on delete cascade,
  kiosk_id uuid not null references public.kiosks on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  expires_at timestamptz not null
);
create index kiosk_sessions_expiry_idx on app.kiosk_sessions (expires_at);

-- تنبيهات أُرسلت (لا تتكرر)
create table app.field_alerts (
  kind text not null,
  ref text not null,
  created_at timestamptz not null default now(),
  primary key (kind, ref)
);

revoke all on app.member_pins, app.kiosk_sessions, app.field_alerts from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) الأمان
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.work_points enable row level security;
alter table public.point_assignments enable row level security;
alter table public.staff_status enable row level security;
alter table public.cover_requests enable row level security;
alter table public.shift_handovers enable row level security;
alter table public.staff_requests enable row level security;
alter table public.kiosks enable row level security;

-- النقاط والتوزيع والتسليم: يقرؤها أعضاء الشركة والوحدة مفعّلة، والكتابة عبر الدوال فقط
create policy work_points_select on public.work_points for select to authenticated
  using (company_id = app.current_company_id() and app.module_enabled(company_id, 'shifts'));
create policy point_assignments_select on public.point_assignments for select to authenticated
  using (company_id = app.current_company_id() and app.module_enabled(company_id, 'shifts'));
create policy shift_handovers_select on public.shift_handovers for select to authenticated
  using (company_id = app.current_company_id() and app.module_enabled(company_id, 'shifts'));
-- الحالة والطلبات وطلبات التغطية: صاحبها، أو من يدير التشغيل الميداني
create policy staff_status_select on public.staff_status for select to authenticated
  using (company_id = app.current_company_id() and app.module_enabled(company_id, 'shifts')
         and (user_id = auth.uid() or app.has_permission('field.manage')));
create policy cover_requests_select on public.cover_requests for select to authenticated
  using (company_id = app.current_company_id() and app.module_enabled(company_id, 'shifts')
         and (user_id = auth.uid() or app.has_permission('field.manage')));
create policy staff_requests_select on public.staff_requests for select to authenticated
  using (company_id = app.current_company_id() and app.module_enabled(company_id, 'shifts')
         and (user_id = auth.uid() or swap_with = auth.uid() or app.has_permission('field.manage')));
-- الأجهزة: يراها من يديرها، بلا عمود البصمة
create policy kiosks_select on public.kiosks for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('field.manage'));

revoke insert, update, delete, truncate on public.work_points, public.point_assignments, public.staff_status,
  public.cover_requests, public.shift_handovers, public.staff_requests, public.kiosks from authenticated, anon;
revoke truncate on public.staff_status from service_role;
revoke select on public.kiosks from authenticated, anon;
grant select (id, company_id, site_id, name, lat, lng, created_at, last_seen_at, revoked_at, locked_until)
  on public.kiosks to authenticated;

do $do$
declare t text;
begin
  foreach t in array array['work_points', 'point_assignments', 'cover_requests', 'shift_handovers', 'staff_requests', 'kiosks']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function app.audit_row()', t, t);
  end loop;
end $do$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) أدوات مشتركة (مرآتها packages/domain/src/field.ts)
-- ═══════════════════════════════════════════════════════════════════════════

-- يرفض إن لم يملك صلاحية إدارة التشغيل الميداني في الموقع (والوحدة مفعّلة)
create function app.field_guard(p_site uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
begin
  perform app.module_guard('shifts');
  if v_company is null or p_site is null
     or not exists (select 1 from public.sites where id = p_site and company_id = v_company)
     or not (app.has_permission('field.manage', p_site) or app.is_owner_member()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return v_company;
end;
$fn$;

-- موقع العضو النشط في الشركة الحالية (العضوية في الرمز أولاً)
create function app.my_site() returns uuid
language sql stable security definer set search_path = ''
as $fn$
  select m.site_id from public.memberships m
  where m.user_id = auth.uid() and m.company_id = app.current_company_id() and m.active
  order by (m.id::text = coalesce(auth.jwt() ->> 'membership_id', '')) desc, m.created_at
  limit 1
$fn$;

create function app.break_minutes(p_company uuid) returns integer
language sql stable security definer set search_path = ''
as $fn$
  select coalesce((select (field ->> 'break_minutes')::integer from public.company_settings where company_id = p_company), 60)
$fn$;

-- نافذة المناوبة في يوم معيّن (الليلية تمتد لليوم التالي)
create function app.shift_window(p_shift uuid, p_day date, out starts_at timestamptz, out ends_at timestamptz)
language sql stable security definer set search_path = ''
as $fn$
  select (p_day + sh.starts) at time zone c.timezone,
         (p_day + sh.ends + case when sh.ends <= sh.starts then interval '1 day' else interval '0' end) at time zone c.timezone
  from public.shifts sh join public.companies c on c.id = sh.company_id
  where sh.id = p_shift
$fn$;

-- التوزيع فعّال الآن: بلا مناوبة (طوال اليوم) أو داخل نافذتها
create function app.assignment_active(p_shift uuid, p_day date, p_at timestamptz) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select p_shift is null or exists (select 1 from app.shift_window(p_shift, p_day) w where p_at >= w.starts_at and p_at < w.ends_at)
$fn$;

-- حالة الشخص الآن من آخر حدث خلال 16 ساعة ومن الحضور:
-- none (لم يبدأ)، on_duty، break، off_site، left (انصرف)
create function app.staff_state(p_user uuid, p_company uuid, out state text, out since timestamptz, out checked_in boolean)
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_ev public.staff_status;
  v_att public.attendance;
  v_att_on boolean := app.module_enabled(p_company, 'attendance');
begin
  select * into v_ev from public.staff_status
  where user_id = p_user and company_id = p_company and at > now() - interval '16 hours'
  order by at desc limit 1;
  select * into v_att from public.attendance
  where user_id = p_user and company_id = p_company and review <> 'rejected'
    and coalesce(check_out_at, check_in_at) > now() - interval '16 hours'
  order by check_in_at desc limit 1;
  checked_in := v_att.id is not null and v_att.check_out_at is null;
  -- انصرف بعد آخر حدث
  if v_att_on and v_att.id is not null and v_att.check_out_at is not null
     and (v_ev.id is null or v_att.check_out_at >= v_ev.at) then
    state := 'left';
    since := v_att.check_out_at;
  elsif v_ev.id is not null then
    state := case v_ev.status when 'back' then 'on_duty' else v_ev.status end;
    since := v_ev.at;
  elsif checked_in then
    state := 'on_duty';
    since := v_att.check_in_at;
  else
    state := 'none';
    since := null;
  end if;
end;
$fn$;

-- الانتقالات المسموحة (مرآة nextStatuses)
create function app.status_allowed(p_state text, p_status text) returns boolean
language sql immutable set search_path = ''
as $fn$
  select case p_state
    when 'none' then p_status = 'on_duty'
    when 'left' then p_status = 'on_duty'
    when 'on_duty' then p_status in ('break', 'off_site')
    when 'break' then p_status = 'back'
    when 'off_site' then p_status = 'back'
    else false
  end
$fn$;

-- رمز من 4 أرقام، ليس مكرراً ولا متسلسلاً (مرآة pinProblem)
create function app.pin_weak(p_pin text) returns boolean
language sql immutable set search_path = ''
as $fn$
  select p_pin is null or p_pin !~ '^[0-9]{4}$'
    or p_pin ~ '^(.)\1{3}$'
    or position(p_pin in '0123456789') > 0
    or position(p_pin in '9876543210') > 0
$fn$;

-- يسجّل الحالة (من الجوال أو الكشك) بعد فحص الانتقال
create function app.status_record(p_company uuid, p_site uuid, p_user uuid, p_status text, p_source text) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_state record;
begin
  if not app.module_enabled(p_company, 'shifts') then
    raise exception 'module_disabled' using errcode = 'object_not_in_prerequisite_state', hint = 'shifts';
  end if;
  if p_status not in ('on_duty', 'break', 'off_site', 'back') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  -- قفل على الشخص: ضغطتان متتاليتان لا تتجاوزان الفحص
  perform pg_advisory_xact_lock(hashtextextended('staff_status:' || p_user::text, 0));
  select * into v_state from app.staff_state(p_user, p_company);
  -- الحضور مفعّل: البدء يحتاج تسجيل حضور مفتوح
  if p_status = 'on_duty' and app.module_enabled(p_company, 'attendance') and not v_state.checked_in then
    raise exception 'not_checked_in' using errcode = 'check_violation';
  end if;
  if not app.status_allowed(v_state.state, p_status) then
    raise exception 'invalid_transition' using errcode = 'check_violation', hint = v_state.state;
  end if;
  insert into public.staff_status (company_id, site_id, user_id, status, source)
  values (p_company, p_site, p_user, p_status, p_source);
  return jsonb_build_object('state', case p_status when 'back' then 'on_duty' else p_status end, 'since', clock_timestamp());
end;
$fn$;

-- اسم الشخص للتنبيهات
create function app.person_name(p_user uuid) returns jsonb
language sql stable security definer set search_path = ''
as $fn$
  select full_name from public.profiles where id = p_user
$fn$;

-- إشعار لشخص واحد
create function app.notify_user(p_company uuid, p_user uuid, p_site uuid, p_kind text, p_data jsonb) returns void
language sql security definer set search_path = ''
as $fn$
  insert into public.notifications (company_id, user_id, site_id, kind, data)
  values (p_company, p_user, p_site, p_kind, coalesce(p_data, '{}'))
$fn$;

-- في إجازة أو استئذان معتمد ذلك اليوم؟
create function app.on_leave(p_user uuid, p_day date) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select exists (select 1 from public.staff_requests r
                 where r.user_id = p_user and r.kind = 'leave' and r.status = 'approved' and p_day between r.from_day and r.to_day)
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4) النقاط والتوزيع
-- ═══════════════════════════════════════════════════════════════════════════

create function public.field_settings_set(p_break_minutes integer) returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('shifts');
  if app.current_company_id() is null or not app.has_permission('settings.manage') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_break_minutes is null or p_break_minutes not between 5 and 240 then
    raise exception 'invalid_break' using errcode = '22023';
  end if;
  update public.company_settings set field = field || jsonb_build_object('break_minutes', p_break_minutes), updated_at = now()
  where company_id = app.current_company_id();
end;
$fn$;

create function public.point_save(p_id uuid, p_site uuid, p_name jsonb, p_min_staff integer default 1,
  p_lat double precision default null, p_lng double precision default null) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid;
  v_id uuid;
begin
  if p_id is not null then
    select site_id into p_site from public.work_points where id = p_id and company_id = app.current_company_id();
    if p_site is null then
      raise exception 'not allowed' using errcode = 'insufficient_privilege';
    end if;
  end if;
  v_company := app.field_guard(p_site);
  if p_name is null or jsonb_typeof(p_name) <> 'object' or length(btrim(coalesce(p_name ->> 'ar', p_name ->> 'en', ''))) < 1 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if (p_lat is null) <> (p_lng is null) then
    raise exception 'invalid_location' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.work_points (company_id, site_id, name, min_staff, lat, lng, position)
    values (v_company, p_site, p_name, coalesce(p_min_staff, 1), p_lat, p_lng,
            coalesce((select max(position) + 1 from public.work_points where site_id = p_site), 0))
    returning id into v_id;
  else
    update public.work_points set name = p_name, min_staff = coalesce(p_min_staff, 1), lat = p_lat, lng = p_lng
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end;
$fn$;

create function public.point_archive(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_site uuid;
begin
  select site_id into v_site from public.work_points where id = p_id and company_id = app.current_company_id();
  perform app.field_guard(v_site);
  update public.work_points set active = false where id = p_id;
  -- لا توزيع قادم على نقطة مؤرشفة
  delete from public.point_assignments where point_id = p_id and day >= app.company_today(app.current_company_id());
end;
$fn$;

create function public.field_assign(p_point uuid, p_day date, p_user uuid default null, p_shift uuid default null,
  p_kind text default 'regular', p_temp_name text default null) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_point public.work_points;
  v_company uuid;
  v_id uuid;
begin
  select * into v_point from public.work_points where id = p_point and company_id = app.current_company_id() and active;
  v_company := app.field_guard(v_point.site_id);
  if p_day is null or p_day < app.company_today(v_company) - 1 or p_day > app.company_today(v_company) + 60 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  if p_kind not in ('regular', 'cover', 'reserve', 'temp') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_shift is not null and not exists (select 1 from public.shifts where id = p_shift and site_id = v_point.site_id and active) then
    raise exception 'invalid_shift' using errcode = '22023';
  end if;
  if p_kind = 'temp' then
    if p_temp_name is null or length(btrim(p_temp_name)) < 2 then
      raise exception 'invalid_name' using errcode = '22023';
    end if;
    p_user := null;
  else
    p_temp_name := null;
    if p_user is null or not exists (select 1 from public.memberships m
                                     where m.user_id = p_user and m.company_id = v_company and m.active) then
      raise exception 'assignee_not_member' using errcode = 'check_violation';
    end if;
    if app.on_leave(p_user, p_day) then
      raise exception 'on_leave' using errcode = 'check_violation';
    end if;
  end if;
  begin
    insert into public.point_assignments (company_id, site_id, point_id, day, shift_id, user_id, temp_name, kind, created_by)
    values (v_company, v_point.site_id, p_point, p_day, p_shift, p_user, btrim(p_temp_name), p_kind, auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'already_assigned' using errcode = 'unique_violation';
  end;
  return v_id;
end;
$fn$;

create function public.field_unassign(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_site uuid;
begin
  select site_id into v_site from public.point_assignments where id = p_id and company_id = app.current_company_id();
  perform app.field_guard(v_site);
  delete from public.point_assignments where id = p_id;
end;
$fn$;

-- نسخ توزيع يوم ليوم آخر (العادي والاحتياطي فقط؛ من في إجازة يُتخطّى)
create function public.field_copy_day(p_site uuid, p_from date, p_to date) returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.field_guard(p_site);
  n integer;
begin
  if p_from is null or p_to is null or p_from = p_to or p_to < app.company_today(v_company) then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  insert into public.point_assignments (company_id, site_id, point_id, day, shift_id, user_id, temp_name, kind, created_by)
  select a.company_id, a.site_id, a.point_id, p_to, a.shift_id, a.user_id, null, a.kind, auth.uid()
  from public.point_assignments a join public.work_points p on p.id = a.point_id and p.active
  where a.site_id = p_site and a.day = p_from and a.kind in ('regular', 'reserve') and a.user_id is not null
    and not app.on_leave(a.user_id, p_to)
    and exists (select 1 from public.memberships m where m.user_id = a.user_id and m.company_id = v_company and m.active)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5) الحالة بضغطة
-- ═══════════════════════════════════════════════════════════════════════════

create function public.field_status_set(p_status text) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_site uuid := app.my_site();
begin
  perform app.module_guard('shifts');
  if v_company is null or v_site is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return app.status_record(v_company, v_site, auth.uid(), p_status, 'device');
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6) اللوحة الحية ومكانك اليوم
-- ═══════════════════════════════════════════════════════════════════════════

-- الأشخاص في نقطة اليوم بحالاتهم الآن
create function app.point_people(p_point uuid, p_day date) returns jsonb
language sql stable security definer set search_path = ''
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object(
      'assignment', a.id, 'user', a.user_id, 'name', coalesce(pr.full_name, to_jsonb(a.temp_name)), 'kind', a.kind,
      'shift', case when sh.id is not null then jsonb_build_object('id', sh.id, 'name', sh.name, 'starts', sh.starts, 'ends', sh.ends) end,
      'active_now', app.assignment_active(a.shift_id, a.day, now()),
      'state', case when a.user_id is null then 'temp' else st.state end,
      'since', st.since,
      'checked_in', coalesce(st.checked_in, false),
      'overdue', st.state = 'break' and st.since + make_interval(mins => app.break_minutes(a.company_id)) < now())
    order by sh.starts nulls first, a.created_at), '[]')
  from public.point_assignments a
  left join public.profiles pr on pr.id = a.user_id
  left join public.shifts sh on sh.id = a.shift_id
  left join lateral app.staff_state(a.user_id, a.company_id) st on a.user_id is not null
  where a.point_id = p_point and a.day = p_day
$fn$;

create function public.field_board(p_site uuid, p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.field_guard(p_site);
  v_day date := coalesce(p_day, app.company_today(v_company));
  v_points jsonb;
begin
  select coalesce(jsonb_agg(x.p order by x.pos), '[]') into v_points
  from (
    select p.position as pos, jsonb_build_object('id', p.id, 'name', p.name, 'min_staff', p.min_staff, 'lat', p.lat, 'lng', p.lng,
      'people', app.point_people(p.id, v_day)) as p
    from public.work_points p where p.site_id = p_site and p.active
  ) x;
  return jsonb_build_object(
    'day', v_day,
    'now', now(),
    'today', v_day = app.company_today(v_company),
    'break_minutes', app.break_minutes(v_company),
    'attendance_on', app.module_enabled(v_company, 'attendance'),
    'points', v_points,
    'shifts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'starts', starts, 'ends', ends) order by starts), '[]')
               from public.shifts where site_id = p_site and active),
    -- أعضاء الموقع غير الموزعين اليوم (احتياطي محتمل) بحالاتهم
    'free', (select coalesce(jsonb_agg(jsonb_build_object('user', m.user_id, 'name', pr.full_name, 'role', r.key,
                'state', st.state, 'since', st.since, 'checked_in', st.checked_in, 'on_leave', app.on_leave(m.user_id, v_day),
                'overdue', st.state = 'break' and st.since + make_interval(mins => app.break_minutes(v_company)) < now())
              order by pr.full_name ->> 'ar'), '[]')
             from public.memberships m join public.profiles pr on pr.id = m.user_id join public.roles r on r.id = m.role_id
             cross join lateral app.staff_state(m.user_id, v_company) st
             where m.company_id = v_company and m.site_id = p_site and m.active and r.key in ('worker', 'supervisor', 'warehouse_keeper')
               and not exists (select 1 from public.point_assignments a where a.user_id = m.user_id and a.day = v_day)),
    'covers', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'point', c.point_id, 'user', c.user_id, 'name', pr.full_name,
                 'status', c.status, 'shift', c.shift_id, 'created_at', c.created_at) order by c.created_at desc), '[]')
               from public.cover_requests c join public.profiles pr on pr.id = c.user_id
               where c.site_id = p_site and c.day = v_day),
    'handovers', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'point', h.point_id, 'from', h.from_user, 'from_name', f.full_name,
                    'pending', h.pending, 'issues', h.issues, 'created_at', h.created_at,
                    'received_name', rv.full_name, 'received_at', h.received_at) order by h.created_at desc), '[]')
                  from public.shift_handovers h join public.profiles f on f.id = h.from_user
                  left join public.profiles rv on rv.id = h.received_by
                  where h.site_id = p_site and h.day = v_day),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'user', r.user_id, 'name', pr.full_name, 'kind', r.kind,
                   'from_day', r.from_day, 'to_day', r.to_day, 'from_time', r.from_time, 'to_time', r.to_time,
                   'swap_with', r.swap_with, 'swap_name', sw.full_name, 'reason', r.reason, 'status', r.status, 'created_at', r.created_at)
                   order by r.created_at), '[]')
                 from public.staff_requests r join public.profiles pr on pr.id = r.user_id
                 left join public.profiles sw on sw.id = r.swap_with
                 where r.site_id = p_site and r.status in ('pending', 'pending_peer')));
end;
$fn$;

-- شاشة الموظف: مكانك اليوم وحالتك والتسليم والطلبات
create function public.field_my_day() returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_site uuid := app.my_site();
  v_day date;
  v_state record;
  v_points uuid[];
begin
  perform app.module_guard('shifts');
  if v_company is null or v_site is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  v_day := app.company_today(v_company);
  select * into v_state from app.staff_state(auth.uid(), v_company);
  v_points := array(select point_id from public.point_assignments where user_id = auth.uid() and day = v_day);
  return jsonb_build_object(
    'day', v_day,
    'site', v_site,
    'now', now(),
    'break_minutes', app.break_minutes(v_company),
    'attendance_on', app.module_enabled(v_company, 'attendance'),
    'state', v_state.state,
    'since', v_state.since,
    'checked_in', v_state.checked_in,
    'overdue', v_state.state = 'break' and v_state.since + make_interval(mins => app.break_minutes(v_company)) < now(),
    'can_manage', app.has_permission('field.manage', v_site),
    'has_pin', exists (select 1 from app.member_pins where company_id = v_company and user_id = auth.uid()),
    'assignments', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind,
                      'point', jsonb_build_object('id', p.id, 'name', p.name, 'lat', p.lat, 'lng', p.lng),
                      'shift', case when sh.id is not null then jsonb_build_object('id', sh.id, 'name', sh.name, 'starts', sh.starts, 'ends', sh.ends) end,
                      'active_now', app.assignment_active(a.shift_id, a.day, now()),
                      'mates', (select coalesce(jsonb_agg(coalesce(op.full_name, to_jsonb(o.temp_name))), '[]')
                                from public.point_assignments o left join public.profiles op on op.id = o.user_id
                                where o.point_id = a.point_id and o.day = a.day and o.id <> a.id
                                  and (o.shift_id is null or a.shift_id is null or o.shift_id = a.shift_id)))
                      order by sh.starts nulls first), '[]')
                    from public.point_assignments a join public.work_points p on p.id = a.point_id
                    left join public.shifts sh on sh.id = a.shift_id
                    where a.user_id = auth.uid() and a.day = v_day),
    -- تسليم ينتظرني: في نقطتي اليوم أو أمس، ليس مني ولم يُستلم
    'handovers_in', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'point', h.point_id, 'point_name', p.name,
                       'from_name', f.full_name, 'pending', h.pending, 'issues', h.issues, 'created_at', h.created_at)
                       order by h.created_at desc), '[]')
                     from public.shift_handovers h join public.work_points p on p.id = h.point_id
                     join public.profiles f on f.id = h.from_user
                     where h.point_id = any (v_points) and h.day between v_day - 1 and v_day
                       and h.from_user <> auth.uid() and h.received_at is null),
    'handovers_out', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'point', h.point_id, 'pending', h.pending, 'issues', h.issues,
                        'created_at', h.created_at, 'received_name', rv.full_name, 'received_at', h.received_at)
                        order by h.created_at desc), '[]')
                      from public.shift_handovers h left join public.profiles rv on rv.id = h.received_by
                      where h.from_user = auth.uid() and h.day = v_day),
    'covers', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'point_name', p.name, 'day', c.day, 'note', c.note,
                 'shift', case when sh.id is not null then jsonb_build_object('name', sh.name, 'starts', sh.starts, 'ends', sh.ends) end,
                 'from_name', rq.full_name) order by c.created_at desc), '[]')
               from public.cover_requests c join public.work_points p on p.id = c.point_id
               join public.profiles rq on rq.id = c.requested_by
               left join public.shifts sh on sh.id = c.shift_id
               where c.user_id = auth.uid() and c.status = 'pending' and c.day >= v_day),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'from_day', r.from_day, 'to_day', r.to_day,
                   'from_time', r.from_time, 'to_time', r.to_time, 'swap_name', sw.full_name, 'reason', r.reason, 'status', r.status,
                   'decision_note', r.decision_note, 'created_at', r.created_at) order by r.created_at desc), '[]')
                 from (select * from public.staff_requests where user_id = auth.uid() order by created_at desc limit 10) r
                 left join public.profiles sw on sw.id = r.swap_with),
    'peer_requests', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'from_day', r.from_day, 'name', pr.full_name,
                        'reason', r.reason) order by r.created_at), '[]')
                      from public.staff_requests r join public.profiles pr on pr.id = r.user_id
                      where r.swap_with = auth.uid() and r.status = 'pending_peer'),
    'colleagues', (select coalesce(jsonb_agg(jsonb_build_object('user', m.user_id, 'name', pr.full_name) order by pr.full_name ->> 'ar'), '[]')
                   from public.memberships m join public.profiles pr on pr.id = m.user_id
                   where m.company_id = v_company and m.site_id = v_site and m.active and m.user_id <> auth.uid())
  );
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7) سد النقص
-- ═══════════════════════════════════════════════════════════════════════════

create function public.cover_request(p_point uuid, p_user uuid, p_shift uuid default null, p_note text default null) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_point public.work_points;
  v_company uuid;
  v_day date;
  v_id uuid;
begin
  select * into v_point from public.work_points where id = p_point and company_id = app.current_company_id() and active;
  v_company := app.field_guard(v_point.site_id);
  v_day := app.company_today(v_company);
  if p_user is null or p_user = auth.uid() or not exists (select 1 from public.memberships m
      where m.user_id = p_user and m.company_id = v_company and m.active) then
    raise exception 'assignee_not_member' using errcode = 'check_violation';
  end if;
  if app.on_leave(p_user, v_day) then
    raise exception 'on_leave' using errcode = 'check_violation';
  end if;
  if p_shift is not null and not exists (select 1 from public.shifts where id = p_shift and site_id = v_point.site_id) then
    raise exception 'invalid_shift' using errcode = '22023';
  end if;
  if exists (select 1 from public.cover_requests where point_id = p_point and user_id = p_user and day = v_day and status = 'pending') then
    raise exception 'already_requested' using errcode = 'unique_violation';
  end if;
  insert into public.cover_requests (company_id, site_id, point_id, day, shift_id, user_id, note, requested_by)
  values (v_company, v_point.site_id, p_point, v_day, p_shift, p_user, nullif(btrim(p_note), ''), auth.uid())
  returning id into v_id;
  perform app.notify_user(v_company, p_user, v_point.site_id, 'cover_request',
    jsonb_build_object('request', v_id, 'point', v_point.name, 'from', app.person_name(auth.uid())));
  return v_id;
end;
$fn$;

-- الموظف يقبل (فيُضاف للنقطة اليوم) أو يعتذر
create function public.cover_answer(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.cover_requests;
begin
  perform app.module_guard('shifts');
  select * into v from public.cover_requests
  where id = p_id and user_id = auth.uid() and company_id = app.current_company_id() for update;
  if v.id is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'pending' or v.day < app.company_today(v.company_id) then
    raise exception 'already_answered' using errcode = 'check_violation';
  end if;
  update public.cover_requests set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now()
  where id = p_id;
  if p_accept then
    begin
      insert into public.point_assignments (company_id, site_id, point_id, day, shift_id, user_id, kind, created_by)
      values (v.company_id, v.site_id, v.point_id, v.day, v.shift_id, v.user_id, 'cover', v.requested_by);
    exception when unique_violation then
      -- له مكان آخر في نفس المناوبة: ينتقل للنقطة المحتاجة
      update public.point_assignments set point_id = v.point_id, kind = 'cover'
      where user_id = v.user_id and day = v.day and shift_id is not distinct from v.shift_id;
    end;
  end if;
  perform app.notify_user(v.company_id, v.requested_by, v.site_id, 'cover_answered',
    jsonb_build_object('request', v.id, 'accepted', p_accept, 'name', app.person_name(auth.uid()),
      'point', (select name from public.work_points where id = v.point_id)));
end;
$fn$;

create function public.cover_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_site uuid;
begin
  select site_id into v_site from public.cover_requests where id = p_id and company_id = app.current_company_id();
  perform app.field_guard(v_site);
  update public.cover_requests set status = 'cancelled', answered_at = now() where id = p_id and status = 'pending';
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8) تسليم الشفت
-- ═══════════════════════════════════════════════════════════════════════════

create function public.handover_leave(p_point uuid, p_pending text, p_issues text) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_point public.work_points;
  v_day date;
  v_id uuid;
begin
  perform app.module_guard('shifts');
  select * into v_point from public.work_points where id = p_point and company_id = app.current_company_id();
  if v_point.id is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  v_day := app.company_today(v_point.company_id);
  -- صاحب النقطة اليوم، أو من يدير التشغيل
  if not exists (select 1 from public.point_assignments where point_id = p_point and user_id = auth.uid() and day between v_day - 1 and v_day)
     and not app.has_permission('field.manage', v_point.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_pending, ''))) + length(btrim(coalesce(p_issues, ''))) = 0 then
    raise exception 'handover_empty' using errcode = '22023';
  end if;
  insert into public.shift_handovers (company_id, site_id, point_id, day, from_user, pending, issues)
  values (v_point.company_id, v_point.site_id, p_point, v_day, auth.uid(), btrim(coalesce(p_pending, '')), btrim(coalesce(p_issues, '')))
  returning id into v_id;
  -- يصل للداخلين في النقطة نفسها
  insert into public.notifications (company_id, user_id, site_id, kind, data)
  select distinct v_point.company_id, a.user_id, v_point.site_id, 'handover',
    jsonb_build_object('handover', v_id, 'point', v_point.name, 'from', app.person_name(auth.uid()))
  from public.point_assignments a
  where a.point_id = p_point and a.day between v_day and v_day + 1 and a.user_id is not null and a.user_id <> auth.uid();
  return v_id;
end;
$fn$;

create function public.handover_receive(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.shift_handovers;
begin
  perform app.module_guard('shifts');
  select * into v from public.shift_handovers where id = p_id and company_id = app.current_company_id() for update;
  if v.id is null or v.from_user = auth.uid()
     or not exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = v.company_id
                    and m.site_id = v.site_id and m.active) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.received_at is not null then
    raise exception 'already_received' using errcode = 'check_violation';
  end if;
  update public.shift_handovers set received_by = auth.uid(), received_at = now() where id = p_id;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 9) الطلبات: إجازة، استئذان، تبديل شفت
-- ═══════════════════════════════════════════════════════════════════════════

create function public.staff_request_create(p_kind text, p_from date, p_to date default null, p_from_time time default null,
  p_to_time time default null, p_swap_with uuid default null, p_reason text default null) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_site uuid := app.my_site();
  v_id uuid;
begin
  perform app.module_guard('shifts');
  if v_company is null or v_site is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_kind not in ('leave', 'permission', 'swap') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_from is null or p_from < app.company_today(v_company) then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  if p_kind <> 'leave' then
    p_to := p_from;
  end if;
  if p_kind = 'swap' and (p_swap_with is null or not exists (select 1 from public.memberships m
      where m.user_id = p_swap_with and m.company_id = v_company and m.site_id = v_site and m.active)) then
    raise exception 'assignee_not_member' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.staff_requests r where r.user_id = auth.uid() and r.kind = p_kind
             and r.status in ('pending_peer', 'pending') and r.from_day <= coalesce(p_to, p_from) and r.to_day >= p_from) then
    raise exception 'already_requested' using errcode = 'unique_violation';
  end if;
  begin
    insert into public.staff_requests (company_id, site_id, user_id, kind, from_day, to_day, from_time, to_time, swap_with, reason, status)
    values (v_company, v_site, auth.uid(), p_kind, p_from, coalesce(p_to, p_from),
            case when p_kind = 'permission' then p_from_time end, case when p_kind = 'permission' then p_to_time end,
            case when p_kind = 'swap' then p_swap_with end, btrim(coalesce(p_reason, '')),
            case when p_kind = 'swap' then 'pending_peer' else 'pending' end)
    returning id into v_id;
  exception when check_violation then
    raise exception 'invalid_request' using errcode = '22023';
  end;
  if p_kind = 'swap' then
    perform app.notify_user(v_company, p_swap_with, v_site, 'swap_request',
      jsonb_build_object('request', v_id, 'name', app.person_name(auth.uid()), 'day', p_from));
  else
    perform app.notify_permission(v_company, v_site, 'field.manage', 'field_request', null,
      jsonb_build_object('request', v_id, 'kind', p_kind, 'name', app.person_name(auth.uid()), 'from', p_from, 'to', coalesce(p_to, p_from)));
  end if;
  return v_id;
end;
$fn$;

-- الزميل يوافق على التبديل (فيذهب للمشرف) أو يرفض
create function public.staff_request_peer(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.staff_requests;
begin
  perform app.module_guard('shifts');
  select * into v from public.staff_requests where id = p_id and swap_with = auth.uid() and company_id = app.current_company_id() for update;
  if v.id is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'pending_peer' then
    raise exception 'already_answered' using errcode = 'check_violation';
  end if;
  update public.staff_requests set status = case when p_accept then 'pending' else 'rejected' end, peer_answered_at = now()
  where id = p_id;
  if p_accept then
    perform app.notify_permission(v.company_id, v.site_id, 'field.manage', 'field_request', null,
      jsonb_build_object('request', v.id, 'kind', 'swap', 'name', app.person_name(v.user_id), 'from', v.from_day, 'to', v.to_day));
  else
    perform app.notify_user(v.company_id, v.user_id, v.site_id, 'field_request_decided',
      jsonb_build_object('request', v.id, 'kind', 'swap', 'approved', false, 'by_peer', true));
  end if;
end;
$fn$;

create function public.staff_request_decide(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.staff_requests;
  v_rows jsonb;
begin
  select * into v from public.staff_requests where id = p_id and company_id = app.current_company_id() for update;
  perform app.field_guard(v.site_id);
  if v.status <> 'pending' then
    raise exception 'already_answered' using errcode = 'check_violation';
  end if;
  if v.user_id = auth.uid() then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  update public.staff_requests set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(p_note), '')
  where id = p_id;
  if p_approve and v.kind = 'leave' then
    -- مكانه في أيام الإجازة يفرغ فيظهر كنقص
    delete from public.point_assignments where user_id = v.user_id and day between v.from_day and v.to_day;
  elsif p_approve and v.kind = 'swap' then
    -- تبادل توزيع الاثنين في ذلك اليوم (حذف ثم إضافة، فلا يتعارض مفتاح "نقطة لكل مناوبة")
    select coalesce(jsonb_agg(to_jsonb(a)), '[]') into v_rows from public.point_assignments a
    where a.day = v.from_day and a.user_id in (v.user_id, v.swap_with);
    delete from public.point_assignments where day = v.from_day and user_id in (v.user_id, v.swap_with);
    insert into public.point_assignments (company_id, site_id, point_id, day, shift_id, user_id, kind, created_by)
    select r.company_id, r.site_id, r.point_id, r.day, r.shift_id,
      case when r.user_id = v.user_id then v.swap_with else v.user_id end, r.kind, auth.uid()
    from jsonb_populate_recordset(null::public.point_assignments, v_rows) r;
    perform app.notify_user(v.company_id, v.swap_with, v.site_id, 'field_request_decided',
      jsonb_build_object('request', p_id, 'kind', v.kind, 'approved', true));
  end if;
  perform app.notify_user(v.company_id, v.user_id, v.site_id, 'field_request_decided',
    jsonb_build_object('request', p_id, 'kind', v.kind, 'approved', p_approve));
  perform app.append_audit(v.company_id, auth.uid(), 'field', 'staff_requests', p_id::text,
    case when p_approve then '{"ar": "اعتمد طلب موظف", "en": "Approved a staff request"}'::jsonb
         else '{"ar": "رفض طلب موظف", "en": "Rejected a staff request"}'::jsonb end,
    jsonb_build_object('kind', v.kind, 'user', v.user_id));
end;
$fn$;

create function public.staff_request_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('shifts');
  update public.staff_requests set status = 'cancelled'
  where id = p_id and user_id = auth.uid() and company_id = app.current_company_id() and status in ('pending_peer', 'pending');
  if not found then
    raise exception 'already_answered' using errcode = 'check_violation';
  end if;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 10) رموز الموظفين (4 أرقام، bcrypt) وأجهزة الكشك
-- ═══════════════════════════════════════════════════════════════════════════

create function app.pin_store(p_company uuid, p_user uuid, p_pin text) returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  if app.pin_weak(p_pin) then
    raise exception 'pin_weak' using errcode = '22023';
  end if;
  insert into app.member_pins (company_id, user_id, pin_hash)
  values (p_company, p_user, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (company_id, user_id) do update
    set pin_hash = excluded.pin_hash, fail_count = 0, locked_until = null, updated_at = now();
  perform app.append_audit(p_company, auth.uid(), 'field', 'member_pins', p_user::text,
    '{"ar": "ضبط رمز الجهاز المشترك", "en": "Set a shared-device PIN"}', jsonb_build_object('user', p_user));
end;
$fn$;

-- الموظف يضع رمزه بنفسه
create function public.pin_set(p_pin text) returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  if app.current_company_id() is null or app.my_site() is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform app.pin_store(app.current_company_id(), auth.uid(), p_pin);
end;
$fn$;

-- المشرف يعيد ضبط رمز موظف في موقعه (أو يمسحه بـ null)
create function public.pin_reset_for(p_user uuid, p_pin text default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_site uuid;
begin
  select m.site_id into v_site from public.memberships m
  where m.user_id = p_user and m.company_id = app.current_company_id() and m.active limit 1;
  if v_site is null or p_user = auth.uid()
     or not (app.has_permission('field.manage', v_site) or app.is_owner_member()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_pin is null then
    delete from app.member_pins where company_id = app.current_company_id() and user_id = p_user;
    perform app.append_audit(app.current_company_id(), auth.uid(), 'field', 'member_pins', p_user::text,
      '{"ar": "مسح رمز الجهاز المشترك", "en": "Cleared a shared-device PIN"}', jsonb_build_object('user', p_user));
  else
    perform app.pin_store(app.current_company_id(), p_user, p_pin);
  end if;
end;
$fn$;

-- من له رمز في الموقع (للمشرف)
create function public.pin_status(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
begin
  if not exists (select 1 from public.sites where id = p_site and company_id = app.current_company_id())
     or not (app.has_permission('field.manage', p_site) or app.is_owner_member()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user', m.user_id, 'name', pr.full_name,
            'has_pin', mp.user_id is not null, 'locked', coalesce(mp.locked_until > now(), false)) order by pr.full_name ->> 'ar'), '[]')
          from public.memberships m join public.profiles pr on pr.id = m.user_id
          left join app.member_pins mp on mp.company_id = m.company_id and mp.user_id = m.user_id
          where m.company_id = app.current_company_id() and m.site_id = p_site and m.active);
end;
$fn$;

-- يحتاج الكشك وحدة الشفتات أو الحضور
create function app.kiosk_guard(p_site uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
begin
  if v_company is null or p_site is null
     or not exists (select 1 from public.sites where id = p_site and company_id = v_company)
     or not (app.has_permission('field.manage', p_site) or app.is_owner_member()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not app.module_enabled(v_company, 'shifts') and not app.module_enabled(v_company, 'attendance') then
    raise exception 'module_disabled' using errcode = 'object_not_in_prerequisite_state', hint = 'shifts';
  end if;
  return v_company;
end;
$fn$;

-- تفعيل هذا الجهاز ككشك: يعيد الرمز مرة واحدة (يبقى في الجهاز فقط)
create function public.kiosk_create(p_site uuid, p_name text, p_lat double precision default null, p_lng double precision default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.kiosk_guard(p_site);
  v_site public.sites;
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_id uuid;
  v_dist integer;
begin
  if p_name is null or length(btrim(p_name)) < 2 or length(btrim(p_name)) > 60 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if (p_lat is null) <> (p_lng is null) then
    raise exception 'invalid_location' using errcode = '22023';
  end if;
  select * into v_site from public.sites where id = p_site;
  -- الحضور من الكشك يُسجّل بمكانه، فلازم يكون داخل حدود الموقع
  if p_lat is not null then
    v_dist := app.geofence_distance(v_site, p_lat, p_lng);
    if v_dist is not null and v_dist > 0 then
      raise exception 'outside_geofence' using errcode = 'check_violation', hint = v_dist::text;
    end if;
  elsif app.module_enabled(v_company, 'attendance') then
    raise exception 'kiosk_location_missing' using errcode = 'check_violation';
  end if;
  insert into public.kiosks (company_id, site_id, name, token_hash, lat, lng, created_by)
  values (v_company, p_site, btrim(p_name), encode(extensions.digest(v_token, 'sha256'), 'hex'), p_lat, p_lng, auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'token', v_token);
end;
$fn$;

create function public.kiosk_revoke(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_site uuid;
begin
  select site_id into v_site from public.kiosks where id = p_id and company_id = app.current_company_id();
  perform app.kiosk_guard(v_site);
  update public.kiosks set revoked_at = now() where id = p_id and revoked_at is null;
  delete from app.kiosk_sessions where kiosk_id = p_id;
end;
$fn$;

-- ── دوال الكشك: للخادم فقط (مسار /api/kiosk بمفتاح الخدمة)، والرمز يثبت الجهاز ──

create function app.kiosk_by_token(p_token text) returns public.kiosks
language plpgsql security definer set search_path = ''
as $fn$
declare
  k public.kiosks;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'kiosk_invalid' using errcode = 'insufficient_privilege';
  end if;
  select * into k from public.kiosks
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and revoked_at is null for update;
  if k.id is null then
    raise exception 'kiosk_invalid' using errcode = 'insufficient_privilege';
  end if;
  if k.last_seen_at is null or k.last_seen_at < now() - interval '1 minute' then
    update public.kiosks set last_seen_at = now() where id = k.id;
  end if;
  return k;
end;
$fn$;

-- حالة الشخص في الكشك: مكانه اليوم، حالته وما يُسمح بعدها، ومهامه اليوم للقراءة
create function app.kiosk_person(k public.kiosks, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_day date := app.company_today(k.company_id);
  v_state record;
  v_shifts boolean := app.module_enabled(k.company_id, 'shifts');
  v_att boolean := app.module_enabled(k.company_id, 'attendance');
begin
  select * into v_state from app.staff_state(p_user, k.company_id);
  return jsonb_build_object(
    'user', p_user,
    'name', app.person_name(p_user),
    'state', v_state.state,
    'since', v_state.since,
    'checked_in', v_state.checked_in,
    'break_minutes', app.break_minutes(k.company_id),
    'overdue', v_state.state = 'break' and v_state.since + make_interval(mins => app.break_minutes(k.company_id)) < now(),
    'can_check_in', v_att and k.lat is not null and not v_state.checked_in,
    'can_check_out', v_att and v_state.checked_in,
    'next', case when v_shifts then (
      select coalesce(jsonb_agg(s order by o), '[]') from unnest(array['on_duty', 'break', 'off_site', 'back']) with ordinality x(s, o)
      where app.status_allowed(v_state.state, s) and not (s = 'on_duty' and v_att and not v_state.checked_in)) else '[]' end,
    'points', case when v_shifts then (
      select coalesce(jsonb_agg(jsonb_build_object('name', p.name,
        'shift', case when sh.id is not null then jsonb_build_object('name', sh.name, 'starts', sh.starts, 'ends', sh.ends) end)
        order by sh.starts nulls first), '[]')
      from public.point_assignments a join public.work_points p on p.id = a.point_id left join public.shifts sh on sh.id = a.shift_id
      where a.user_id = p_user and a.day = v_day) else '[]' end,
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'title', t.title, 'status', t.status, 'due_at', t.due_at)
                order by t.due_at), '[]')
              from public.tasks t
              where t.company_id = k.company_id and t.assignee_id = p_user
                and (t.due_at at time zone (select timezone from public.companies where id = k.company_id))::date = v_day
                and t.status <> 'cancelled')
  );
end;
$fn$;

create function public.kiosk_roster(p_token text) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  k public.kiosks := app.kiosk_by_token(p_token);
begin
  return jsonb_build_object(
    'kiosk', jsonb_build_object('name', k.name, 'locked_until', case when k.locked_until > now() then k.locked_until end),
    'site', (select name from public.sites where id = k.site_id),
    'company', (select jsonb_build_object('name', c.name, 'is_demo', c.is_demo) from public.companies c where c.id = k.company_id),
    'modules', jsonb_build_object('shifts', app.module_enabled(k.company_id, 'shifts'), 'attendance', app.module_enabled(k.company_id, 'attendance')),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('user', m.user_id, 'name', pr.full_name,
                 'has_pin', exists (select 1 from app.member_pins mp where mp.company_id = k.company_id and mp.user_id = m.user_id))
                 order by pr.full_name ->> 'ar'), '[]')
               from public.memberships m join public.profiles pr on pr.id = m.user_id join public.roles r on r.id = m.role_id
               where m.company_id = k.company_id and m.site_id = k.site_id and m.active and r.key <> 'owner'));
end;
$fn$;

-- الرمز: 5 أخطاء تقفل الموظف 15 دقيقة، و20 خطأ خلال 15 دقيقة تقفل الجهاز 15 دقيقة (مرآة pinAttempt)
-- لا يرمي خطأ عند الرمز الخاطئ حتى يُحفظ العدّاد
create function public.kiosk_open(p_token text, p_user uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  k public.kiosks := app.kiosk_by_token(p_token);
  v_pin app.member_pins;
  v_session text;
  v_fails integer;
  v_kfails integer;
begin
  if k.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'kiosk_locked', 'until', k.locked_until);
  end if;
  if p_user is null or not exists (select 1 from public.memberships m join public.roles r on r.id = m.role_id
      where m.user_id = p_user and m.company_id = k.company_id and m.site_id = k.site_id and m.active and r.key <> 'owner') then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  select * into v_pin from app.member_pins where company_id = k.company_id and user_id = p_user for update;
  if v_pin.user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_pin');
  end if;
  if v_pin.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked', 'until', v_pin.locked_until);
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' or extensions.crypt(p_pin, v_pin.pin_hash) <> v_pin.pin_hash then
    v_fails := v_pin.fail_count + 1;
    update app.member_pins set
      fail_count = case when v_fails >= 5 then 0 else v_fails end,
      locked_until = case when v_fails >= 5 then now() + interval '15 minutes' end
    where company_id = k.company_id and user_id = p_user;
    update public.kiosks set
      fail_window_at = case when fail_window_at is null or fail_window_at < now() - interval '15 minutes' then now() else fail_window_at end,
      fail_count = case when fail_window_at is null or fail_window_at < now() - interval '15 minutes' then 1 else fail_count + 1 end
    where id = k.id
    returning fail_count into v_kfails;
    if v_kfails >= 20 then
      update public.kiosks set locked_until = now() + interval '15 minutes', fail_count = 0, fail_window_at = null where id = k.id;
      return jsonb_build_object('ok', false, 'reason', 'kiosk_locked', 'until', now() + interval '15 minutes');
    end if;
    if v_fails >= 5 then
      return jsonb_build_object('ok', false, 'reason', 'locked', 'until', now() + interval '15 minutes');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'wrong_pin', 'left', 5 - v_fails);
  end if;
  update app.member_pins set fail_count = 0, locked_until = null where company_id = k.company_id and user_id = p_user;
  -- جلسة واحدة في الجهاز في كل مرة
  delete from app.kiosk_sessions where expires_at < now() or kiosk_id = k.id;
  v_session := encode(extensions.gen_random_bytes(24), 'hex');
  insert into app.kiosk_sessions (token_hash, company_id, kiosk_id, user_id, expires_at)
  values (encode(extensions.digest(v_session, 'sha256'), 'hex'), k.company_id, k.id, p_user, now() + interval '2 minutes');
  return jsonb_build_object('ok', true, 'session', v_session, 'person', app.kiosk_person(k, p_user));
end;
$fn$;

create function app.kiosk_session_user(k public.kiosks, p_session text) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_user uuid;
begin
  update app.kiosk_sessions set expires_at = now() + interval '2 minutes'
  where token_hash = encode(extensions.digest(coalesce(p_session, ''), 'sha256'), 'hex') and kiosk_id = k.id and expires_at > now()
  returning user_id into v_user;
  if v_user is null then
    raise exception 'kiosk_session_expired' using errcode = 'insufficient_privilege';
  end if;
  return v_user;
end;
$fn$;

create function public.kiosk_act(p_token text, p_session text, p_action text) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  k public.kiosks := app.kiosk_by_token(p_token);
  v_user uuid := app.kiosk_session_user(k, p_session);
  v_site public.sites;
  v_cfg jsonb;
  v_dist integer;
  v_shift record;
  v_late integer := 0;
  v_today date := app.company_today(k.company_id);
  v public.attendance;
  v_ends timestamptz;
  v_early integer := 0;
begin
  if p_action in ('on_duty', 'break', 'off_site', 'back') then
    perform app.status_record(k.company_id, k.site_id, v_user, p_action, 'kiosk');
  elsif p_action = 'check_in' then
    if not app.module_enabled(k.company_id, 'attendance') then
      raise exception 'module_disabled' using errcode = 'object_not_in_prerequisite_state', hint = 'attendance';
    end if;
    if k.lat is null then
      raise exception 'kiosk_location_missing' using errcode = 'check_violation';
    end if;
    select * into v_site from public.sites where id = k.site_id;
    if (v_site.active_from is not null and v_today < v_site.active_from) or (v_site.active_to is not null and v_today > v_site.active_to) then
      raise exception 'site_inactive' using errcode = 'check_violation';
    end if;
    v_dist := app.geofence_distance(v_site, k.lat, k.lng);
    if v_dist is null then
      raise exception 'site_location_missing' using errcode = 'check_violation';
    end if;
    if v_dist > 0 then
      raise exception 'outside_geofence' using errcode = 'check_violation', hint = v_dist::text;
    end if;
    update public.attendance set check_out_at = check_in_at + interval '16 hours'
    where user_id = v_user and check_out_at is null and check_in_at <= now() - interval '16 hours';
    if exists (select 1 from public.attendance where user_id = v_user and check_out_at is null) then
      raise exception 'already_checked_in' using errcode = 'unique_violation';
    end if;
    select attendance into v_cfg from public.company_settings where company_id = k.company_id;
    select * into v_shift from app.current_shift(v_user, k.site_id, now());
    if v_shift.shift_id is not null then
      v_late := greatest(0, floor(extract(epoch from (now() - v_shift.starts_at)) / 60)::integer - coalesce((v_cfg ->> 'grace_minutes')::integer, 5));
    end if;
    insert into public.attendance (company_id, site_id, user_id, check_in_lat, check_in_lng, check_in_accuracy_m, check_in_distance_m,
      shift_id, late_minutes, flags, review, source)
    values (k.company_id, k.site_id, v_user, k.lat, k.lng, null, v_dist, v_shift.shift_id, v_late, '{}', 'ok', 'kiosk');
    perform app.bind_shift_tasks(k.site_id);
  elsif p_action = 'check_out' then
    if not app.module_enabled(k.company_id, 'attendance') then
      raise exception 'module_disabled' using errcode = 'object_not_in_prerequisite_state', hint = 'attendance';
    end if;
    select * into v from public.attendance where user_id = v_user and company_id = k.company_id and check_out_at is null for update;
    if v.id is null then
      raise exception 'not_checked_in' using errcode = 'no_data_found';
    end if;
    if v.shift_id is not null then
      select ends_at into v_ends from app.current_shift(v_user, v.site_id, v.check_in_at) where shift_id = v.shift_id;
      if v_ends is not null then
        v_early := greatest(0, floor(extract(epoch from (v_ends - now())) / 60)::integer);
      end if;
    end if;
    select * into v_site from public.sites where id = v.site_id;
    update public.attendance set check_out_at = greatest(now(), v.check_in_at), early_minutes = v_early,
      check_out_lat = k.lat, check_out_lng = k.lng,
      check_out_distance_m = case when k.lat is not null then app.geofence_distance(v_site, k.lat, k.lng) end
    where id = v.id;
  else
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  return jsonb_build_object('ok', true, 'person', app.kiosk_person(k, v_user));
end;
$fn$;

create function public.kiosk_close(p_token text, p_session text) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  k public.kiosks := app.kiosk_by_token(p_token);
begin
  delete from app.kiosk_sessions
  where kiosk_id = k.id and token_hash = encode(extensions.digest(coalesce(p_session, ''), 'sha256'), 'hex');
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 11) الخريطة: الحدود، النقاط ومن فيها، وأماكن الحضور والانصراف اليوم (وقت التسجيل فقط)
-- ═══════════════════════════════════════════════════════════════════════════

create function public.field_map(p_site uuid, p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_site public.sites;
  v_day date;
  v_tz text;
  v_shifts boolean;
  v_att boolean;
begin
  select * into v_site from public.sites where id = p_site and company_id = v_company;
  if v_site.id is null or not (app.has_permission('field.manage', p_site) or app.has_permission('attendance.manage', p_site)
                               or app.is_owner_member()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  v_shifts := app.module_enabled(v_company, 'shifts');
  v_att := app.module_enabled(v_company, 'attendance');
  v_day := coalesce(p_day, app.company_today(v_company));
  select timezone into v_tz from public.companies where id = v_company;
  return jsonb_build_object(
    'day', v_day,
    'site', jsonb_build_object('id', v_site.id, 'name', v_site.name, 'lat', v_site.lat, 'lng', v_site.lng, 'radius_m', v_site.radius_m),
    'boundary', public.site_boundary_points(p_site),
    'shifts_on', v_shifts,
    'attendance_on', v_att,
    'points', case when v_shifts then (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'lat', p.lat, 'lng', p.lng, 'min_staff', p.min_staff,
        'people', app.point_people(p.id, v_day)) order by p.position), '[]')
      from public.work_points p where p.site_id = p_site and p.active) else '[]' end,
    'attendance', case when v_att then (
      select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'user', a.user_id, 'name', pr.full_name, 'source', a.source,
        'flags', a.flags, 'review', a.review,
        'in', jsonb_build_object('at', a.check_in_at, 'lat', a.check_in_lat, 'lng', a.check_in_lng,
                'distance_m', a.check_in_distance_m, 'outside', a.check_in_distance_m > 0),
        'out', case when a.check_out_at is not null then jsonb_build_object('at', a.check_out_at, 'lat', a.check_out_lat, 'lng', a.check_out_lng,
                'distance_m', a.check_out_distance_m, 'outside', coalesce(a.check_out_distance_m, 0) > 0) end)
        order by a.check_in_at), '[]')
      from public.attendance a join public.profiles pr on pr.id = a.user_id
      where a.site_id = p_site and (a.check_in_at at time zone v_tz)::date = v_day) else '[]' end
  );
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 12) المؤقت: تجاوز الاستراحة والنقطة الفارغة (تنبيه واحد لكلٍّ)
-- ═══════════════════════════════════════════════════════════════════════════

create function app.field_sweep() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  r record;
  n integer := 0;
begin
  delete from app.kiosk_sessions where expires_at < now();

  -- استراحة تجاوزت المدة: آخر حدث للشخص "استراحة"
  for r in
    select s.* from (
      select distinct on (user_id) * from public.staff_status
      where at > now() - interval '16 hours' order by user_id, at desc
    ) s
    where s.status = 'break' and s.at + make_interval(mins => app.break_minutes(s.company_id)) < now()
      and app.module_enabled(s.company_id, 'shifts')
  loop
    insert into app.field_alerts (kind, ref) values ('break_over', r.id::text) on conflict do nothing;
    if found then
      perform app.notify_user(r.company_id, r.user_id, r.site_id, 'break_over',
        jsonb_build_object('since', r.at, 'minutes', app.break_minutes(r.company_id), 'self', true));
      perform app.notify_permission(r.company_id, r.site_id, 'field.manage', 'break_over', null,
        jsonb_build_object('user', r.user_id, 'name', app.person_name(r.user_id), 'since', r.at, 'minutes', app.break_minutes(r.company_id)));
      n := n + 1;
    end if;
  end loop;

  -- نقطة فارغة: مناوبتها بدأت قبل 10 دقائق ولا أحد فيها حاضر — من مناوبتها أو طوال اليوم
  -- (المؤقت بلا حساب يُعدّ حاضراً)
  for r in
    select distinct a.company_id, a.site_id, a.point_id, a.day, a.shift_id, p.name
    from public.point_assignments a
    join public.work_points p on p.id = a.point_id and p.active
    cross join lateral app.shift_window(a.shift_id, a.day) w
    where a.shift_id is not null and a.day between current_date - 2 and current_date + 1
      and now() >= w.starts_at + interval '10 minutes' and now() < w.ends_at
      and app.module_enabled(a.company_id, 'shifts')
      and not exists (
        select 1 from public.point_assignments o
        where o.point_id = a.point_id and o.day = a.day and (o.shift_id is null or o.shift_id = a.shift_id)
          and (o.user_id is null or (select st.state from app.staff_state(o.user_id, o.company_id) st) = 'on_duty'))
  loop
    insert into app.field_alerts (kind, ref) values ('point_empty', concat_ws(':', r.point_id, r.day, r.shift_id)) on conflict do nothing;
    if found then
      perform app.notify_permission(r.company_id, r.site_id, 'field.manage', 'point_empty', null,
        jsonb_build_object('point', r.point_id, 'name', r.name, 'day', r.day));
      n := n + 1;
    end if;
  end loop;

  delete from app.field_alerts where created_at < now() - interval '3 days';
  return n;
end;
$fn$;

select cron.schedule('field-sweep', '* * * * *', 'select app.field_sweep()');

-- ═══════════════════════════════════════════════════════════════════════════
-- 13) الصلاحيات على الدوال والبث المباشر
-- ═══════════════════════════════════════════════════════════════════════════

revoke execute on function app.field_guard, app.my_site, app.break_minutes, app.shift_window, app.assignment_active,
  app.staff_state, app.status_record, app.person_name, app.notify_user, app.on_leave, app.point_people, app.pin_store,
  app.kiosk_guard, app.kiosk_by_token, app.kiosk_person, app.kiosk_session_user, app.field_sweep, app.roles_default_field,
  app.staff_status_immutable
  from public, anon, authenticated;
grant execute on function app.status_allowed, app.pin_weak to authenticated, service_role;

revoke execute on function public.field_settings_set, public.point_save, public.point_archive, public.field_assign,
  public.field_unassign, public.field_copy_day, public.field_status_set, public.field_board, public.field_my_day,
  public.cover_request, public.cover_answer, public.cover_cancel, public.handover_leave, public.handover_receive,
  public.staff_request_create, public.staff_request_peer, public.staff_request_decide, public.staff_request_cancel,
  public.pin_set, public.pin_reset_for, public.pin_status, public.kiosk_create, public.kiosk_revoke, public.field_map
  from public, anon;
grant execute on function public.field_settings_set, public.point_save, public.point_archive, public.field_assign,
  public.field_unassign, public.field_copy_day, public.field_status_set, public.field_board, public.field_my_day,
  public.cover_request, public.cover_answer, public.cover_cancel, public.handover_leave, public.handover_receive,
  public.staff_request_create, public.staff_request_peer, public.staff_request_decide, public.staff_request_cancel,
  public.pin_set, public.pin_reset_for, public.pin_status, public.kiosk_create, public.kiosk_revoke, public.field_map
  to authenticated;

-- الكشك: للخادم فقط
revoke execute on function public.kiosk_roster, public.kiosk_open, public.kiosk_act, public.kiosk_close
  from public, anon, authenticated;
grant execute on function public.kiosk_roster, public.kiosk_open, public.kiosk_act, public.kiosk_close to service_role;

alter publication supabase_realtime add table public.staff_status, public.point_assignments, public.cover_requests,
  public.shift_handovers, public.staff_requests;
