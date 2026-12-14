-- التعميم لكل الشركات.
-- 1) وحدات الشركة: الجاهزية والقراءات والشفتات تُضاف للمخزون والحضور بالموقع والمحادثات والمعدات والجدولة.
--    الوحدة المطفأة تختفي من الواجهة، ودوالها ترفض بـ module_disabled، ومنطقها لا يعمل.
-- 2) سلسلة المراحل اليومية: مراحل مرتبطة بقوالب، يرى الجميع أين وصلت وسبب التأخير.
-- 3) حزم جديدة: مكاتب، برمجة، شحن وتوصيل، محطات.
-- 4) حماية السعة: مدة احتفاظ لكل شركة (السيلفي 90 يوماً، الصوت 30) يغيّرها مسؤول المنصة،
--    والحذف عبر مؤقت Cloudflare (Storage API بمفتاح الخدمة على الخادم فقط).

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) الوحدات
-- ═══════════════════════════════════════════════════════════════════════════

create function app.module_keys() returns text[]
language sql immutable set search_path = ''
as $fn$
  select array['inventory', 'readiness', 'readings', 'attendance', 'shifts', 'chat', 'assets', 'scheduling']
$fn$;

create function app.modules_valid(p jsonb) returns boolean
language sql immutable set search_path = ''
as $fn$
  select jsonb_typeof(p) = 'object' and not exists (
    select 1 from jsonb_each(p) e
    where e.key <> all (app.module_keys()) or jsonb_typeof(e.value) <> 'boolean')
$fn$;

update public.company_settings
set modules = '{"readiness": true, "readings": true, "shifts": true}'::jsonb || modules;
alter table public.company_settings
  alter column modules set default
    '{"inventory": true, "readiness": true, "readings": true, "attendance": true, "shifts": true, "chat": true, "assets": true, "scheduling": true}',
  add constraint company_settings_modules_valid check (app.modules_valid(modules));

-- يرفض الاستدعاء إن كانت الوحدة مطفأة في الشركة النشطة
create function app.module_guard(p_module text) returns void
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
begin
  if v_company is not null and not app.module_enabled(v_company, p_module) then
    raise exception 'module_disabled' using errcode = 'object_not_in_prerequisite_state', hint = p_module;
  end if;
end;
$fn$;

-- مسؤول المنصة يضبط الوحدات عند التجهيز (ومدير الشركة يغيّرها من إعداداته)
create or replace function public.platform_set_modules(p_company uuid, p_modules jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  if not app.modules_valid(p_modules) then
    raise exception 'invalid_modules' using errcode = '22023';
  end if;
  update public.company_settings set modules = modules || p_modules, updated_at = now()
  where company_id = p_company and company_id in (select id from public.companies where not is_demo);
  if not found then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
  perform app.platform_note('company.modules', p_company, jsonb_build_object('modules', p_modules));
end;
$$;

-- ── الجاهزية مطفأة: المتطلبات تُعدّ مستوفاة (إلا ترتيب المراحل)، بلا حجز ولا طلبات نقص ──
alter function app.evaluate_task(uuid) rename to evaluate_task_full;

create function app.evaluate_task(p_task uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_task public.tasks;
  v_outcome text;
begin
  select * into v_task from public.tasks where id = p_task;
  if app.module_enabled(v_task.company_id, 'readiness') then
    return app.evaluate_task_full(p_task);
  end if;
  update public.task_requirements set state = 'met', reason = 'module_off', shortage = 0
  where task_id = p_task and kind <> 'predecessor';
  update public.task_requirements r set
    state = case when p.status = 'completed' then 'met' else 'pending' end,
    reason = case when p.status = 'completed' then 'ok' else 'waiting_predecessor' end
  from public.tasks p
  where r.task_id = p_task and r.kind = 'predecessor' and p.id = r.predecessor_task_id;
  update public.task_requirements r set state = 'pending', reason = 'waiting_predecessor'
  where r.task_id = p_task and r.kind = 'predecessor' and r.predecessor_task_id is null;
  select case when bool_or(state = 'pending') then 'checking' else 'ready' end into v_outcome
  from public.task_requirements where task_id = p_task;
  return coalesce(v_outcome, 'ready');
end;
$fn$;

alter function app.reserve_task(uuid) rename to reserve_task_full;

create function app.reserve_task(p_task uuid) returns boolean
language plpgsql security definer set search_path = ''
as $fn$
begin
  if app.module_enabled((select company_id from public.tasks where id = p_task), 'readiness') then
    return app.reserve_task_full(p_task);
  end if;
  perform app.release_task(p_task);
  return true;
end;
$fn$;

-- ── القراءات مطفأة: القيمة خارج النطاق لا توقف المهمة ──
alter function app.form_check(jsonb, jsonb, uuid) rename to form_check_full;

create function app.form_check(p_form jsonb, p_values jsonb, p_task uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v jsonb := app.form_check_full(p_form, p_values, p_task);
begin
  if p_task is not null
     and not app.module_enabled((select company_id from public.tasks where id = p_task), 'readings') then
    select coalesce(jsonb_object_agg(key, value), '{}') into v from jsonb_each(v) where value <> '"out_of_range"';
  end if;
  return v;
end;
$fn$;

-- ── دوال الوحدات المطفأة ترفض: نغلّف الدالة القائمة بحارس بنفس التوقيع ──
-- (الأصل ينتقل لمخطط app باسم _core، فلا يتغير منطقه ولا صلاحياته الداخلية)
alter function public.task_override(uuid, text, text) set schema app;
alter function app.task_override(uuid, text, text) rename to task_override_core;
create function public.task_override(p_task uuid, p_reason text, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('readiness');
  perform app.task_override_core(p_task, p_reason, p_note);
end;
$fn$;

alter function public.task_record_permit(uuid, text, timestamptz) set schema app;
alter function app.task_record_permit(uuid, text, timestamptz) rename to task_record_permit_core;
create function public.task_record_permit(p_requirement uuid, p_ref text, p_valid_until timestamptz) returns text
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('readiness');
  return app.task_record_permit_core(p_requirement, p_ref, p_valid_until);
end;
$fn$;

alter function public.task_swap_asset(uuid, uuid) set schema app;
alter function app.task_swap_asset(uuid, uuid) rename to task_swap_asset_core;
create function public.task_swap_asset(p_requirement uuid, p_asset uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('readiness');
  return app.task_swap_asset_core(p_requirement, p_asset);
end;
$fn$;

alter function public.shortage_update(uuid, text) set schema app;
alter function app.shortage_update(uuid, text) rename to shortage_update_core;
create function public.shortage_update(p_request uuid, p_status text) returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('readiness');
  perform app.shortage_update_core(p_request, p_status);
end;
$fn$;

alter function public.report_out_of_range(date, date, uuid) set schema app;
alter function app.report_out_of_range(date, date, uuid) rename to report_out_of_range_core;
create function public.report_out_of_range(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('readings');
  return app.report_out_of_range_core(p_from, p_to, p_site);
end;
$fn$;

alter function public.report_attendance(date, date, uuid) set schema app;
alter function app.report_attendance(date, date, uuid) rename to report_attendance_core;
create function public.report_attendance(p_from date, p_to date, p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('attendance');
  return app.report_attendance_core(p_from, p_to, p_site);
end;
$fn$;

alter function public.attendance_day(uuid, date) set schema app;
alter function app.attendance_day(uuid, date) rename to attendance_day_core;
create function public.attendance_day(p_site uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('attendance');
  return app.attendance_day_core(p_site, p_day);
end;
$fn$;

revoke execute on function app.task_override_core, app.task_record_permit_core, app.task_swap_asset_core,
  app.shortage_update_core, app.report_out_of_range_core, app.report_attendance_core, app.attendance_day_core,
  app.evaluate_task_full, app.reserve_task_full, app.form_check_full, app.module_guard
  from public, anon, authenticated;
revoke execute on function public.task_override, public.task_record_permit, public.task_swap_asset,
  public.shortage_update, public.report_out_of_range, public.report_attendance, public.attendance_day
  from public, anon;
grant execute on function public.task_override, public.task_record_permit, public.task_swap_asset,
  public.shortage_update, public.report_out_of_range, public.report_attendance, public.attendance_day
  to authenticated;

-- ── الشفتات مطفأة: لا تُكتب، ولا تحسب التأخير في الحضور ──
drop policy shifts_write on public.shifts;
drop policy shift_members_write on public.shift_members;
create policy shifts_write on public.shifts for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('schedule.manage'))
  with check (company_id = app.current_company_id() and app.has_permission('schedule.manage')
              and app.module_enabled(company_id, 'shifts'));
create policy shift_members_write on public.shift_members for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('schedule.manage'))
  with check (company_id = app.current_company_id() and app.has_permission('schedule.manage')
              and app.module_enabled(company_id, 'shifts'));

create or replace function app.current_shift(p_user uuid, p_site uuid, p_at timestamptz)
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
      and app.module_enabled(sh.company_id, 'shifts')
  )
  select id, starts_at, ends_at from cand
  where p_at between starts_at - interval '2 hours' and ends_at
  order by abs(extract(epoch from (p_at - starts_at))) limit 1
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) سلسلة المراحل اليومية
-- ═══════════════════════════════════════════════════════════════════════════

create table public.chains (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  -- فارغ = كل المواقع
  site_id uuid,
  name public.i18n_text not null,
  position integer not null default 0,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id)
);
create index chains_company_idx on public.chains (company_id, active, position);

create table public.chain_stages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  chain_id uuid not null,
  position integer not null check (position between 0 and 11),
  template_id uuid not null,
  unique (chain_id, position),
  unique (chain_id, template_id),
  foreign key (company_id, chain_id) references public.chains (company_id, id) on delete cascade,
  foreign key (company_id, template_id) references public.templates (company_id, id)
);

alter table public.chains enable row level security;
alter table public.chain_stages enable row level security;
-- يراها كل أعضاء الشركة؛ الكتابة عبر الدوال فقط (template.manage)
create policy chains_select on public.chains for select to authenticated
  using (company_id = app.current_company_id());
create policy chain_stages_select on public.chain_stages for select to authenticated
  using (company_id = app.current_company_id());
revoke insert, update, delete, truncate on public.chains, public.chain_stages from authenticated, anon;
create trigger chains_audit after insert or update or delete on public.chains
  for each row execute function app.audit_row();
create trigger chain_stages_audit after insert or update or delete on public.chain_stages
  for each row execute function app.audit_row();

-- حالة المرحلة (مرآتها chainStageState في packages/domain):
-- none بلا مهام اليوم، done كلها منجزة، blocked متوقفة، late متأخرة، active جارية،
-- waiting تنتظر ما قبلها، pending لم تبدأ بعد
create function app.chain_stage_state(
  p_total integer, p_done integer, p_active integer, p_blocked integer, p_late integer, p_prev_open boolean
) returns text
language sql immutable set search_path = ''
as $fn$
  select case
    when p_total = 0 then 'none'
    when p_done >= p_total then 'done'
    when p_blocked > 0 then 'blocked'
    when p_late > 0 then 'late'
    when p_active > 0 or p_done > 0 then 'active'
    when p_prev_open then 'waiting'
    else 'pending' end
$fn$;

create function public.chain_save(
  p_chain uuid, p_name jsonb, p_site uuid, p_templates uuid[]
) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_id uuid := p_chain;
  v_n integer := coalesce(cardinality(p_templates), 0);
begin
  if v_company is null or not app.has_permission('template.manage') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_name) <> 'object' or length(btrim(coalesce(p_name ->> 'ar', p_name ->> 'en', ''))) not between 1 and 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if v_n not between 2 and 12 or (select count(distinct x) from unnest(p_templates) x) <> v_n then
    raise exception 'invalid_stages' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_templates) x
             where not exists (select 1 from public.templates t where t.id = x and t.company_id = v_company)) then
    raise exception 'invalid_stages' using errcode = '22023';
  end if;
  if p_site is not null and not exists (select 1 from public.sites s where s.id = p_site and s.company_id = v_company) then
    raise exception 'invalid_site' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.chains (company_id, site_id, name, position, created_by)
    values (v_company, p_site, p_name,
            coalesce((select max(position) + 1 from public.chains where company_id = v_company), 0), auth.uid())
    returning id into v_id;
  else
    update public.chains set name = p_name, site_id = p_site
    where id = v_id and company_id = v_company and active;
    if not found then
      raise exception 'chain_not_found' using errcode = 'P0002';
    end if;
    delete from public.chain_stages where chain_id = v_id;
  end if;
  insert into public.chain_stages (company_id, chain_id, position, template_id)
  select v_company, v_id, n - 1, x from unnest(p_templates) with ordinality u(x, n);
  return v_id;
end;
$fn$;

create function public.chain_archive(p_chain uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  if app.current_company_id() is null or not app.has_permission('template.manage') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  update public.chains set active = false where id = p_chain and company_id = app.current_company_id() and active;
  if not found then
    raise exception 'chain_not_found' using errcode = 'P0002';
  end if;
end;
$fn$;

-- السلسلة اليوم: لكل مرحلة عدد المهام وحالتها وسبب التأخير. يراها كل عضو (أرقام وأسباب فقط)
create function public.chain_today(p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_day date;
  v_out jsonb := '[]';
  c record;
  s record;
  v_stages jsonb;
  v_prev_open boolean;
  v_state text;
  v_reason text;
  v_reached integer;
  v_pos integer;
begin
  if v_company is null or not exists (
    select 1 from public.memberships m where m.company_id = v_company and m.user_id = auth.uid() and m.active
  ) and not app.platform_can_read(v_company) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  v_day := app.company_today(v_company);

  for c in
    select ch.* from public.chains ch
    where ch.company_id = v_company and ch.active
      and (p_site is null or ch.site_id is null or ch.site_id = p_site)
    order by ch.position, ch.created_at
  loop
    v_stages := '[]';
    v_prev_open := false;
    v_reached := null;
    v_pos := 0;
    for s in
      select st.id, st.position, st.template_id, tp.name,
        count(t.id)::int as total,
        count(t.id) filter (where t.status = 'completed')::int as done,
        count(t.id) filter (where t.status in ('in_progress', 'pending_approval'))::int as active,
        count(t.id) filter (where t.status = 'blocked' or (t.flagged and t.status = 'in_progress'))::int as blocked,
        count(t.id) filter (where t.status not in ('completed', 'pending_approval') and t.due_at < now())::int as late,
        bool_or(t.flagged) as flagged,
        min(t.due_at) as first_due,
        max(t.completed_at) as last_done,
        (select r.reason from public.task_requirements r
          where r.task_id = any (array_agg(t.id) filter (where t.status = 'blocked')) and r.state = 'missing'
          group by r.reason order by count(*) desc, r.reason limit 1) as top_reason
      from public.chain_stages st
      join public.templates tp on tp.id = st.template_id
      left join public.template_versions tv on tv.template_id = st.template_id
      left join public.tasks t on t.template_version_id = tv.id and t.company_id = v_company
        and t.status <> 'cancelled'
        and app.task_day(v_company, t.due_at) = v_day
        and (coalesce(c.site_id, p_site) is null or t.site_id = coalesce(c.site_id, p_site))
      where st.chain_id = c.id
      group by st.id, st.position, st.template_id, tp.name
      order by st.position
    loop
      v_state := app.chain_stage_state(s.total, s.done, s.active, s.blocked, s.late, v_prev_open);
      v_reason := case v_state
        when 'blocked' then coalesce(s.top_reason, case when s.flagged then 'flagged' end, 'blocked')
        when 'late' then 'overdue'
        when 'waiting' then 'waiting_previous'
        else null end;
      if v_reached is null and v_state not in ('done', 'none') then
        v_reached := v_pos;
      end if;
      v_stages := v_stages || jsonb_build_object(
        'id', s.id, 'position', s.position, 'template_id', s.template_id, 'name', s.name,
        'total', s.total, 'done', s.done, 'active', s.active, 'blocked', s.blocked, 'late', s.late,
        'state', v_state, 'reason', v_reason, 'first_due', s.first_due,
        'finished_at', case when v_state = 'done' then s.last_done end);
      if v_state not in ('done', 'none') then
        v_prev_open := true;
      end if;
      v_pos := v_pos + 1;
    end loop;
    v_out := v_out || jsonb_build_object(
      'id', c.id, 'name', c.name, 'site_id', c.site_id, 'day', v_day,
      -- أول مرحلة لم تكتمل؛ فارغ = اكتملت السلسلة (أو لا مهام فيها اليوم)
      'reached', v_reached, 'stages', v_stages);
  end loop;
  return v_out;
end;
$fn$;

revoke execute on function public.chain_save, public.chain_archive, public.chain_today from public, anon;
grant execute on function public.chain_save, public.chain_archive, public.chain_today to authenticated;
revoke execute on function app.chain_stage_state from public, anon;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) الحزم الجديدة
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.companies drop constraint companies_pack_check;
alter table public.companies add constraint companies_pack_check check (pack in (
  'catering', 'field_ops', 'facilities', 'offices', 'software', 'logistics', 'stations', 'general', 'blank'));

create or replace function public.create_company(
  p_name text, p_business_type text, p_sites jsonb, p_work_hours jsonb,
  p_seat_limit integer default null, p_pack text default 'blank', p_welcome text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_name text := trim(coalesce(p_name, ''));
  v_company uuid;
  v_s jsonb;
begin
  if length(v_name) not between 2 and 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if jsonb_typeof(p_sites) <> 'array' or jsonb_array_length(p_sites) not between 1 and 20 then
    raise exception 'invalid_sites' using errcode = '22023';
  end if;
  if not app.work_hours_valid(p_work_hours) then
    raise exception 'invalid_hours' using errcode = '22023';
  end if;
  if p_pack not in ('catering', 'field_ops', 'facilities', 'offices', 'software', 'logistics', 'stations', 'blank') then
    raise exception 'invalid_pack' using errcode = '22023';
  end if;

  insert into public.companies (name, business_type, pack, created_by, seat_limit)
  values (jsonb_build_object('ar', v_name, 'en', v_name), p_business_type, p_pack, v_admin, p_seat_limit)
  returning id into v_company;

  update public.company_settings set
    work_hours = p_work_hours,
    welcome_note = case when nullif(trim(p_welcome), '') is not null
                        then jsonb_build_object('ar', left(trim(p_welcome), 1500), 'en', left(trim(p_welcome), 1500)) end
  where company_id = v_company;

  for v_s in select * from jsonb_array_elements(p_sites) loop
    if length(trim(coalesce(v_s ->> 'name', ''))) not between 1 and 80
       or coalesce(v_s ->> 'kind', 'other') not in ('kitchen', 'camp', 'station', 'depot', 'office', 'other') then
      raise exception 'invalid_sites' using errcode = '22023';
    end if;
    insert into public.sites (company_id, name, kind)
    values (v_company, jsonb_build_object('ar', trim(v_s ->> 'name'), 'en', trim(v_s ->> 'name')), coalesce(v_s ->> 'kind', 'other'));
  end loop;

  insert into public.company_access_grants (company_id, kind, granted_by, expires_at)
  values (v_company, 'setup', v_admin, now() + interval '7 days');
  perform app.install_intro_template(v_company);
  return v_company;
end;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4) مدة الاحتفاظ بالملفات
-- ═══════════════════════════════════════════════════════════════════════════

create table public.company_retention (
  company_id uuid primary key references public.companies on delete cascade,
  selfie_days integer not null default 90 check (selfie_days between 7 and 3650),
  voice_days integer not null default 30 check (voice_days between 7 and 3650),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.company_retention enable row level security;
-- مدير الإعدادات يراها؛ ويغيّرها مسؤول المنصة فقط (platform_set_retention)
create policy company_retention_select on public.company_retention for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('settings.manage'));
revoke insert, update, delete, truncate on public.company_retention from authenticated, anon;
create trigger company_retention_audit after insert or update or delete on public.company_retention
  for each row execute function app.audit_row();

create function app.retention_days(p_company uuid, p_kind text) returns integer
language sql stable security definer set search_path = ''
as $fn$
  select coalesce(
    (select case p_kind when 'selfie' then r.selfie_days when 'voice' then r.voice_days end
     from public.company_retention r where r.company_id = p_company),
    case p_kind when 'selfie' then 90 when 'voice' then 30 end)
$fn$;

-- المخازن التي تُحذف ملفاتها القديمة، ومجلدها الأول رقم الشركة (الصوت يُضاف في المرحلة 19)
create table app.retention_buckets (
  bucket text primary key,
  kind text not null check (kind in ('selfie', 'voice'))
);
insert into app.retention_buckets values ('attendance-photos', 'selfie');

-- سجل كل دفعة حذف (لمسؤول المنصة: كم ملفاً حُذف ومتى)
create table app.retention_runs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  bucket text not null,
  company_id uuid,
  files integer not null
);
create index retention_runs_company_idx on app.retention_runs (company_id, at desc);

alter table public.attendance add column selfie_purged_at timestamptz;

-- الملفات المستحقة للحذف (الأقدم أولاً). مفتاح الخدمة فقط: يستدعيها مؤقت الخادم ثم يحذف عبر Storage API
create function public.retention_due(p_limit integer default 500)
returns table (bucket text, name text, company_id uuid)
language sql stable security definer set search_path = ''
as $fn$
  select o.bucket_id, o.name, c.id
  from storage.objects o
  join app.retention_buckets rb on rb.bucket = o.bucket_id
  join public.companies c on c.id::text = (storage.foldername(o.name))[1]
  where o.created_at < now() - make_interval(days => app.retention_days(c.id, rb.kind))
  order by o.created_at
  limit least(greatest(coalesce(p_limit, 500), 1), 1000)
$fn$;

-- بعد الحذف من المخزن: تُمسح الإشارات للملفات المحذوفة ويُسجّل العدد لكل شركة
create function public.retention_mark_purged(p_bucket text, p_names text[]) returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_n integer := 0;
begin
  if not exists (select 1 from app.retention_buckets where bucket = p_bucket) then
    raise exception 'invalid_bucket' using errcode = '22023';
  end if;
  if p_bucket = 'attendance-photos' then
    update public.attendance set selfie_path = null, selfie_purged_at = now()
    where selfie_path = any (p_names);
  end if;
  insert into app.retention_runs (bucket, company_id, files)
  select p_bucket, c.id, count(*)
  from unnest(p_names) n
  join public.companies c on c.id::text = split_part(n, '/', 1)
  group by c.id;
  get diagnostics v_n = row_count;
  return coalesce(cardinality(p_names), 0);
end;
$fn$;

create function public.platform_set_retention(p_company uuid, p_selfie_days integer, p_voice_days integer) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
begin
  if p_selfie_days not between 7 and 3650 or p_voice_days not between 7 and 3650 then
    raise exception 'invalid_retention' using errcode = '22023';
  end if;
  if not exists (select 1 from public.companies where id = p_company and not is_demo) then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
  insert into public.company_retention (company_id, selfie_days, voice_days, updated_at, updated_by)
  values (p_company, p_selfie_days, p_voice_days, now(), v_admin)
  on conflict (company_id) do update set selfie_days = excluded.selfie_days, voice_days = excluded.voice_days,
    updated_at = now(), updated_by = v_admin;
  perform app.platform_note('company.retention', p_company,
    jsonb_build_object('selfie_days', p_selfie_days, 'voice_days', p_voice_days));
end;
$$;

-- لصفحة الشركة في لوحة المنصة: المدة الحالية، وما حُذف آخر 30 يوماً
create function public.platform_retention(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  return jsonb_build_object(
    'selfie_days', app.retention_days(p_company, 'selfie'),
    'voice_days', app.retention_days(p_company, 'voice'),
    'purged_30d', (select coalesce(sum(files), 0) from app.retention_runs
                   where company_id = p_company and at > now() - interval '30 days'),
    'last_purge', (select max(at) from app.retention_runs where company_id = p_company));
end;
$$;

revoke execute on function public.retention_due, public.retention_mark_purged from public, anon, authenticated;
grant execute on function public.retention_due, public.retention_mark_purged to service_role;
revoke execute on function public.platform_set_retention, public.platform_retention from public, anon;
grant execute on function public.platform_set_retention, public.platform_retention to authenticated;
revoke execute on function app.retention_days, app.modules_valid, app.module_keys from public, anon;
-- قيد صحة الوحدات يُفحص بصلاحية من يكتب الإعدادات (المدير من صفحة الشركة)، فدالته مسموحة للمسجّلين
grant execute on function app.modules_valid, app.module_keys to authenticated, service_role;
revoke all on app.retention_buckets, app.retention_runs from public, anon, authenticated;
