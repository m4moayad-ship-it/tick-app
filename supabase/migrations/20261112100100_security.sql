-- ═══════════════════════════════════════════════════════════════════════════
-- الأمان: الصلاحيات، خطاف الجلسة، الأدوار الافتراضية، سجل التدقيق، RLS
-- ═══════════════════════════════════════════════════════════════════════════

grant usage on schema app to authenticated, service_role, supabase_auth_admin;

-- ── كتالوج الصلاحيات (نفس قائمة apps/web/demo/permissions.ts) ──────────────────
insert into public.permissions (key, label) values
  ('task.view', '{"ar": "عرض المهام", "en": "View tasks"}'),
  ('task.execute', '{"ar": "تنفيذ المهام", "en": "Do tasks"}'),
  ('task.approve', '{"ar": "اعتماد الخطوات", "en": "Approve steps"}'),
  ('task.cancel', '{"ar": "إلغاء المهام", "en": "Cancel tasks"}'),
  ('readiness.override', '{"ar": "تجاوز النقص", "en": "Override shortages"}'),
  ('template.manage', '{"ar": "إدارة القوالب", "en": "Manage templates"}'),
  ('schedule.manage', '{"ar": "إدارة الجداول", "en": "Manage schedules"}'),
  ('inventory.view', '{"ar": "عرض المخزون", "en": "View stock"}'),
  ('inventory.issue', '{"ar": "الصرف", "en": "Issue stock"}'),
  ('inventory.manage', '{"ar": "إدارة المخزون", "en": "Manage stock"}'),
  ('people.manage', '{"ar": "إدارة الموظفين والصلاحيات", "en": "Manage people and permissions"}'),
  ('attendance.view', '{"ar": "عرض الحضور", "en": "View attendance"}'),
  ('reports.view', '{"ar": "عرض التقارير", "en": "View reports"}'),
  ('audit.view', '{"ar": "سجل التدقيق", "en": "Audit log"}'),
  ('settings.manage', '{"ar": "إعدادات الموقع والشركة", "en": "Site and company settings"}');

-- ── قراءة الجلسة ──────────────────────────────────────────────────────────────
-- الشركة النشطة تأتي من الرمز (خطاف الجلسة أدناه)، لا من مدخلات العميل.
create function app.current_company_id() returns uuid
language sql stable
as $$ select nullif(auth.jwt() ->> 'company_id', '')::uuid $$;

create function app.current_membership_id() returns uuid
language sql stable
as $$ select nullif(auth.jwt() ->> 'membership_id', '')::uuid $$;

-- الشركات التي ينتمي لها المستخدم (لقائمة التبديل). security definer لتجنب الدوران في RLS.
create function app.my_company_ids() returns setof uuid
language sql stable security definer set search_path = ''
as $$ select distinct m.company_id from public.memberships m where m.user_id = auth.uid() and m.active $$;

-- هل يملك المستخدم الصلاحية في الشركة النشطة (واختيارياً في موقع محدد)؟
create function app.has_permission(perm text, p_site uuid default null) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.role_permissions rp on rp.role_id = m.role_id
    where m.user_id = auth.uid()
      and m.active
      and m.company_id = app.current_company_id()
      and (p_site is null or m.site_id = p_site)
      and rp.permission_key = perm
  )
$$;

-- زملاء الشركة النشطة (لرؤية الأسماء في المهام والمحادثات)
create function app.is_colleague(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = p_user and m.company_id = app.current_company_id()
  )
$$;

create function app.is_owner_role(p_role uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.roles r where r.id = p_role and r.key = 'owner') $$;

grant execute on all functions in schema app to authenticated, service_role;

-- ── خطاف رمز الدخول: يضع الشركة والعضوية والدور النشط في الرمز ────────────────
-- يختار العضوية المفضلة (user_preferences.active_membership_id) إن كانت فعّالة، وإلا الأقدم.
create function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql stable
as $$
declare
  v_user uuid := (event ->> 'user_id')::uuid;
  v_claims jsonb := event -> 'claims';
  v_m record;
begin
  select ms.id, ms.company_id, ms.site_id, r.key as role_key
    into v_m
  from public.memberships ms
  join public.roles r on r.id = ms.role_id
  left join public.user_preferences up on up.user_id = v_user
  where ms.user_id = v_user and ms.active
  order by (ms.id = up.active_membership_id) desc nulls last, ms.created_at
  limit 1;

  v_claims := v_claims - 'company_id' - 'membership_id' - 'site_id' - 'app_role';
  if found then
    v_claims := v_claims || jsonb_build_object(
      'company_id', v_m.company_id,
      'membership_id', v_m.id,
      'site_id', v_m.site_id,
      'app_role', v_m.role_key
    );
  end if;
  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;
grant select on public.memberships, public.roles, public.user_preferences to supabase_auth_admin;

-- ── الأدوار الافتراضية لكل شركة جديدة (البرومبت §4) ─────────────────────────────
create function app.provision_company() returns trigger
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
        array['task.view', 'task.execute', 'task.approve', 'task.cancel', 'readiness.override', 'inventory.view', 'attendance.view', 'reports.view']),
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

create trigger companies_provision after insert on public.companies
for each row execute function app.provision_company();

-- ── سجل التدقيق: سلسلة بصمات لكل شركة ─────────────────────────────────────────
create function app.audit_hash(
  p_prev text, p_company uuid, p_actor uuid, p_action text, p_entity text,
  p_entity_id text, p_diff jsonb, p_at timestamptz
) returns text
language sql immutable
as $$
  select encode(extensions.digest(
    concat_ws('|', coalesce(p_prev, ''), p_company, coalesce(p_actor::text, ''), p_action, p_entity,
      coalesce(p_entity_id, ''), coalesce(p_diff::text, ''),
      to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')),
    'sha256'), 'hex')
$$;

create function app.append_audit(
  p_company uuid, p_actor uuid, p_action text, p_entity text,
  p_entity_id text, p_summary jsonb, p_diff jsonb
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_prev text;
  v_at timestamptz := clock_timestamp();
begin
  -- قفل لكل شركة حتى لا تتفرع السلسلة مع الكتابات المتزامنة
  perform pg_advisory_xact_lock(hashtextextended(p_company::text, 7));
  select a.hash into v_prev from public.audit_log a where a.company_id = p_company order by a.id desc limit 1;
  insert into public.audit_log (company_id, actor_id, action, entity, entity_id, summary, diff, at, prev_hash, hash)
  values (p_company, p_actor, p_action, p_entity, p_entity_id, p_summary, p_diff, v_at, v_prev,
          app.audit_hash(v_prev, p_company, p_actor, p_action, p_entity, p_entity_id, p_diff, v_at));
end;
$$;

-- يرجع أول سجل مكسور في السلسلة، أو null إذا كانت سليمة
create function app.verify_audit_chain(p_company uuid) returns bigint
language plpgsql stable security definer set search_path = ''
as $$
declare
  r record;
  v_prev text := null;
begin
  for r in select * from public.audit_log where company_id = p_company order by id loop
    if r.prev_hash is distinct from v_prev
       or r.hash <> app.audit_hash(v_prev, r.company_id, r.actor_id, r.action, r.entity, r.entity_id, r.diff, r.at) then
      return r.id;
    end if;
    v_prev := r.hash;
  end loop;
  return null;
end;
$$;

-- مشغّل عام: يسجّل الإضافة والحذف والحقول المتغيرة فقط في التعديل
create function app.audit_row() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_company uuid;
  v_diff jsonb;
  v_id text;
begin
  v_company := coalesce(v_row ->> 'company_id', case when tg_table_name = 'companies' then v_row ->> 'id' end)::uuid;
  -- أثناء حذف شركة كاملة لا نسجّل (والسجل نفسه يمنع حذفها)
  if v_company is null or not exists (select 1 from public.companies c where c.id = v_company) then
    return null;
  end if;
  v_id := coalesce(v_row ->> 'id', concat_ws(':', v_row ->> 'role_id', v_row ->> 'permission_key'));

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('from', v_old -> k, 'to', v_new -> k))
      into v_diff
    from jsonb_object_keys(v_new) as k
    where v_new -> k is distinct from v_old -> k and k not in ('updated_at', 'token_hash');
    if v_diff is null then
      return null;
    end if;
  else
    v_diff := coalesce(v_new, v_old) - 'token_hash';
  end if;

  perform app.append_audit(v_company, auth.uid(), lower(tg_op), tg_table_name, v_id, null, v_diff);
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['companies', 'company_settings', 'sites', 'departments', 'roles', 'role_permissions',
                           'memberships', 'person_documents', 'custom_field_defs', 'invites']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function app.audit_row()', t, t);
  end loop;
end $$;

-- السجل لا يُعدّل ولا يُحذف — حتى من مفتاح الخدمة
create function app.audit_log_immutable() returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_log is append-only' using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_log_no_update before update or delete on public.audit_log
for each row execute function app.audit_log_immutable();
create trigger audit_log_no_truncate before truncate on public.audit_log
for each statement execute function app.audit_log_immutable();

-- ═══════════════════════════ RLS ═══════════════════════════════════════════════
-- لا وصول مجهول لأي جدول، الآن وفي الجداول القادمة
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

alter table public.companies enable row level security;
alter table public.company_settings enable row level security;
alter table public.sites enable row level security;
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.memberships enable row level security;
alter table public.user_preferences enable row level security;
alter table public.person_documents enable row level security;
alter table public.devices enable row level security;
alter table public.consents enable row level security;
alter table public.custom_field_defs enable row level security;
alter table public.invites enable row level security;
alter table public.otp_attempts enable row level security;
alter table public.audit_log enable row level security;

-- الشركات: يرى شركاته (للتبديل)، ويعدّل النشطة بصلاحية الإعدادات. الإنشاء والحذف للخادم فقط.
create policy companies_select on public.companies for select to authenticated
  using (id in (select app.my_company_ids()));
create policy companies_update on public.companies for update to authenticated
  using (id = app.current_company_id() and app.has_permission('settings.manage'))
  with check (id = app.current_company_id());
revoke insert, delete, update on public.companies from authenticated;
-- علامة شركة العرض والمعرّف لا يغيّرهما أي مستخدم
grant update (name, numerals, timezone) on public.companies to authenticated;

create policy settings_select on public.company_settings for select to authenticated
  using (company_id = app.current_company_id());
create policy settings_update on public.company_settings for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('settings.manage'))
  with check (company_id = app.current_company_id());

-- المواقع والأقسام والحقول المخصصة: قراءة لأعضاء الشركة، كتابة بصلاحية الإعدادات
do $$
declare t text;
begin
  foreach t in array array['sites', 'departments', 'custom_field_defs']
  loop
    execute format($f$
      create policy %1$I_select on public.%1$I for select to authenticated
        using (company_id = app.current_company_id());
      create policy %1$I_write on public.%1$I for all to authenticated
        using (company_id = app.current_company_id() and app.has_permission('settings.manage'))
        with check (company_id = app.current_company_id() and app.has_permission('settings.manage'));
    $f$, t);
  end loop;
end $$;

-- الملفات الشخصية: نفسي وزملاء الشركة النشطة؛ أعدّل اسمي ولغتي فقط
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or app.is_colleague(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke insert, delete, update on public.profiles from authenticated;
grant update (full_name, locale) on public.profiles to authenticated;

create policy permissions_select on public.permissions for select to authenticated using (true);
revoke insert, update, delete on public.permissions from authenticated;

create policy roles_select on public.roles for select to authenticated
  using (company_id = app.current_company_id());
create policy roles_insert on public.roles for insert to authenticated
  with check (company_id = app.current_company_id() and app.has_permission('people.manage') and not is_system);
create policy roles_update on public.roles for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('people.manage'))
  with check (company_id = app.current_company_id());
create policy roles_delete on public.roles for delete to authenticated
  using (company_id = app.current_company_id() and app.has_permission('people.manage') and not is_system);

-- صلاحيات المالك ثابتة (لا يمكن لأحد أن يسحبها فيقفل الشركة)
create policy role_permissions_select on public.role_permissions for select to authenticated
  using (company_id = app.current_company_id());
create policy role_permissions_insert on public.role_permissions for insert to authenticated
  with check (company_id = app.current_company_id() and app.has_permission('people.manage') and not app.is_owner_role(role_id));
create policy role_permissions_delete on public.role_permissions for delete to authenticated
  using (company_id = app.current_company_id() and app.has_permission('people.manage') and not app.is_owner_role(role_id));

-- العضويات: الشركة النشطة كاملة (دليل الفريق) + عضوياتي في كل الشركات (للتبديل)
create policy memberships_select on public.memberships for select to authenticated
  using (company_id = app.current_company_id() or user_id = auth.uid());
create policy memberships_write on public.memberships for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('people.manage'))
  with check (company_id = app.current_company_id() and app.has_permission('people.manage'));

-- التفضيلات: الصف الخاص بي فقط، والعضوية النشطة يجب أن تكون عضويتي
create policy prefs_own on public.user_preferences for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (active_membership_id is null or exists (
      select 1 from public.memberships m where m.id = active_membership_id and m.user_id = auth.uid() and m.active))
  );

-- الوثائق: صاحبها، ومن يدير الموظفين أو يعتمد (لمنع إسناد من وثيقته منتهية)
create policy documents_select on public.person_documents for select to authenticated
  using (company_id = app.current_company_id()
         and (user_id = auth.uid() or app.has_permission('people.manage') or app.has_permission('task.approve')));
create policy documents_write on public.person_documents for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('people.manage'))
  with check (company_id = app.current_company_id() and app.has_permission('people.manage'));

-- الأجهزة والموافقات: صاحبها فقط
create policy devices_own on public.devices for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke delete on public.devices from authenticated;

create policy consents_select on public.consents for select to authenticated using (user_id = auth.uid());
create policy consents_insert on public.consents for insert to authenticated with check (user_id = auth.uid());
-- السحب فقط: تسجيل وقت السحب، دون تغيير الموافقة الأصلية
create policy consents_withdraw on public.consents for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.consents from authenticated;
grant update (withdrawn_at) on public.consents to authenticated;
revoke delete on public.consents from authenticated;

create policy invites_manage on public.invites for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('people.manage'))
  with check (company_id = app.current_company_id() and app.has_permission('people.manage'));

-- محاولات الرمز: للخادم فقط (لا سياسات = لا وصول للمستخدمين)
revoke all on public.otp_attempts from authenticated;

-- سجل التدقيق: قراءة بصلاحية، ولا كتابة مباشرة إطلاقاً (الإضافة عبر المشغّلات فقط)
create policy audit_select on public.audit_log for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('audit.view'));
revoke insert, update, delete, truncate on public.audit_log from authenticated, service_role;

-- خطاف الجلسة يقرأ هذه الجداول
create policy auth_admin_memberships on public.memberships for select to supabase_auth_admin using (true);
create policy auth_admin_roles on public.roles for select to supabase_auth_admin using (true);
create policy auth_admin_prefs on public.user_preferences for select to supabase_auth_admin using (true);
