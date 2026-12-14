-- طرق التحضير وخيارات الاستراحة.
-- 1) طرق التحضير للشركة: بالموقع، باركود المشرف (وحده أو مع الموقع)، الجهاز المشترك — والقاعدة ترفض المطفأة.
-- 2) باركود المشرف يتغير كل 30 ثانية (صالح 45)، والقاعدة تحفظ بصمته فقط؛ الحضور بمصدر qr ومن أصدره.
-- 3) مفتاح الاستراحة للشركة.
-- 4) تأكيد الرجوع من الاستراحة: بلا تأكيد، أو المشرف، أو زميل في نفس الموقع؛ بضغطة أو بمسح باركود في جوال الراجع.
-- مرآة القواعد في packages/domain/src/field.ts.

-- ═══════════════════════════════════════════════════════════════════════════
-- 0) الإعدادات
-- ═══════════════════════════════════════════════════════════════════════════

-- {"methods": {"location": true, "qr": "off" | "only" | "with_location", "kiosk": true}} — طريقة واحدة على الأقل
alter table public.company_settings add constraint company_settings_attendance_methods_check check (
  not (attendance ? 'methods') or (
    jsonb_typeof(attendance -> 'methods') = 'object'
    and jsonb_typeof(coalesce(attendance -> 'methods' -> 'location', 'true')) = 'boolean'
    and jsonb_typeof(coalesce(attendance -> 'methods' -> 'kiosk', 'true')) = 'boolean'
    and coalesce(attendance -> 'methods' ->> 'qr', 'off') in ('off', 'only', 'with_location')
    and (coalesce(attendance -> 'methods' ->> 'location', 'true') = 'true'
         or coalesce(attendance -> 'methods' ->> 'kiosk', 'true') = 'true'
         or coalesce(attendance -> 'methods' ->> 'qr', 'off') <> 'off')));

alter table public.company_settings add constraint company_settings_field_break_check check (
  jsonb_typeof(coalesce(field -> 'break_enabled', 'true')) = 'boolean'
  and coalesce(field ->> 'return_confirm', 'none') in ('none', 'supervisor', 'peer')
  and coalesce(field ->> 'confirm_by', 'tap') in ('tap', 'scan'));

-- طريقة التحضير مفعّلة؟ (مرآة attendanceMethodOn)
create function app.att_method(p_company uuid, p_method text) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select case p_method
    when 'location' then coalesce(m ->> 'location', 'true') = 'true'
    when 'kiosk' then coalesce(m ->> 'kiosk', 'true') = 'true'
    when 'qr' then coalesce(m ->> 'qr', 'off') <> 'off'
    else false end
  from (select coalesce((select attendance -> 'methods' from public.company_settings where company_id = p_company), '{}') as m) x
$fn$;

-- إعدادات الاستراحة بقيمها الافتراضية
create function app.field_cfg(p_company uuid) returns jsonb
language sql stable security definer set search_path = ''
as $fn$
  select jsonb_build_object(
    'break_minutes', coalesce((f ->> 'break_minutes')::integer, 60),
    'break_enabled', coalesce(f ->> 'break_enabled', 'true') = 'true',
    'return_confirm', coalesce(f ->> 'return_confirm', 'none'),
    'confirm_by', coalesce(f ->> 'confirm_by', 'tap'))
  from (select coalesce((select field from public.company_settings where company_id = p_company), '{}') as f) x
$fn$;

drop function public.field_settings_set(integer);
create function public.field_settings_set(p_break_minutes integer, p_break_enabled boolean, p_return_confirm text, p_confirm_by text)
returns void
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
  if p_break_enabled is null or p_return_confirm is null or p_return_confirm not in ('none', 'supervisor', 'peer')
     or p_confirm_by is null or p_confirm_by not in ('tap', 'scan') then
    raise exception 'invalid_settings' using errcode = '22023';
  end if;
  update public.company_settings set field = field || jsonb_build_object('break_minutes', p_break_minutes,
      'break_enabled', p_break_enabled, 'return_confirm', p_return_confirm, 'confirm_by', p_confirm_by),
    updated_at = now()
  where company_id = app.current_company_id();
end;
$fn$;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'escalation', 'precheck', 'schedule_failed', 'nobody_on_shift',
  'attendance_review', 'attendance_request', 'attendance_decided', 'absent', 'join_request', 'role_changed',
  'break_over', 'point_empty', 'cover_request', 'cover_answered', 'handover', 'field_request', 'field_request_decided',
  'swap_request', 'return_confirm', 'return_decided'));

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) طرق التحضير
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.attendance drop constraint attendance_source_check;
alter table public.attendance add constraint attendance_source_check check (source in ('device', 'correction', 'kiosk', 'qr'));
-- من أصدر الباركود الذي حضر به الموظف
alter table public.attendance add column verified_by uuid references public.profiles on delete set null;
-- "الباركود وحده" لا يطلب مكاناً ولا يحفظه؛ بقية المصادر تحفظه كما كانت
alter table public.attendance alter column check_in_lat drop not null,
  alter column check_in_lng drop not null,
  alter column check_in_distance_m drop not null;
alter table public.attendance add constraint attendance_location_check check (
  source = 'qr' or (check_in_lat is not null and check_in_lng is not null and check_in_distance_m is not null));

-- الطريقة المطفأة مرفوضة مهما كان المسار (الجوال، الكشك، الباركود)
create function app.attendance_method_check() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  if (new.source = 'device' and not app.att_method(new.company_id, 'location'))
     or (new.source = 'kiosk' and not app.att_method(new.company_id, 'kiosk'))
     or (new.source = 'qr' and not app.att_method(new.company_id, 'qr')) then
    raise exception 'method_disabled' using errcode = 'check_violation', hint = new.source;
  end if;
  return new;
end;
$fn$;
create trigger attendance_method_check before insert on public.attendance
  for each row execute function app.attendance_method_check();

-- الباركود الدوّار: بصمة الرمز فقط، صالح 45 ثانية والشاشة تجدده كل 30
create table app.attendance_qr (
  token_hash text primary key,
  company_id uuid not null references public.companies on delete cascade,
  site_id uuid not null references public.sites on delete cascade,
  issued_by uuid not null references public.profiles on delete cascade,
  expires_at timestamptz not null
);
create index attendance_qr_expiry_idx on app.attendance_qr (expires_at);
revoke all on app.attendance_qr from public, anon, authenticated;

create function public.attendance_qr_issue(p_site uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_token text := encode(extensions.gen_random_bytes(16), 'hex');
  v_exp timestamptz := now() + interval '45 seconds';
begin
  if v_company is null or p_site is null
     or not exists (select 1 from public.sites where id = p_site and company_id = v_company)
     or not (app.has_permission('attendance.manage', p_site) or app.has_permission('field.manage', p_site)) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform app.module_guard('attendance');
  if not app.att_method(v_company, 'qr') then
    raise exception 'method_disabled' using errcode = 'check_violation', hint = 'qr';
  end if;
  delete from app.attendance_qr where expires_at < now() - interval '1 minute';
  insert into app.attendance_qr (token_hash, company_id, site_id, issued_by, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), v_company, p_site, auth.uid(), v_exp);
  return jsonb_build_object('token', v_token, 'expires_at', v_exp, 'refresh_s', 30,
    'with_location', (select attendance -> 'methods' ->> 'qr' from public.company_settings where company_id = v_company) = 'with_location');
end;
$fn$;

-- الحضور بمسح باركود المشرف (وحده أو مع الموقع حسب إعداد الشركة)
create function public.attendance_check_in_qr(
  p_token text, p_lat double precision default null, p_lng double precision default null,
  p_accuracy numeric default null, p_position_age_s integer default 0
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_cfg jsonb;
  v_mode text;
  v_qr app.attendance_qr;
  v_site public.sites;
  v_today date;
  v_dist integer;
  v_lat double precision;
  v_lng double precision;
  v_acc numeric;
  v_flags text[] := '{}';
  v_prev public.attendance;
  v_at timestamptz := now();
  v_shift record;
  v_late integer := 0;
  v_id uuid;
begin
  if v_company is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform app.module_guard('attendance');
  select attendance into v_cfg from public.company_settings where company_id = v_company;
  v_mode := coalesce(v_cfg -> 'methods' ->> 'qr', 'off');
  if v_mode = 'off' then
    raise exception 'method_disabled' using errcode = 'check_violation', hint = 'qr';
  end if;
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then
    raise exception 'qr_invalid' using errcode = 'check_violation';
  end if;
  select * into v_qr from app.attendance_qr
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and company_id = v_company;
  if v_qr.token_hash is null then
    raise exception 'qr_invalid' using errcode = 'check_violation';
  end if;
  if v_qr.expires_at < now() then
    raise exception 'qr_expired' using errcode = 'check_violation';
  end if;
  if v_qr.issued_by = auth.uid() then
    raise exception 'qr_self' using errcode = 'check_violation';
  end if;
  select s.* into v_site from public.sites s
  where s.id = v_qr.site_id
    and exists (select 1 from public.memberships m where m.site_id = s.id and m.user_id = auth.uid() and m.active);
  if v_site.id is null then
    raise exception 'qr_wrong_site' using errcode = 'check_violation';
  end if;
  v_today := app.company_today(v_company);
  if (v_site.active_from is not null and v_today < v_site.active_from) or (v_site.active_to is not null and v_today > v_site.active_to) then
    raise exception 'site_inactive' using errcode = 'check_violation';
  end if;

  if v_mode = 'with_location' then
    if p_lat is null or p_lng is null or p_accuracy is null
       or p_accuracy > coalesce((v_cfg ->> 'max_accuracy_m')::numeric, 100) then
      raise exception 'low_accuracy' using errcode = 'check_violation', hint = coalesce(round(p_accuracy)::text, '');
    end if;
    v_dist := app.geofence_distance(v_site, p_lat, p_lng);
    if v_dist is null then
      raise exception 'site_location_missing' using errcode = 'check_violation';
    end if;
    if v_dist > 0 then
      raise exception 'outside_geofence' using errcode = 'check_violation', hint = v_dist::text;
    end if;
    v_lat := p_lat;
    v_lng := p_lng;
    v_acc := p_accuracy;
    if p_accuracy < 3 then
      v_flags := array_append(v_flags, 'mock_location');
    end if;
    if p_position_age_s > 120 then
      v_flags := array_append(v_flags, 'stale_position');
    end if;
  end if;

  update public.attendance set check_out_at = check_in_at + interval '16 hours'
  where user_id = auth.uid() and check_out_at is null and check_in_at <= now() - interval '16 hours';
  if exists (select 1 from public.attendance where user_id = auth.uid() and check_out_at is null) then
    raise exception 'already_checked_in' using errcode = 'unique_violation';
  end if;
  select * into v_prev from public.attendance where user_id = auth.uid() order by check_in_at desc limit 1;
  if v_prev.id is not null then
    v_at := greatest(v_at, coalesce(v_prev.check_out_at, v_prev.check_in_at));
  end if;

  select * into v_shift from app.current_shift(auth.uid(), v_site.id, v_at);
  if v_shift.shift_id is not null then
    v_late := greatest(0, floor(extract(epoch from (v_at - v_shift.starts_at)) / 60)::integer - coalesce((v_cfg ->> 'grace_minutes')::integer, 5));
  end if;

  insert into public.attendance (company_id, site_id, user_id, check_in_at, check_in_lat, check_in_lng, check_in_accuracy_m, check_in_distance_m,
    shift_id, late_minutes, flags, review, source, verified_by)
  values (v_company, v_site.id, auth.uid(), v_at, v_lat, v_lng, v_acc, v_dist, v_shift.shift_id, v_late,
    v_flags, case when cardinality(v_flags) > 0 then 'pending' else 'ok' end, 'qr', v_qr.issued_by)
  returning id into v_id;

  if cardinality(v_flags) > 0 then
    perform app.notify_permission(v_company, v_site.id, 'attendance.manage', 'attendance_review', null,
      jsonb_build_object('attendance', v_id, 'user', auth.uid(), 'name', app.person_name(auth.uid()), 'flags', v_flags));
  end if;
  perform app.bind_shift_tasks(v_site.id);
  return jsonb_build_object('id', v_id, 'late_minutes', v_late, 'flags', v_flags, 'shift', v_shift.shift_id,
    'verified_by', app.person_name(v_qr.issued_by));
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) تأكيد الرجوع من الاستراحة
-- ═══════════════════════════════════════════════════════════════════════════

create table public.return_confirmations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  site_id uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  -- بداية الاستراحة التي يرجع منها، ووقت ضغطه "رجعت" (يُحسب رجوعه منه عند التأكيد)
  break_at timestamptz not null,
  requested_at timestamptz not null default clock_timestamp(),
  mode text not null check (mode in ('supervisor', 'peer')),
  method text not null check (method in ('tap', 'scan')),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'cancelled')),
  confirmed_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  check ((status = 'pending') = (decided_at is null))
);
create unique index return_confirmations_pending_idx on public.return_confirmations (user_id) where status = 'pending';
create index return_confirmations_site_idx on public.return_confirmations (site_id, status);

alter table public.return_confirmations enable row level security;
create policy return_confirmations_select on public.return_confirmations for select to authenticated
  using (company_id = app.current_company_id() and app.module_enabled(company_id, 'shifts')
         and (user_id = auth.uid() or confirmed_by = auth.uid() or app.has_permission('field.manage')));
revoke insert, update, delete, truncate on public.return_confirmations from authenticated, anon;
create trigger return_confirmations_audit after insert or update or delete on public.return_confirmations
  for each row execute function app.audit_row();

-- باركود الراجع: يتغير كل 30 ثانية، صالح 45
create table app.return_tokens (
  token_hash text primary key,
  confirmation_id uuid not null references public.return_confirmations on delete cascade,
  expires_at timestamptz not null
);
create index return_tokens_confirmation_idx on app.return_tokens (confirmation_id);
revoke all on app.return_tokens from public, anon, authenticated;

-- الطلب ما زال قائماً: الشخص في الاستراحة نفسها
create function app.return_live(r public.return_confirmations) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select r.status = 'pending' and st.state = 'break' and st.since = r.break_at
  from app.staff_state(r.user_id, r.company_id) st
$fn$;

-- من يؤكد (مرآة canConfirmReturn): المشرف دائماً بضغطة أو مسح؛ والزميل في وضع "زميل" فقط —
-- عضو نشط في نفس الموقع وعلى رأس العمل، وبالطريقة التي اختارتها الشركة. لا أحد يؤكد لنفسه.
create function app.return_can_confirm(r public.return_confirmations, p_tap boolean) returns boolean
language plpgsql stable security definer set search_path = ''
as $fn$
begin
  if auth.uid() is null or auth.uid() = r.user_id or r.company_id is distinct from app.current_company_id() then
    return false;
  end if;
  if app.has_permission('field.manage', r.site_id) then
    return true;
  end if;
  if r.mode <> 'peer' or (p_tap and r.method <> 'tap') or (not p_tap and r.method <> 'scan') then
    return false;
  end if;
  return exists (select 1 from public.memberships m
                 where m.user_id = auth.uid() and m.company_id = r.company_id and m.site_id = r.site_id and m.active)
     and (select st.state from app.staff_state(auth.uid(), r.company_id) st) = 'on_duty';
end;
$fn$;

-- إشعار "أكّد رجوعي" بطريقة الضغطة: للمشرفين، أو لزملاء الموقع الحاضرين الآن
create function app.return_notify(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  r public.return_confirmations;
  v_data jsonb;
begin
  select * into r from public.return_confirmations where id = p_id;
  v_data := jsonb_build_object('id', r.id, 'user', r.user_id, 'name', app.person_name(r.user_id),
    'since', r.requested_at, 'mode', r.mode);
  if r.mode = 'supervisor' then
    perform app.notify_permission(r.company_id, r.site_id, 'field.manage', 'return_confirm', null, v_data);
  else
    perform app.notify_user(r.company_id, x.user_id, r.site_id, 'return_confirm', v_data)
    from (select m.user_id from public.memberships m
          cross join lateral app.staff_state(m.user_id, m.company_id) st
          where m.company_id = r.company_id and m.site_id = r.site_id and m.active
            and m.user_id <> r.user_id and st.state = 'on_duty'
          limit 20) x;
  end if;
end;
$fn$;

-- تنفيذ القرار: الرجوع يُسجَّل بوقت ضغطة "رجعت" لا وقت التأكيد
create function app.return_apply(r public.return_confirmations, p_accept boolean) returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  update public.return_confirmations
  set status = case when p_accept then 'confirmed' else 'rejected' end, confirmed_by = auth.uid(), decided_at = now()
  where id = r.id;
  delete from app.return_tokens where confirmation_id = r.id;
  if p_accept then
    insert into public.staff_status (company_id, site_id, user_id, status, source, at)
    values (r.company_id, r.site_id, r.user_id, 'back', 'device', greatest(r.requested_at, r.break_at));
  end if;
  perform app.notify_user(r.company_id, r.user_id, r.site_id, 'return_decided',
    jsonb_build_object('id', r.id, 'accepted', p_accept, 'by', app.person_name(auth.uid()), 'self', true));
end;
$fn$;

-- الحالة: الاستراحة المطفأة مرفوضة، و"رجعت" من الاستراحة ينشئ طلب تأكيد إن اختارته الشركة
create or replace function app.status_record(p_company uuid, p_site uuid, p_user uuid, p_status text, p_source text) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_state record;
  v_cfg jsonb := app.field_cfg(p_company);
  v_id uuid;
begin
  if not app.module_enabled(p_company, 'shifts') then
    raise exception 'module_disabled' using errcode = 'object_not_in_prerequisite_state', hint = 'shifts';
  end if;
  if p_status not in ('on_duty', 'break', 'off_site', 'back') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  if p_status = 'break' and not (v_cfg ->> 'break_enabled')::boolean then
    raise exception 'break_disabled' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('staff_status:' || p_user::text, 0));
  select * into v_state from app.staff_state(p_user, p_company);
  if p_status = 'on_duty' and app.module_enabled(p_company, 'attendance') and not v_state.checked_in then
    raise exception 'not_checked_in' using errcode = 'check_violation';
  end if;
  if not app.status_allowed(v_state.state, p_status) then
    raise exception 'invalid_transition' using errcode = 'check_violation', hint = v_state.state;
  end if;
  -- طلب قديم من استراحة سابقة لم يعد له معنى
  update public.return_confirmations set status = 'cancelled', decided_at = now()
  where user_id = p_user and status = 'pending' and break_at is distinct from
    (case when v_state.state = 'break' then v_state.since end);
  if p_status = 'back' and v_state.state = 'break' and p_source = 'device' and v_cfg ->> 'return_confirm' <> 'none' then
    select id into v_id from public.return_confirmations where user_id = p_user and status = 'pending';
    if v_id is null then
      insert into public.return_confirmations (company_id, site_id, user_id, break_at, mode, method)
      values (p_company, p_site, p_user, v_state.since, v_cfg ->> 'return_confirm', v_cfg ->> 'confirm_by')
      returning id into v_id;
      if v_cfg ->> 'confirm_by' = 'tap' then
        perform app.return_notify(v_id);
      end if;
    end if;
    return jsonb_build_object('state', 'break', 'since', v_state.since, 'pending_return', v_id);
  end if;
  -- الرجوع من الكشك يُعدّ مؤكداً: الموظف أدخل رمزه على جهاز الموقع
  if p_status = 'back' then
    update public.return_confirmations set status = 'cancelled', decided_at = now()
    where user_id = p_user and status = 'pending';
  end if;
  insert into public.staff_status (company_id, site_id, user_id, status, source)
  values (p_company, p_site, p_user, p_status, p_source);
  return jsonb_build_object('state', case p_status when 'back' then 'on_duty' else p_status end, 'since', clock_timestamp());
end;
$fn$;

create function public.return_confirm(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_user uuid;
  r public.return_confirmations;
begin
  perform app.module_guard('shifts');
  select user_id into v_user from public.return_confirmations where id = p_id and company_id = app.current_company_id();
  if v_user is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('staff_status:' || v_user::text, 0));
  select * into r from public.return_confirmations where id = p_id for update;
  if not app.return_live(r) then
    raise exception 'return_not_pending' using errcode = 'check_violation';
  end if;
  if p_accept is null or not app.return_can_confirm(r, true) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform app.return_apply(r, p_accept);
end;
$fn$;

-- الراجع يعرض باركوداً يتجدد؛ صاحب الطلب فقط
create function public.return_qr(p_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  r public.return_confirmations;
  v_token text := encode(extensions.gen_random_bytes(16), 'hex');
  v_exp timestamptz := now() + interval '45 seconds';
begin
  perform app.module_guard('shifts');
  select * into r from public.return_confirmations
  where id = p_id and user_id = auth.uid() and company_id = app.current_company_id();
  if r.id is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not app.return_live(r) or r.method <> 'scan' then
    raise exception 'return_not_pending' using errcode = 'check_violation';
  end if;
  delete from app.return_tokens where confirmation_id = r.id and expires_at < now();
  insert into app.return_tokens (token_hash, confirmation_id, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), r.id, v_exp);
  return jsonb_build_object('token', v_token, 'expires_at', v_exp, 'refresh_s', 30);
end;
$fn$;

-- المؤكِّد يمسح باركود الراجع بكاميرته
create function public.return_confirm_scan(p_token text) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_tok app.return_tokens;
  v_user uuid;
  r public.return_confirmations;
begin
  perform app.module_guard('shifts');
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then
    raise exception 'qr_invalid' using errcode = 'check_violation';
  end if;
  select t.* into v_tok from app.return_tokens t
  join public.return_confirmations c on c.id = t.confirmation_id and c.company_id = app.current_company_id()
  where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if v_tok.token_hash is null then
    raise exception 'qr_invalid' using errcode = 'check_violation';
  end if;
  if v_tok.expires_at < now() then
    raise exception 'qr_expired' using errcode = 'check_violation';
  end if;
  select user_id into v_user from public.return_confirmations where id = v_tok.confirmation_id;
  perform pg_advisory_xact_lock(hashtextextended('staff_status:' || v_user::text, 0));
  select * into r from public.return_confirmations where id = v_tok.confirmation_id for update;
  if not app.return_live(r) then
    raise exception 'return_not_pending' using errcode = 'check_violation';
  end if;
  if r.user_id = auth.uid() then
    raise exception 'qr_self' using errcode = 'check_violation';
  end if;
  if not app.return_can_confirm(r, false) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform app.return_apply(r, true);
  return jsonb_build_object('name', app.person_name(r.user_id));
end;
$fn$;

create function public.return_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('shifts');
  update public.return_confirmations set status = 'cancelled', decided_at = now()
  where id = p_id and user_id = auth.uid() and company_id = app.current_company_id() and status = 'pending';
  if not found then
    raise exception 'return_not_pending' using errcode = 'check_violation';
  end if;
  delete from app.return_tokens where confirmation_id = p_id;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) اللوحة وشاشة الموظف والكشك والمؤقت
-- ═══════════════════════════════════════════════════════════════════════════

-- اللوحة: الأصل كما هو + الإعدادات وطلبات الرجوع المنتظرة
alter function public.field_board(uuid, date) set schema app;
alter function app.field_board(uuid, date) rename to field_board_base;
revoke execute on function app.field_board_base(uuid, date) from public, anon, authenticated;

create function public.field_board(p_site uuid, p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.field_guard(p_site);
  v_cfg jsonb := app.field_cfg(v_company);
begin
  return app.field_board_base(p_site, p_day) || jsonb_build_object(
    'break_enabled', (v_cfg ->> 'break_enabled')::boolean,
    'return_confirm', v_cfg ->> 'return_confirm',
    'confirm_by', v_cfg ->> 'confirm_by',
    'qr', app.module_enabled(v_company, 'attendance') and app.att_method(v_company, 'qr')
          and (app.has_permission('attendance.manage', p_site) or app.has_permission('field.manage', p_site)),
    'returns', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'user', c.user_id, 'name', pr.full_name,
                  'requested_at', c.requested_at, 'mode', c.mode, 'method', c.method) order by c.requested_at), '[]')
                from public.return_confirmations c join public.profiles pr on pr.id = c.user_id
                where c.site_id = p_site and c.status = 'pending' and app.return_live(c)));
end;
$fn$;

-- شاشة الموظف: الأصل + الإعدادات وطلبه المنتظر وطلبات زملائه التي يقدر يؤكدها
alter function public.field_my_day() set schema app;
alter function app.field_my_day() rename to field_my_day_base;
revoke execute on function app.field_my_day_base() from public, anon, authenticated;

create function public.field_my_day() returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_base jsonb := app.field_my_day_base();
  v_company uuid := app.current_company_id();
  v_site uuid := app.my_site();
  v_cfg jsonb := app.field_cfg(v_company);
begin
  return v_base || jsonb_build_object(
    'break_enabled', (v_cfg ->> 'break_enabled')::boolean,
    'return_confirm', v_cfg ->> 'return_confirm',
    'confirm_by', v_cfg ->> 'confirm_by',
    'methods', jsonb_build_object('location', app.att_method(v_company, 'location'),
      'qr', coalesce((select attendance -> 'methods' ->> 'qr' from public.company_settings where company_id = v_company), 'off'),
      'kiosk', app.att_method(v_company, 'kiosk')),
    'pending_return', (select jsonb_build_object('id', c.id, 'requested_at', c.requested_at, 'mode', c.mode, 'method', c.method)
                       from public.return_confirmations c
                       where c.user_id = auth.uid() and c.status = 'pending' and app.return_live(c)),
    'confirm_requests', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', pr.full_name,
                           'requested_at', c.requested_at) order by c.requested_at), '[]')
                         from public.return_confirmations c join public.profiles pr on pr.id = c.user_id
                         where c.site_id = v_site and c.status = 'pending' and c.method = 'tap'
                           and app.return_live(c) and app.return_can_confirm(c, true)),
    -- يقدر يمسح باركود زميل راجع (زميل حاضر، أو مشرف)
    'can_scan_return', v_cfg ->> 'return_confirm' <> 'none'
       and (app.has_permission('field.manage', v_site)
            or (v_cfg ->> 'return_confirm' = 'peer' and v_cfg ->> 'confirm_by' = 'scan' and v_base ->> 'state' = 'on_duty')));
end;
$fn$;

-- الكشك: الاستراحة المطفأة تختفي، والحضور منه حسب طريقة "الجهاز المشترك"
create or replace function app.kiosk_person(k public.kiosks, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_day date := app.company_today(k.company_id);
  v_state record;
  v_shifts boolean := app.module_enabled(k.company_id, 'shifts');
  v_att boolean := app.module_enabled(k.company_id, 'attendance') and app.att_method(k.company_id, 'kiosk');
  v_break boolean := (app.field_cfg(k.company_id) ->> 'break_enabled')::boolean;
begin
  select * into v_state from app.staff_state(p_user, k.company_id);
  return jsonb_build_object(
    'user', p_user,
    'name', app.person_name(p_user),
    'state', v_state.state,
    'since', v_state.since,
    'checked_in', v_state.checked_in,
    'break_minutes', app.break_minutes(k.company_id),
    'break_enabled', v_break,
    'overdue', v_state.state = 'break' and v_state.since + make_interval(mins => app.break_minutes(k.company_id)) < now(),
    'can_check_in', v_att and k.lat is not null and not v_state.checked_in,
    'can_check_out', v_att and v_state.checked_in,
    'next', case when v_shifts then (
      select coalesce(jsonb_agg(s order by o), '[]') from unnest(array['on_duty', 'break', 'off_site', 'back']) with ordinality x(s, o)
      where app.status_allowed(v_state.state, s)
        and not (s = 'on_duty' and app.module_enabled(k.company_id, 'attendance') and not v_state.checked_in)
        and not (s = 'break' and not v_break)) else '[]' end,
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

-- المؤقت: لا تنبيه تجاوز لمن ضغط "رجعت" وينتظر التأكيد
create or replace function app.field_sweep() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  r record;
  n integer := 0;
begin
  delete from app.kiosk_sessions where expires_at < now();
  delete from app.attendance_qr where expires_at < now() - interval '1 minute';
  delete from app.return_tokens where expires_at < now() - interval '1 minute';

  for r in
    select s.* from (
      select distinct on (user_id) * from public.staff_status
      where at > now() - interval '16 hours' order by user_id, at desc
    ) s
    where s.status = 'break' and s.at + make_interval(mins => app.break_minutes(s.company_id)) < now()
      and app.module_enabled(s.company_id, 'shifts')
      and not exists (select 1 from public.return_confirmations c
                      where c.user_id = s.user_id and c.status = 'pending' and c.break_at = s.at)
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

-- الإشعارات الجديدة: فئة الحضور، وتفتح شاشة المؤكِّد أو الراجع
create or replace function app.notification_to_push() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_self boolean := coalesce((new.data ->> 'self')::boolean, false);
begin
  perform app.queue_push(new.company_id, new.user_id,
    case new.kind when 'escalation' then 'escalation' when 'precheck' then 'precheck'
                  when 'attendance_review' then 'attendance' when 'attendance_request' then 'attendance'
                  when 'attendance_decided' then 'attendance' when 'absent' then 'attendance'
                  when 'break_over' then 'attendance' when 'point_empty' then 'attendance'
                  when 'cover_request' then 'attendance' when 'cover_answered' then 'attendance'
                  when 'handover' then 'attendance' when 'field_request' then 'attendance'
                  when 'field_request_decided' then 'attendance' when 'swap_request' then 'attendance'
                  when 'return_confirm' then 'attendance' when 'return_decided' then 'attendance'
                  else 'schedule' end,
    new.kind, new.data,
    case when new.kind = 'precheck' then '/m/requests'
         when new.kind in ('attendance_review', 'attendance_request', 'absent') then '/console/attendance'
         when new.kind = 'attendance_decided' then '/m/attendance'
         when new.kind in ('cover_request', 'handover', 'field_request_decided', 'swap_request', 'return_decided')
              or (new.kind = 'break_over' and v_self)
              or (new.kind = 'return_confirm' and new.data ->> 'mode' = 'peer') then '/m/shift'
         when new.kind in ('point_empty', 'cover_answered', 'field_request', 'break_over', 'return_confirm') then '/m/field'
         when new.task_id is not null then '/m/tasks/' || new.task_id
         else '/m' end,
    new.kind || ':' || coalesce(new.task_id::text, new.id::text),
    new.kind in ('escalation', 'nobody_on_shift'));
  return null;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4) الصلاحيات على الدوال والبث المباشر
-- ═══════════════════════════════════════════════════════════════════════════

revoke execute on function app.att_method, app.field_cfg, app.attendance_method_check, app.return_live,
  app.return_can_confirm, app.return_notify, app.return_apply
  from public, anon, authenticated;

revoke execute on function public.field_settings_set, public.attendance_qr_issue, public.attendance_check_in_qr,
  public.return_confirm, public.return_qr, public.return_confirm_scan, public.return_cancel,
  public.field_board, public.field_my_day
  from public, anon;
grant execute on function public.field_settings_set, public.attendance_qr_issue, public.attendance_check_in_qr,
  public.return_confirm, public.return_qr, public.return_confirm_scan, public.return_cancel,
  public.field_board, public.field_my_day
  to authenticated;

alter publication supabase_realtime add table public.return_confirmations;
