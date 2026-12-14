-- ═══════════════════════════════════════════════════════════════════════════
-- إدارة الفريق والصلاحيات
-- ترقية وتغيير الدور، أكثر من مالك، نقل الملكية، الإيقاف والطرد؛ آخر مالك محمي في القاعدة نفسها.
-- كل تغيير يمر بدوال ذرية تفحص النطاق (المشرف في موقعه أو فريقه فقط) ومنع التصعيد، ويُكتب في audit_log.
-- مرآة القواعد في packages/domain/src/team.ts
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1) صلاحيات جديدة تُشغّل وتُطفأ لكل دور ─────────────────────────────────────
insert into public.permissions (key, label) values
  ('task.create', '{"ar": "إنشاء المهام", "en": "Create tasks"}'),
  ('people.invite', '{"ar": "دعوة الموظفين", "en": "Invite people"}'),
  ('people.roles', '{"ar": "تغيير الأدوار والترقية", "en": "Change roles and promote"}'),
  ('people.suspend', '{"ar": "إيقاف الموظفين وإعادتهم", "en": "Suspend and reactivate people"}'),
  ('people.remove', '{"ar": "طرد الموظفين", "en": "Remove people"}');

-- كما كان قبلها: من يدير الجداول ينشئ المهام، ومن يدير الموظفين أو مدير الفرع يدعو ويرقّي ويوقف ويطرد.
-- والمشرف يدعو ويوقف في موقعه أو فريقه (لا يطرد ولا يغيّر الأدوار إلا إن شغّلها المالك).
insert into public.role_permissions (company_id, role_id, permission_key)
select rp.company_id, rp.role_id, 'task.create' from public.role_permissions rp where rp.permission_key = 'schedule.manage'
on conflict do nothing;
insert into public.role_permissions (company_id, role_id, permission_key)
select r.company_id, r.id, p.key
from public.roles r cross join (values ('people.invite'), ('people.roles'), ('people.suspend'), ('people.remove')) p(key)
where r.key in ('owner', 'branch_manager')
   or exists (select 1 from public.role_permissions x where x.role_id = r.id and x.permission_key = 'people.manage')
on conflict do nothing;
insert into public.role_permissions (company_id, role_id, permission_key)
select r.company_id, r.id, p.key
from public.roles r cross join (values ('people.invite'), ('people.suspend')) p(key)
where r.key = 'supervisor'
on conflict do nothing;

create or replace function app.provision_company() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_role uuid;
  v_def record;
begin
  insert into public.company_settings (company_id) values (new.id);

  for v_def in
    select * from (values
      ('owner', '{"ar": "المالك", "en": "Owner"}'::jsonb, array(select key from public.permissions)),
      ('branch_manager', '{"ar": "مدير الفرع", "en": "Branch manager"}'::jsonb,
        array(select key from public.permissions where key <> 'people.manage')),
      ('supervisor', '{"ar": "المشرف", "en": "Supervisor"}'::jsonb,
        array['task.view', 'task.execute', 'task.approve', 'task.cancel', 'readiness.override', 'inventory.view',
              'attendance.view', 'reports.view', 'people.approve', 'people.invite', 'people.suspend']),
      ('worker', '{"ar": "الموظف", "en": "Worker"}'::jsonb, array['task.view', 'task.execute']),
      ('warehouse_keeper', '{"ar": "أمين المستودع", "en": "Warehouse keeper"}'::jsonb,
        array['task.view', 'inventory.view', 'inventory.issue', 'inventory.manage']),
      ('auditor', '{"ar": "المدقق", "en": "Auditor"}'::jsonb,
        array['task.view', 'inventory.view', 'attendance.view', 'reports.view', 'audit.view'])
    ) as d(key, name, perms)
  loop
    insert into public.roles (company_id, key, name, is_system)
    values (new.id, v_def.key, v_def.name, true)
    returning id into v_role;
    insert into public.role_permissions (company_id, role_id, permission_key)
    select new.id, v_role, unnest(v_def.perms);
  end loop;
  return new;
end;
$$;

-- إنشاء المهام صار صلاحية مستقلة (كانت مع إدارة الجداول)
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
  if v_company is null or not app.has_site_permission('task.create', p_site) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return app.create_task(v_company, p_template, p_site, p_due_at, p_size, p_assignee, p_assignee_role, p_priority, p_title);
end;
$fn$;

-- ── 2) حالة العضوية: فعّالة، موقوفة (تعود بضغطة)، أو مطرودة (تعود بدعوة جديدة فقط) ─────
alter table public.memberships
  add column suspended_at timestamptz,
  add column removed_at timestamptz,
  add constraint memberships_state_check check (
    (not active or (suspended_at is null and removed_at is null))
    and (suspended_at is null or removed_at is null));

-- ── 3) النطاق ومنع التصعيد ────────────────────────────────────────────────────
-- مالك بعضوية فعّالة في الشركة النشطة (أو زيارة سارية لمسؤول المنصة، وكل فعلها مسجّل باسمه)
create function app.is_owner_member() returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.platform_visit_active() or exists (
    select 1 from public.memberships m join public.roles r on r.id = m.role_id
    where m.user_id = auth.uid() and m.active and m.company_id = app.current_company_id() and r.key = 'owner')
$$;

-- يملك الفاعل الصلاحية على عضو في هذا الموقع والقسم؟
-- إدارة الموظفين (people.manage) مع الصلاحية = كل الشركة. وإلا فالصلاحية في عضوية بنفس الموقع،
-- وإن كانت عضوية الفاعل في قسم فالعضو يجب أن يكون في نفس القسم (المشرف يدير فريقه أو موقعه فقط).
create function app.people_can(p_perm text, p_site uuid, p_department uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.platform_visit_active()
    or (app.member_can('people.manage') and app.member_can(p_perm))
    or exists (
      select 1 from public.memberships m
      join public.role_permissions rp on rp.role_id = m.role_id and rp.permission_key = p_perm
      where m.user_id = auth.uid() and m.active and m.company_id = app.current_company_id()
        and m.site_id = p_site
        and (m.department_id is null or m.department_id is not distinct from p_department))
$$;

-- كل صلاحيات الدور يملكها الفاعل نفسه: لا يمنح أحد ما لا يملك، ولا يمس من هو أعلى منه.
-- في موقع محدد تُحسب صلاحياته في ذلك الموقع فقط (مدير فرع في موقع ومشرف في آخر = مشرف هنا)،
-- إلا من يدير الموظفين فصلاحياته في الشركة كلها.
create function app.role_within_mine(p_role uuid, p_site uuid default null) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.platform_visit_active() or not exists (
    select 1 from public.role_permissions rp
    where rp.role_id = p_role
      and not (
        (p_site is null or app.member_can('people.manage')) and app.member_can(rp.permission_key)
        or exists (
          select 1 from public.memberships m
          join public.role_permissions x on x.role_id = m.role_id and x.permission_key = rp.permission_key
          where m.user_id = auth.uid() and m.active and m.company_id = app.current_company_id() and m.site_id = p_site)))
$$;

-- هل يبقى للشركة مالك فعّال غير هذه العضوية؟
create function app.other_owner_exists(p_company uuid, p_except uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m join public.roles r on r.id = m.role_id
    where m.company_id = p_company and m.active and r.key = 'owner' and m.id <> p_except)
$$;

-- يرجع سبب المنع (أو null إن كان مسموحاً) لفعل على عضوية. نفس الفحص للأزرار وللتنفيذ.
-- مرآته teamCheck في packages/domain/src/team.ts
create function app.team_check(p_m public.memberships, p_perm text) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when p_m.id is null or p_m.company_id is distinct from app.current_company_id() then 'member_not_found'
    when p_m.user_id = auth.uid() then 'self'
    when not (app.member_can(p_perm) or app.platform_visit_active()) then 'no_permission'
    when not app.people_can(p_perm, p_m.site_id, p_m.department_id) then 'out_of_scope'
    when app.is_owner_role(p_m.role_id) and not app.is_owner_member() then 'above_you'
    when not app.role_within_mine(p_m.role_id, p_m.site_id) then 'above_you'
    else null
  end
$$;

-- يقفل العضوية ويفحصها، ويرفع الخطأ المناسب
create function app.team_target(p_membership uuid, p_perm text) returns public.memberships
language plpgsql security definer set search_path = ''
as $$
declare
  v public.memberships;
  v_err text;
begin
  select * into v from public.memberships where id = p_membership and company_id = app.current_company_id() for update;
  v_err := app.team_check(v, p_perm);
  if v_err = 'member_not_found' then
    raise exception 'member_not_found' using errcode = 'P0002';
  elsif v_err is not null then
    raise exception '%', v_err using errcode = '42501';
  end if;
  -- قفل لكل شركة: تغييرات الملكية المتزامنة لا تترك الشركة بلا مالك
  perform pg_advisory_xact_lock(hashtextextended(v.company_id::text, 131));
  return v;
end;
$$;

-- يمكن إسناد الدور؟ الملكية للمالك فقط، وغيرها إن كانت كل صلاحياته عند الفاعل
create function app.role_assignable(p_role uuid, p_site uuid default null) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.roles r
    where r.id = p_role and r.company_id = app.current_company_id()
      and case when r.key = 'owner' then app.is_owner_member() else app.role_within_mine(r.id, p_site) end)
$$;

-- سطر واضح في سجل التدقيق (إضافة فقط) فوق سطر التغيير العام الذي يكتبه المشغّل
create function app.team_audit(p_m public.memberships, p_kind text, p_summary jsonb, p_diff jsonb) returns void
language sql security definer set search_path = ''
as $$
  select app.append_audit(p_m.company_id, auth.uid(), 'team', 'memberships', p_m.id::text, p_summary,
    jsonb_build_object('kind', p_kind, 'user_id', p_m.user_id, 'site_id', p_m.site_id) || coalesce(p_diff, '{}'))
$$;

alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('insert', 'update', 'delete', 'sign_in', 'override', 'custom', 'attendance_review', 'attendance_decide',
                    'account_deleted', 'platform_access', 'team'));

-- ── 4) آخر مالك محمي من أي طريق (حتى مفتاح الخدمة) ──────────────────────────────
create function app.keep_an_owner() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- حذف الشركة كلها (متسلسل) لا يُفحص
  if not exists (select 1 from public.companies c where c.id = old.company_id) then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.active and new.role_id = old.role_id then
    return null;
  end if;
  if not (old.active and app.is_owner_role(old.role_id)) then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(old.company_id::text, 131));
  if not app.other_owner_exists(old.company_id, old.id) then
    raise exception 'last_owner' using errcode = '23514';
  end if;
  return null;
end;
$$;
create trigger memberships_keep_owner after update of active, role_id or delete on public.memberships
for each row execute function app.keep_an_owner();

-- ── 5) الأفعال ──────────────────────────────────────────────────────────────────
-- تغيير الدور (ترقية أو تخفيض). الترقية للملكية من المالك فقط = أكثر من مالك
create function public.team_set_role(p_membership uuid, p_role uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.memberships := app.team_target(p_membership, 'people.roles');
  v_from jsonb;
  v_to jsonb;
begin
  if v.removed_at is not null then
    raise exception 'member_removed' using errcode = '22023';
  end if;
  if p_role = v.role_id then
    return;
  end if;
  if not app.role_assignable(p_role, v.site_id) then
    raise exception 'role_not_allowed' using errcode = '42501';
  end if;
  if v.active and app.is_owner_role(v.role_id) and not app.is_owner_role(p_role)
     and not app.other_owner_exists(v.company_id, v.id) then
    raise exception 'last_owner' using errcode = '23514';
  end if;
  select name into v_from from public.roles where id = v.role_id;
  select name into v_to from public.roles where id = p_role;
  update public.memberships set role_id = p_role where id = v.id;
  perform app.team_audit(v, 'role',
    jsonb_build_object('ar', 'تغيير الدور: ' || (v_from ->> 'ar') || ' ← ' || (v_to ->> 'ar'),
                       'en', 'Role changed: ' || coalesce(v_from ->> 'en', v_from ->> 'ar') || ' → ' || coalesce(v_to ->> 'en', v_to ->> 'ar')),
    jsonb_build_object('from_role', v.role_id, 'to_role', p_role));
  -- الموظف يعرف بدوره الجديد (بلغته في التطبيق)
  if v.active then
    insert into public.notifications (company_id, user_id, site_id, kind, data)
    values (v.company_id, v.user_id, v.site_id, 'role_changed', jsonb_build_object('role', v_to));
  end if;
end;
$$;

-- الإيقاف: يخرج من الشركة فوراً (الصلاحيات من القاعدة) ومن رمز الجلسة عند تجديده، ويحتفظ بمكانه
create function public.team_suspend(p_membership uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.memberships := app.team_target(p_membership, 'people.suspend');
  v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 300);
begin
  if not v.active then
    raise exception 'member_not_active' using errcode = '22023';
  end if;
  if app.is_owner_role(v.role_id) and not app.other_owner_exists(v.company_id, v.id) then
    raise exception 'last_owner' using errcode = '23514';
  end if;
  update public.memberships set active = false, suspended_at = now() where id = v.id;
  perform app.team_audit(v, 'suspend', '{"ar": "إيقاف عضو", "en": "Member suspended"}', jsonb_build_object('reason', v_reason));
end;
$$;

-- إعادة الموقوف (حد المقاعد يُفرض بمشغّل المقاعد)
create function public.team_reactivate(p_membership uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.memberships := app.team_target(p_membership, 'people.suspend');
begin
  if v.active or v.suspended_at is null then
    raise exception 'member_not_suspended' using errcode = '22023';
  end if;
  update public.memberships set active = true, suspended_at = null where id = v.id;
  perform app.team_audit(v, 'reactivate', '{"ar": "إعادة عضو موقوف", "en": "Member reactivated"}', null);
end;
$$;

-- الطرد: يخرج من الشركة ويُحرّر مقعده؛ عودته بدعوة جديدة فقط. السجل والمهام السابقة باقية
create function public.team_remove(p_membership uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.memberships := app.team_target(p_membership, 'people.remove');
  v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 300);
begin
  if v.removed_at is not null then
    raise exception 'member_removed' using errcode = '22023';
  end if;
  if v.active and app.is_owner_role(v.role_id) and not app.other_owner_exists(v.company_id, v.id) then
    raise exception 'last_owner' using errcode = '23514';
  end if;
  update public.memberships set active = false, suspended_at = null, removed_at = now() where id = v.id;
  update public.user_preferences set active_membership_id = null, updated_at = now()
  where user_id = v.user_id and active_membership_id = v.id;
  perform app.team_audit(v, 'remove', '{"ar": "طرد عضو من الشركة", "en": "Member removed from the company"}',
    jsonb_build_object('reason', v_reason));
end;
$$;

-- نقل الملكية: العضو يصير مالكاً، وكل عضويات المالك الحالي في الشركة تنتقل للدور المختار (افتراضياً مدير الفرع)
create function public.team_transfer_ownership(p_membership uuid, p_my_role uuid default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v public.memberships;
  v_owner uuid;
  v_mine uuid;
  r public.memberships;
begin
  -- من عضويته فقط (لا زيارة المنصة): الملكية قرار أهل الشركة
  select r2.id into v_owner from public.roles r2 where r2.company_id = v_company and r2.key = 'owner';
  if v_company is null or not exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid() and m.active and m.company_id = v_company and m.role_id = v_owner) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_company::text, 131));
  select * into v from public.memberships where id = p_membership and company_id = v_company for update;
  if v.id is null then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  if v.user_id = auth.uid() then
    raise exception 'self' using errcode = '42501';
  end if;
  if not v.active then
    raise exception 'member_not_active' using errcode = '22023';
  end if;
  if v.role_id = v_owner then
    raise exception 'already_owner' using errcode = '22023';
  end if;
  v_mine := coalesce(p_my_role, (select r2.id from public.roles r2 where r2.company_id = v_company and r2.key = 'branch_manager'));
  if v_mine = v_owner or not exists (select 1 from public.roles r2 where r2.id = v_mine and r2.company_id = v_company) then
    raise exception 'role_not_allowed' using errcode = '42501';
  end if;

  update public.memberships set role_id = v_owner where id = v.id;
  perform app.team_audit(v, 'ownership_in', '{"ar": "نقل الملكية: صار مالكاً", "en": "Ownership transferred: now an owner"}',
    jsonb_build_object('from_role', v.role_id, 'to_role', v_owner));
  insert into public.notifications (company_id, user_id, site_id, kind, data)
  values (v_company, v.user_id, v.site_id, 'role_changed',
          jsonb_build_object('role', (select name from public.roles where id = v_owner)));

  for r in select * from public.memberships m
           where m.company_id = v_company and m.user_id = auth.uid() and m.role_id = v_owner for update loop
    update public.memberships set role_id = v_mine where id = r.id;
    perform app.team_audit(r, 'ownership_out', '{"ar": "نقل الملكية: تخلّى عن الملكية", "en": "Ownership transferred: stepped down"}',
      jsonb_build_object('from_role', v_owner, 'to_role', v_mine, 'to_user', v.user_id));
  end loop;
end;
$$;

-- ما يستطيع الفاعل فعله بعضو (للأزرار)، بنفس فحوص التنفيذ
create function public.team_member_actions(p_membership uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v public.memberships;
  v_owner boolean;
  v_last boolean;
begin
  select * into v from public.memberships where id = p_membership and company_id = app.current_company_id();
  if v.id is null then
    return null;
  end if;
  v_owner := app.is_owner_role(v.role_id);
  v_last := v.active and v_owner and not app.other_owner_exists(v.company_id, v.id);
  return jsonb_build_object(
    'state', case when v.active then 'active' when v.suspended_at is not null and v.removed_at is null then 'suspended' else 'removed' end,
    'last_owner', v_last,
    'role', app.team_check(v, 'people.roles') is null and v.removed_at is null and not v_last,
    'suspend', app.team_check(v, 'people.suspend') is null and v.active and not v_last,
    'reactivate', app.team_check(v, 'people.suspend') is null and not v.active and v.suspended_at is not null,
    'remove', app.team_check(v, 'people.remove') is null and v.removed_at is null and not v_last,
    'transfer', v.active and not v_owner and v.user_id <> auth.uid() and exists (
      select 1 from public.memberships m join public.roles r on r.id = m.role_id
      where m.user_id = auth.uid() and m.active and m.company_id = v.company_id and r.key = 'owner'),
    -- أوضح سبب للمنع: نفسه، ثم أعلى منه، ثم خارج نطاقه، ثم بلا صلاحية
    'denied', (
      select d from unnest(array[app.team_check(v, 'people.suspend'), app.team_check(v, 'people.roles'),
                                 app.team_check(v, 'people.remove')]) d
      where d is not null
      order by array_position(array['self', 'above_you', 'out_of_scope', 'no_permission'], d) limit 1),
    'roles', coalesce((
      select jsonb_agg(r.id order by r.created_at) from public.roles r
      where r.company_id = v.company_id and app.role_assignable(r.id, v.site_id)
        and (r.key = 'owner' or not v_last)), '[]'));
end;
$$;

-- إضافة عضو مباشرة (الاستيراد من Excel): بنفس فحوص الدعوة، والملكية لا تُمنح هنا
create function public.team_add_member(p_user uuid, p_site uuid, p_role uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_existing public.memberships;
  v_id uuid;
begin
  if v_company is null or not app.people_can('people.invite', p_site, null) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sites where id = p_site and company_id = v_company) then
    raise exception 'site_not_found' using errcode = 'P0002';
  end if;
  if app.is_owner_role(p_role) or not app.role_assignable(p_role, p_site) then
    raise exception 'role_not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.memberships where company_id = v_company and user_id = p_user and suspended_at is not null) then
    raise exception 'member_suspended' using errcode = '42501';
  end if;
  select * into v_existing from public.memberships where user_id = p_user and site_id = p_site;
  if v_existing.id is not null then
    if v_existing.removed_at is null then
      raise exception 'already_member' using errcode = '23505';
    end if;
    update public.memberships set active = true, removed_at = null, role_id = p_role where id = v_existing.id;
    perform app.team_audit(v_existing, 'rejoin', '{"ar": "عودة عضو مطرود بإضافة جديدة", "en": "Removed member added again"}',
      jsonb_build_object('to_role', p_role));
    return v_existing.id;
  end if;
  insert into public.memberships (company_id, user_id, site_id, role_id)
  values (v_company, p_user, p_site, p_role) returning id into v_id;
  return v_id;
end;
$$;

-- الموظف الموقوف يرى في صفحة البداية أن عضويته موقوفة (لا يقرأ الشركة نفسها بعد الإيقاف)
create function public.my_suspended_companies() returns table (company_name jsonb)
language sql stable security definer set search_path = ''
as $$
  select distinct c.name::jsonb
  from public.memberships m join public.companies c on c.id = m.company_id
  where m.user_id = auth.uid() and not m.active and m.suspended_at is not null
    and not exists (select 1 from public.memberships m2
                    where m2.user_id = m.user_id and m2.company_id = m.company_id and m2.active)
$$;

-- ── 6) الانضمام: المطرود يعود بدعوة جديدة، والموقوف لا يلتف على إيقافه بدعوة ─────────
create or replace function app.add_member_from_invite(p_company uuid, p_user uuid, p_site uuid, p_role uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_membership uuid;
  v_title text;
  v_tpl uuid;
  v_task uuid;
  v_old public.memberships;
begin
  if exists (select 1 from public.memberships where company_id = p_company and user_id = p_user and suspended_at is not null) then
    raise exception 'member_suspended' using errcode = '42501';
  end if;
  select job_title into v_title from public.profiles where id = p_user;
  select * into v_old from public.memberships where user_id = p_user and site_id = p_site and removed_at is not null;
  if v_old.id is not null then
    update public.memberships set active = true, removed_at = null, role_id = p_role where id = v_old.id;
    v_membership := v_old.id;
    perform app.append_audit(p_company, auth.uid(), 'team', 'memberships', v_old.id::text,
      '{"ar": "عودة عضو مطرود بدعوة جديدة", "en": "Removed member rejoined with a new invite"}',
      jsonb_build_object('kind', 'rejoin', 'user_id', p_user, 'site_id', p_site, 'to_role', p_role));
  else
    insert into public.memberships (company_id, user_id, site_id, role_id, title)
    values (p_company, p_user, p_site, p_role,
            case when v_title is not null then jsonb_build_object('ar', v_title, 'en', v_title) end)
    returning id into v_membership;
  end if;

  select intro_template_id into v_tpl from public.company_settings where company_id = p_company;
  if v_tpl is not null and exists (
    select 1 from public.templates t join public.template_versions v on v.template_id = t.id and v.status = 'published'
    where t.id = v_tpl and t.active) then
    v_task := app.create_task(p_company, v_tpl, p_site, now() + interval '1 day', null, p_user, null, 'normal', null);
  end if;
  insert into public.member_onboarding (membership_id, company_id, user_id, intro_task_id)
  values (v_membership, p_company, p_user, v_task)
  on conflict (membership_id) do update set intro_task_id = excluded.intro_task_id, read_note_at = null,
    met_supervisor_at = null, dismissed_at = null, created_at = now();

  insert into public.user_preferences (user_id, active_membership_id) values (p_user, v_membership)
  on conflict (user_id) do update set active_membership_id = excluded.active_membership_id, updated_at = now();
  return v_membership;
end;
$$;
revoke execute on function app.add_member_from_invite from public, anon, authenticated;

-- الموقوف لا يلتف على إيقافه برمز دعوة أو رمز فريق
create or replace function app.find_invite(p_code text, out v_inv public.invites, out v_error text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_code text := app.normalize_code(p_code);
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = v_user and onboarded_at is not null) then
    v_error := 'profile_required';
    return;
  end if;
  if (select count(*) from public.join_attempts where user_id = v_user and not ok and at > now() - interval '1 hour') >= 10 then
    v_error := 'rate_limited';
    return;
  end if;
  select * into v_inv from public.invites where code = v_code for update;
  if v_inv.id is null or v_code !~ '^[A-HJKMNP-Z2-9]{6}$' then
    v_error := 'invalid_code';
  elsif v_inv.revoked_at is not null or v_inv.expires_at <= now() or v_inv.used_at is not null
        or (v_inv.kind = 'team' and v_inv.uses >= v_inv.max_uses)
        or exists (select 1 from public.companies c where c.id = v_inv.company_id and c.status <> 'active') then
    v_error := 'expired';
  elsif v_inv.kind = 'personal' and v_inv.email is distinct from (
    select lower(u.email) from auth.users u where u.id = v_user and u.email_confirmed_at is not null) then
    v_error := 'email_mismatch';
  elsif exists (select 1 from public.memberships m where m.user_id = v_user and m.company_id = v_inv.company_id and m.active) then
    v_error := 'already_member';
  elsif exists (select 1 from public.memberships m
                where m.user_id = v_user and m.company_id = v_inv.company_id and m.suspended_at is not null) then
    v_error := 'suspended';
  elsif v_inv.kind = 'team' and exists (
    select 1 from public.join_requests r where r.user_id = v_user and r.company_id = v_inv.company_id and r.status = 'pending') then
    v_error := 'already_requested';
  elsif app.company_full(v_inv.company_id) then
    v_error := 'company_full';
  end if;
end;
$$;
revoke execute on function app.find_invite from public, anon, authenticated;

-- الدعوة: من يدعو في نطاقه (المشرف لموقعه)، وبدور لا يتجاوز صلاحياته
create or replace function app.invite_guard(p_site uuid, p_role uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare v_company uuid := app.current_company_id();
begin
  if v_company is null or not app.people_can('people.invite', p_site, null) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  perform 1 from public.sites where id = p_site and company_id = v_company;
  if not found then
    raise exception 'site_not_found' using errcode = 'P0002';
  end if;
  -- الملكية لا تُمنح بدعوة (تُمنح بالترقية أو نقل الملكية)
  perform 1 from public.roles where id = p_role and company_id = v_company and key <> 'owner';
  if not found or not app.role_within_mine(p_role, p_site) then
    raise exception 'role_not_allowed' using errcode = '42501';
  end if;
  if app.company_full(v_company) then
    raise exception 'seat_limit' using errcode = '54000';
  end if;
  return v_company;
end;
$$;
revoke execute on function app.invite_guard from public, anon, authenticated;

create or replace function public.invite_revoke(p_invite uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_site uuid;
begin
  select site_id into v_site from public.invites
  where id = p_invite and company_id = app.current_company_id() and revoked_at is null;
  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  if not app.people_can('people.invite', v_site, null) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now() where id = p_invite;
end;
$$;

-- القبول: تغيير الدور عند القبول لمن يغيّر الأدوار في نطاقه، وبدور لا يتجاوز صلاحياته
create or replace function public.join_request_decide(p_request uuid, p_approve boolean, p_role uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_req public.join_requests;
  v_role uuid;
  v_membership uuid;
begin
  select * into v_req from public.join_requests
  where id = p_request and company_id = app.current_company_id() and status = 'pending'
  for update;
  if not found then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  if not (app.has_permission('people.manage') or app.has_permission('people.approve', v_req.site_id)) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not p_approve then
    update public.join_requests set status = 'rejected', decided_at = now(), decided_by = auth.uid() where id = p_request;
    return null;
  end if;
  v_role := coalesce(p_role, v_req.role_id);
  if v_role <> v_req.role_id
     and not (app.people_can('people.roles', v_req.site_id, null) and app.role_within_mine(v_role, v_req.site_id)) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  perform 1 from public.roles where id = v_role and company_id = v_req.company_id and key <> 'owner';
  if not found then
    raise exception 'role_not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.memberships m where m.user_id = v_req.user_id and m.company_id = v_req.company_id and m.active) then
    raise exception 'already_member' using errcode = '23505';
  end if;
  v_membership := app.add_member_from_invite(v_req.company_id, v_req.user_id, v_req.site_id, v_role);
  update public.join_requests set status = 'approved', decided_at = now(), decided_by = auth.uid(),
    membership_id = v_membership, role_id = v_role
  where id = p_request;
  return v_membership;
end;
$$;

create or replace function public.company_seats() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('used', app.seats_used(c.id), 'limit', c.seat_limit)
  from public.companies c
  where c.id = app.current_company_id()
    and (app.has_permission('people.manage') or app.has_permission('people.approve') or app.has_permission('people.invite'))
$$;

-- ── 7) RLS: لا كتابة مباشرة لما يغيّر الصلاحيات؛ كله عبر الدوال أعلاه ───────────────
-- العضويات: الدور والحالة والموقع لا تُكتب مباشرة (كان ممكناً أن يرقّي مدير الموظفين نفسه للملكية).
-- يبقى تعديل القسم والمسمى والحقول المخصصة لمن يدير الموظفين.
drop policy memberships_write on public.memberships;
create policy memberships_update on public.memberships for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('people.manage'))
  with check (company_id = app.current_company_id() and app.has_permission('people.manage'));
revoke insert, update, delete, truncate on public.memberships from authenticated;
revoke truncate on public.roles, public.role_permissions, public.invites from authenticated;
grant update (department_id, title, custom) on public.memberships to authenticated;

-- الأدوار: الاسم فقط يُعدّل؛ تغيير مفتاح الدور كان يُسقط حماية المالك
revoke update on public.roles from authenticated;
grant update (name) on public.roles to authenticated;

-- مصفوفة الصلاحيات: من يدير الموظفين، بصلاحية يملكها هو، وعلى دور لا يتجاوزه، وليس دور المالك
drop policy role_permissions_insert on public.role_permissions;
drop policy role_permissions_delete on public.role_permissions;
create policy role_permissions_insert on public.role_permissions for insert to authenticated
  with check (
    company_id = app.current_company_id()
    and app.has_permission('people.manage')
    and app.has_permission(permission_key)
    and app.role_within_mine(role_id)
    and not app.is_owner_role(role_id));
create policy role_permissions_delete on public.role_permissions for delete to authenticated
  using (
    company_id = app.current_company_id()
    and app.has_permission('people.manage')
    and app.has_permission(permission_key)
    and app.role_within_mine(role_id)
    and not app.is_owner_role(role_id));

-- الدعوات: قراءة لمن يدعو في نطاقه؛ الكتابة عبر الدوال فقط
drop policy invites_manage on public.invites;
create policy invites_select on public.invites for select to authenticated
  using (company_id = app.current_company_id()
    and (app.has_permission('people.manage') or app.people_can('people.invite', site_id, null)));
revoke insert, update, delete on public.invites from authenticated;

-- التنبيه الجديد: تغيّر دورك
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'escalation', 'precheck', 'schedule_failed', 'nobody_on_shift',
  'attendance_review', 'attendance_request', 'attendance_decided', 'absent', 'join_request', 'role_changed'));

-- ── 8) الصلاحيات على الدوال ──────────────────────────────────────────────────
grant execute on function app.is_owner_member, app.people_can, app.role_within_mine, app.other_owner_exists,
  app.team_check, app.role_assignable to authenticated, service_role;
revoke execute on function app.team_target, app.team_audit from public, anon, authenticated;
revoke execute on function public.team_set_role, public.team_suspend, public.team_reactivate, public.team_remove,
  public.team_transfer_ownership, public.team_member_actions, public.team_add_member, public.my_suspended_companies
  from public, anon;
grant execute on function public.team_set_role, public.team_suspend, public.team_reactivate, public.team_remove,
  public.team_transfer_ownership, public.team_member_actions, public.team_add_member, public.my_suspended_companies
  to authenticated;
