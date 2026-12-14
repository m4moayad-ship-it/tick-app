-- بدون إنترنت والمزامنة (ARCHITECTURE §7)
-- كل عملية من الجوال تحمل مفتاحاً فريداً (UUIDv7) ووقت حدوثها في الجهاز. offline_apply ينفّذها مرة واحدة فقط:
-- التكرار (انقطع الرد، أو أرسلها المتصفح وعامل الخدمة معاً) يرجع النتيجة المحفوظة. الخادم هو المرجع: العملية
-- المرفوضة ترجع بخطئها ليشرحه الجوال. وقت الجهاز يُقبل لما يحدث في الأنفاق والمواقع البعيدة، محصوراً بين
-- الآن و48 ساعة مضت.

-- ── سجل العمليات المنفّذة ─────────────────────────────────────────────────────────
create table app.offline_ops (
  user_id uuid not null references auth.users on delete cascade,
  key uuid not null,
  op text not null,
  client_at timestamptz,
  result jsonb,
  applied_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index offline_ops_applied_idx on app.offline_ops (applied_at);

-- وقت العملية: وقت الجهاز إن أُرسل من صندوق الصادر، محصوراً بين الآن و48 ساعة مضت (مرآة packages/domain/src/offline.ts)
create function app.op_now() returns timestamptz
language sql stable set search_path = ''
as $fn$
  select case
    when coalesce(current_setting('app.op_at', true), '') = '' then now()
    else least(now(), greatest(current_setting('app.op_at', true)::timestamptz, now() - interval '48 hours'))
  end
$fn$;

-- العملية حدثت بلا اتصال: وقتها أقدم من دقيقتين عند وصولها
create function app.op_offline() returns boolean
language sql stable set search_path = ''
as $fn$
  select app.op_now() < now() - interval '2 minutes'
$fn$;
grant execute on function app.op_now(), app.op_offline() to authenticated, service_role;

-- ── المنفّذ الوحيد للعمليات المؤجلة ────────────────────────────────────────────────
create function public.offline_apply(p_key uuid, p_op text, p_args jsonb default '{}', p_client_at timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  a jsonb := coalesce(p_args, '{}');
  v_prev app.offline_ops;
  v_res jsonb;
begin
  if auth.uid() is null or p_key is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  -- نفس المفتاح من المتصفح وعامل الخدمة معاً: الثاني ينتظر الأول ثم يجد نتيجته
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_key::text, 0));
  select * into v_prev from app.offline_ops where user_id = auth.uid() and key = p_key;
  if found then
    return jsonb_build_object('result', v_prev.result, 'replayed', true);
  end if;

  perform set_config('app.op_at', coalesce(p_client_at::text, ''), true);
  if p_op = 'task_register_photo' then
    v_res := public.task_register_photo(
      p_task => (a ->> 'task')::uuid, p_purpose => a ->> 'purpose', p_path => a ->> 'path',
      p_sha256 => a ->> 'sha256', p_dhash => a ->> 'dhash', p_taken_at => (a ->> 'taken_at')::timestamptz,
      p_step_position => (a ->> 'step')::integer, p_lat => (a ->> 'lat')::double precision,
      p_lng => (a ->> 'lng')::double precision, p_accuracy => (a ->> 'accuracy')::double precision,
      p_id => (a ->> 'id')::uuid);
  elsif p_op = 'task_complete_step' then
    v_res := public.task_complete_step(
      p_task => (a ->> 'task')::uuid, p_position => (a ->> 'position')::integer,
      p_values => coalesce(a -> 'values', '{}'), p_photo => (a ->> 'photo')::uuid);
  elsif p_op = 'task_submit' then
    perform public.task_submit(p_task => (a ->> 'task')::uuid, p_final_photo => (a ->> 'final_photo')::uuid);
  elsif p_op = 'chat_send' then
    v_res := to_jsonb(public.chat_send(
      p_conversation => (a ->> 'conversation')::uuid, p_body => a ->> 'body', p_photo_path => a ->> 'photo_path',
      p_mentions => coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(a -> 'mentions') x), '{}'),
      p_urgent => coalesce((a ->> 'urgent')::boolean, false), p_client_id => (a ->> 'client_id')::uuid));
  elsif p_op = 'attendance_check_in' then
    v_res := public.attendance_check_in(
      p_lat => (a ->> 'lat')::double precision, p_lng => (a ->> 'lng')::double precision,
      p_accuracy => (a ->> 'accuracy')::numeric, p_simulated => coalesce((a ->> 'simulated')::boolean, false),
      p_position_age_s => coalesce((a ->> 'position_age_s')::integer, 0), p_selfie_path => a ->> 'selfie_path');
  elsif p_op = 'attendance_check_out' then
    v_res := public.attendance_check_out(p_lat => (a ->> 'lat')::double precision, p_lng => (a ->> 'lng')::double precision);
  elsif p_op = 'attendance_request' then
    v_res := to_jsonb(public.attendance_request(
      p_kind => a ->> 'kind', p_check_in_at => (a ->> 'check_in_at')::timestamptz,
      p_check_out_at => (a ->> 'check_out_at')::timestamptz, p_attendance => (a ->> 'attendance')::uuid,
      p_reason => a ->> 'reason'));
  elsif p_op = 'asset_report' then
    perform public.asset_report(p_asset => (a ->> 'asset')::uuid, p_kind => a ->> 'kind', p_note => a ->> 'note');
  else
    raise exception 'unknown_operation' using errcode = 'check_violation';
  end if;
  perform set_config('app.op_at', '', true);

  insert into app.offline_ops (user_id, key, op, client_at, result) values (auth.uid(), p_key, p_op, p_client_at, v_res);
  return jsonb_build_object('result', v_res, 'replayed', false);
end;
$fn$;
grant execute on function public.offline_apply to authenticated;
revoke execute on function public.offline_apply from anon;

-- المفاتيح تُحفظ 30 يوماً (أطول بكثير من أي انقطاع)
select cron.schedule('offline-ops-cleanup', '23 3 * * *', $$delete from app.offline_ops where applied_at < now() - interval '30 days'$$);

-- ── تسجيل الصورة بمعرّف من الجوال (الصورة تُلتقط بلا اتصال وتشير إليها الخطوة قبل رفعها) ────────
drop function public.task_register_photo(uuid, text, text, text, text, timestamptz, integer, double precision, double precision, double precision);

create function public.task_register_photo(
  p_task uuid, p_purpose text, p_path text, p_sha256 text, p_dhash text, p_taken_at timestamptz,
  p_step_position integer default null, p_lat double precision default null, p_lng double precision default null,
  p_accuracy double precision default null, p_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
  v_dup uuid;
  v_id uuid;
begin
  if not (app.is_task_doer(v) or app.has_site_permission('task.approve', v.site_id)) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.status in ('completed', 'cancelled') then
    raise exception 'transition_not_allowed' using errcode = 'check_violation';
  end if;
  if split_part(p_path, '/', 1) <> v.company_id::text or split_part(p_path, '/', 2) <> v.id::text then
    raise exception 'invalid_path' using errcode = 'check_violation';
  end if;
  select ph.id into v_dup from public.task_photos ph
  where ph.company_id = v.company_id and ph.created_at > now() - interval '60 days'
    and (ph.sha256 = lower(p_sha256)
         or (p_purpose <> 'signature' and ph.purpose <> 'signature'
             and bit_count(('x' || ph.dhash)::bit(64) # ('x' || lower(p_dhash))::bit(64)) <= 6))
  order by ph.created_at desc limit 1;

  insert into public.task_photos (id, company_id, task_id, step_position, purpose, path, sha256, dhash, taken_at, lat, lng, accuracy_m, taken_by, duplicate_of)
  values (coalesce(p_id, gen_random_uuid()), v.company_id, v.id, p_step_position, p_purpose, p_path, lower(p_sha256), lower(p_dhash),
          least(p_taken_at, now()), p_lat, p_lng, p_accuracy, auth.uid(), v_dup)
  returning id into v_id;
  if v_dup is not null then
    perform app.task_event(v, 'photo', null, null, 'duplicate', null, jsonb_build_object('photo', v_id, 'duplicate_of', v_dup));
  end if;
  return jsonb_build_object('id', v_id, 'duplicate_of', v_dup);
end;
$fn$;

-- ── الخطوة والإرسال بوقت حدوثهما في الجهاز ─────────────────────────────────────────
create or replace function public.task_complete_step(p_task uuid, p_position integer, p_values jsonb default '{}', p_photo uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
  v_step public.task_steps;
  v_check jsonb;
  v_errors jsonb;
  v_out text[];
  v_at timestamptz;
begin
  if v.status <> 'in_progress' then
    raise exception 'transition_not_allowed' using errcode = 'check_violation';
  end if;
  if not app.is_task_doer(v) or not app.has_site_permission('task.execute', v.site_id) then
    raise exception 'not_assignee' using errcode = 'insufficient_privilege';
  end if;
  if v.flagged then
    raise exception 'task_flagged' using errcode = 'check_violation';
  end if;
  select * into v_step from public.task_steps where task_id = p_task and position = p_position for update;
  if not found then
    raise exception 'step_not_found' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.task_steps where task_id = p_task and position < p_position and status <> 'done') then
    raise exception 'step_out_of_order' using errcode = 'check_violation';
  end if;
  if v_step.needs_photo and not exists (
    select 1 from public.task_photos where id = p_photo and task_id = p_task and purpose = 'step' and step_position = p_position) then
    raise exception 'photo_required' using errcode = 'check_violation';
  end if;

  v_check := app.form_check(v_step.form, coalesce(p_values, '{}'), p_task);
  select coalesce(jsonb_object_agg(key, value), '{}') into v_errors from jsonb_each(v_check) where value <> '"out_of_range"';
  if v_errors <> '{}' then
    raise exception 'invalid_form' using errcode = 'check_violation', hint = v_errors::text;
  end if;
  select coalesce(array_agg(key order by key), '{}') into v_out from jsonb_each(v_check) where value = '"out_of_range"';

  -- وقت الجهاز، ولا يسبق البدء ولا الخطوة السابقة
  select greatest(app.op_now(), coalesce(v.started_at, '-infinity'), coalesce(max(done_at), '-infinity'))
  into v_at from public.task_steps where task_id = p_task and done_at is not null;
  update public.task_steps set status = 'done', "values" = coalesce(p_values, '{}'), out_of_range = v_out,
    photo_id = p_photo, done_by = auth.uid(), done_at = v_at
  where id = v_step.id;
  perform app.task_event(v, 'step', null, null, null, null,
    jsonb_build_object('position', p_position, 'out_of_range', v_out) || case when app.op_offline() then jsonb_build_object('offline_at', v_at) else '{}' end);
  if cardinality(v_out) > 0 then
    update public.tasks set flagged = true where id = p_task;
    perform app.task_event(v, 'flag', null, null, 'out_of_range', null, jsonb_build_object('position', p_position, 'fields', v_out));
  end if;
  return jsonb_build_object('out_of_range', to_jsonb(v_out));
end;
$fn$;

create or replace function public.task_submit(p_task uuid, p_final_photo uuid default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
  v_at timestamptz;
begin
  if not app.is_task_doer(v) then
    raise exception 'not_assignee' using errcode = 'insufficient_privilege';
  end if;
  perform app.check_transition(v.status, 'pending_approval', null, false);
  if v.flagged then
    raise exception 'task_flagged' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.task_steps where task_id = p_task and status <> 'done') then
    raise exception 'steps_incomplete' using errcode = 'check_violation';
  end if;
  if v.needs_final_photo and not exists (select 1 from public.task_photos where id = p_final_photo and task_id = p_task and purpose = 'final') then
    raise exception 'photo_required' using errcode = 'check_violation';
  end if;
  select greatest(app.op_now(), coalesce(max(done_at), '-infinity')) into v_at from public.task_steps where task_id = p_task;
  update public.tasks set status = 'pending_approval', submitted_at = v_at, approval_level = 1 where id = p_task;
  perform app.task_event(v, 'transition', 'in_progress', 'pending_approval', null, null,
    nullif(case when p_final_photo is not null then jsonb_build_object('photo', p_final_photo) else '{}' end
      || case when app.op_offline() then jsonb_build_object('offline_at', v_at) else '{}' end, '{}'::jsonb));
end;
$fn$;

-- ── الحضور بلا اتصال: بوقت الجهاز وعلامة "بدون اتصال" تذهب للمراجعة ─────────────────
create or replace function public.attendance_check_in(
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
  v_at timestamptz := app.op_now();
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
  if p_simulated and not exists (select 1 from public.companies where id = v_company and is_demo) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  v_today := app.company_today(v_company);
  if (v_site.active_from is not null and v_today < v_site.active_from) or (v_site.active_to is not null and v_today > v_site.active_to) then
    raise exception 'site_inactive' using errcode = 'check_violation';
  end if;
  select attendance into v_cfg from public.company_settings where company_id = v_company;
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

  select * into v_prev from public.attendance where user_id = auth.uid() order by check_in_at desc limit 1;
  -- وقت الجهاز لا يسبق آخر انصراف مسجّل
  if v_prev.id is not null then
    v_at := greatest(v_at, coalesce(v_prev.check_out_at, v_prev.check_in_at));
  end if;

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
      v_hours := greatest(extract(epoch from (v_at - coalesce(v_prev.check_out_at, v_prev.check_in_at))) / 3600, 1.0 / 60);
      if app.distance_m(coalesce(v_prev.check_out_lat, v_prev.check_in_lat), coalesce(v_prev.check_out_lng, v_prev.check_in_lng), p_lat, p_lng) / 1000.0 / v_hours > 250 then
        v_flags := array_append(v_flags, 'impossible_speed');
      end if;
    end if;
  end if;
  -- سُجّل في الجهاز بلا اتصال: الوقت من الجهاز، فيراجعه المشرف (ويُحسب حاضراً حتى يراجعه)
  if app.op_offline() then
    v_flags := array_append(v_flags, 'offline');
  end if;

  select * into v_shift from app.current_shift(auth.uid(), v_site.id, v_at);
  if v_shift.shift_id is not null then
    v_late := greatest(0, floor(extract(epoch from (v_at - v_shift.starts_at)) / 60)::integer - coalesce((v_cfg ->> 'grace_minutes')::integer, 5));
  end if;

  insert into public.attendance (company_id, site_id, user_id, check_in_at, check_in_lat, check_in_lng, check_in_accuracy_m, check_in_distance_m,
    simulated, shift_id, late_minutes, flags, review, selfie_path)
  values (v_company, v_site.id, auth.uid(), v_at, p_lat, p_lng, p_accuracy, v_dist, p_simulated, v_shift.shift_id, v_late,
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

create or replace function public.attendance_check_out(p_lat double precision default null, p_lng double precision default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.attendance;
  v_early integer := 0;
  v_ends timestamptz;
  v_site public.sites;
  v_at timestamptz;
begin
  select * into v from public.attendance
  where user_id = auth.uid() and company_id = app.current_company_id() and check_out_at is null for update;
  if v.id is null then
    raise exception 'not_checked_in' using errcode = 'no_data_found';
  end if;
  v_at := greatest(app.op_now(), v.check_in_at);
  if v.shift_id is not null then
    select ends_at into v_ends from app.current_shift(auth.uid(), v.site_id, v.check_in_at) where shift_id = v.shift_id;
    if v_ends is not null then
      v_early := greatest(0, floor(extract(epoch from (v_ends - v_at)) / 60)::integer);
    end if;
  end if;
  select * into v_site from public.sites where id = v.site_id;
  update public.attendance set check_out_at = v_at, early_minutes = v_early,
    check_out_lat = p_lat, check_out_lng = p_lng,
    check_out_distance_m = case when p_lat is not null then app.geofence_distance(v_site, p_lat, p_lng) end
  where id = v.id;
  return jsonb_build_object('id', v.id, 'early_minutes', v_early);
end;
$fn$;
