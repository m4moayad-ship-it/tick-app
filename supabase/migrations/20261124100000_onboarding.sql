-- ═══════════════════════════════════════════════════════════════════════════
-- التسجيل والانضمام ولوحة مسؤول المنصة
-- التسجيل الذاتي مفتوح للموظفين، والحساب لا يرى أي شركة حتى ينضم برمز. الشركات ينشئها مسؤول المنصة.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1) الشركة: نوع النشاط، ومن أنشأها، وأوقات الدوام، وكلمة الترحيب ─────────────
alter table public.companies
  add column business_type text not null default 'general'
    check (business_type in ('general', 'offices', 'software', 'field', 'logistics', 'stations', 'kitchens')),
  add column created_by uuid references public.profiles on delete set null;

-- أوقات الدوام: أيام الأسبوع (0 = الأحد … 6 = السبت) وبداية ونهاية؛ النهاية قبل البداية = دوام ليلي
create function app.work_hours_valid(v jsonb) returns boolean
language sql immutable
as $$
  select jsonb_typeof(v) = 'object'
    and jsonb_typeof(v -> 'days') = 'array'
    and jsonb_array_length(v -> 'days') between 1 and 7
    and (select bool_and(jsonb_typeof(d) = 'number' and (d #>> '{}') ~ '^[0-6]$')
         from jsonb_array_elements(v -> 'days') d)
    and (select count(distinct d #>> '{}') from jsonb_array_elements(v -> 'days') d) = jsonb_array_length(v -> 'days')
    and coalesce(v ->> 'start', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    and coalesce(v ->> 'end', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    and v ->> 'start' <> v ->> 'end'
$$;

alter table public.company_settings
  add column work_hours jsonb not null default '{"days": [0, 1, 2, 3, 4], "start": "08:00", "end": "17:00"}'
    check (app.work_hours_valid(work_hours)),
  -- تعليمات أول يوم يكتبها المالك للموظف الجديد
  add column welcome_note public.i18n_text check (welcome_note is null or length(welcome_note::text) <= 4000),
  -- القالب الذي يصير "مهمة تعريفية" لكل موظف جديد (null = بلا مهمة)
  add column intro_template_id uuid;
alter table public.company_settings
  add foreign key (company_id, intro_template_id) references public.templates (company_id, id) on delete set null (intro_template_id);

-- ── 1ب) مسؤول المنصة، العقد (المقاعد والإيقاف)، ووصول المنصة لبيانات الشركة ─────
-- الشركات ينشئها مسؤول المنصة بعد التعاقد ( معدّل)؛ والموظفون يسجّلون بأنفسهم وينضمون بدعوة.
alter table public.companies
  add column status text not null default 'active' check (status in ('active', 'suspended')),
  -- أقصى عدد موظفين حسب العقد (null = بلا حد: شركات العرض والشركات القديمة)
  add column seat_limit integer check (seat_limit between 1 and 100000),
  -- وصول مسؤول المنصة: دائماً، أو بإذن مؤقت من مدير الشركة. الطوارئ مسموح في الحالتين ومسجّل دائماً
  add column data_access text not null default 'on_request' check (data_access in ('always', 'on_request'));

-- مسؤولو المنصة: علامة على الحساب لا إيميل مكتوب في الكود. تُضاف من لوحة Supabase أو بمفتاح الخدمة فقط
create table public.platform_admins (
  user_id uuid primary key references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
create policy platform_admins_own on public.platform_admins for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.platform_admins from authenticated;

create function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.platform_admins where user_id = auth.uid()) $$;

-- إذن مؤقت يمنحه مدير الشركة لمسؤول المنصة (وضع "بإذن فقط")، أو إذن الإعداد عند إنشاء الشركة
create table public.company_access_grants (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  kind text not null default 'manual' check (kind in ('manual', 'setup')),
  granted_by uuid references public.profiles on delete set null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);
create index company_access_grants_company_idx on public.company_access_grants (company_id, expires_at desc);
alter table public.company_access_grants enable row level security;
create policy access_grants_select on public.company_access_grants for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('settings.manage'));
revoke insert, update, delete on public.company_access_grants from authenticated;
create trigger company_access_grants_audit after insert or update or delete on public.company_access_grants
for each row execute function app.audit_row();

-- زيارة مسؤول المنصة لشركة: خطاف الجلسة يضعها في الرمز، والصلاحيات كاملة حتى انتهائها
create table public.platform_visits (
  user_id uuid primary key references public.platform_admins on delete cascade,
  company_id uuid not null references public.companies on delete cascade,
  emergency boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.platform_visits enable row level security;
create policy platform_visits_own on public.platform_visits for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.platform_visits from authenticated;

create function app.platform_visit_active() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.platform_visits v join public.platform_admins a on a.user_id = v.user_id
    where v.user_id = auth.uid() and v.company_id = app.current_company_id() and v.expires_at > now())
$$;

-- الصلاحية: العضوية كما كانت، أو زيارة سارية لمسؤول المنصة (كل أفعاله تُسجّل باسمه في التدقيق)
create or replace function app.has_permission(perm text, p_site uuid default null) returns boolean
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
  ) or app.platform_visit_active()
$$;

-- الزائر من المنصة يرى اسم الشركة التي يزورها
drop policy companies_select on public.companies;
create policy companies_select on public.companies for select to authenticated
  using (id in (select app.my_company_ids()) or id = app.current_company_id());

-- المقاعد المستخدمة: أشخاص بعضوية فعالة، ولا يُحسب مسؤول المنصة إن كان عضواً ظاهراً
create function app.seats_used(p_company uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select count(distinct m.user_id)::integer from public.memberships m
  where m.company_id = p_company and m.active
    and not exists (select 1 from public.platform_admins a where a.user_id = m.user_id)
$$;

create function app.company_full(p_company uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select c.seat_limit is not null and app.seats_used(c.id) >= c.seat_limit
  from public.companies c where c.id = p_company
$$;

-- حد المقاعد يُفرض على كل طريق لعضوية جديدة: دعوة، قبول طلب، استيراد، أو إضافة مباشرة
create function app.seat_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not new.active or (tg_op = 'UPDATE' and old.active) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.company_id::text, 147));
  if exists (select 1 from public.memberships m
             where m.company_id = new.company_id and m.user_id = new.user_id and m.active and m.id <> new.id)
     or exists (select 1 from public.platform_admins a where a.user_id = new.user_id) then
    return new;
  end if;
  if app.company_full(new.company_id) then
    raise exception 'seat_limit' using errcode = '54000';
  end if;
  return new;
end;
$$;
create trigger memberships_seat_guard before insert or update of active on public.memberships
for each row execute function app.seat_guard();

-- خطاف الجلسة: شركة موقوفة لا تدخل الرمز، وزيارة مسؤول المنصة تتقدم على عضوياته
create or replace function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql stable
as $$
declare
  v_user uuid := (event ->> 'user_id')::uuid;
  v_claims jsonb := event -> 'claims';
  v_m record;
  v_visit record;
  v_admin boolean;
begin
  v_claims := v_claims - 'company_id' - 'membership_id' - 'site_id' - 'app_role' - 'platform_admin' - 'platform_visit';
  select exists (select 1 from public.platform_admins a where a.user_id = v_user) into v_admin;
  if v_admin then
    v_claims := v_claims || '{"platform_admin": true}';
    select v.company_id, v.emergency into v_visit from public.platform_visits v
    join public.companies c on c.id = v.company_id
    where v.user_id = v_user and v.expires_at > now();
    if found then
      return jsonb_set(event, '{claims}', v_claims || jsonb_build_object(
        'company_id', v_visit.company_id, 'app_role', 'owner', 'platform_visit', true));
    end if;
  end if;

  select ms.id, ms.company_id, ms.site_id, r.key as role_key
    into v_m
  from public.memberships ms
  join public.roles r on r.id = ms.role_id
  join public.companies c on c.id = ms.company_id and c.status = 'active'
  left join public.user_preferences up on up.user_id = v_user
  where ms.user_id = v_user and ms.active
  order by (ms.id = up.active_membership_id) desc nulls last, ms.created_at
  limit 1;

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
grant select on public.companies, public.platform_admins, public.platform_visits to supabase_auth_admin;
create policy auth_admin_companies on public.companies for select to supabase_auth_admin using (true);
create policy auth_admin_platform_admins on public.platform_admins for select to supabase_auth_admin using (true);
create policy auth_admin_platform_visits on public.platform_visits for select to supabase_auth_admin using (true);

-- سطر الدخول في سجل التدقيق (إضافة فقط؛ لا يُعدّل ولا يُحذف)
alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('insert', 'update', 'delete', 'sign_in', 'override', 'custom', 'attendance_review', 'attendance_decide',
                    'account_deleted', 'platform_access'));

grant execute on function app.is_platform_admin, app.platform_visit_active, app.seats_used, app.company_full
  to authenticated, service_role;

-- ── 2) الملف الشخصي: أسئلة الانضمام ────────────────────────────────────────────
-- الجوال معلومة في الملف فقط، فيقبل أي رقم دولي، ولا يُشترط أن يكون فريداً
alter table public.profiles drop constraint profiles_phone_check;
alter table public.profiles drop constraint profiles_phone_key;
alter table public.profiles add constraint profiles_phone_check check (phone ~ '^\+[1-9][0-9]{7,14}$');
alter table public.profiles
  add column job_title text check (job_title is null or length(trim(job_title)) between 1 and 80),
  add column avatar_path text,
  -- اكتملت أسئلة الملف (null = يُسأل عند الدخول)
  add column onboarded_at timestamptz;
alter table public.profiles add constraint profiles_avatar_path_check
  check (avatar_path is null or avatar_path ~ ('^' || id::text || '/avatar-[0-9]{1,16}\.webp$'));
-- الحسابات الموجودة أكملت ملفها قبل هذه المرحلة
update public.profiles set onboarded_at = created_at;

-- أداة الاختبار: المستخدم التجريبي أكمل ملفه (اختبار الأسئلة يمسح القيمة بنفسه)
create or replace function tests.create_user(p_name text, p_phone text) returns uuid
language plpgsql
as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          v_id || '@test.tick', '', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}');
  insert into public.profiles (id, full_name, phone, onboarded_at)
  values (v_id, jsonb_build_object('ar', p_name, 'en', p_name), p_phone, now());
  return v_id;
end;
$$;

-- الجنس اختياري ويراه المدير فقط، لذلك في جدول منفصل بسياسة أضيق من الملف
create table public.profile_private (
  user_id uuid primary key references public.profiles on delete cascade,
  gender text check (gender in ('male', 'female')),
  updated_at timestamptz not null default now()
);

-- المدير في الشركة النشطة: المالك، أو من يدير الموظفين، أو مدير الفرع
create function app.is_manager() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m join public.roles r on r.id = m.role_id
    where m.user_id = auth.uid() and m.active and m.company_id = app.current_company_id()
      and r.key in ('owner', 'branch_manager')
  ) or app.has_permission('people.manage')
$$;

-- معرّف نصي من مسار ملف (للتخزين): يرجع null بدل خطأ التحويل
create function app.uuid_or_null(p text) returns uuid
language sql immutable
as $$ select case when p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end $$;

grant execute on function app.is_manager, app.uuid_or_null, app.work_hours_valid to authenticated, service_role;

alter table public.profile_private enable row level security;
create policy profile_private_select on public.profile_private for select to authenticated
  using (user_id = auth.uid() or (app.is_colleague(user_id) and app.is_manager()));
revoke insert, update, delete on public.profile_private from authenticated;

-- الصورة الشخصية: صغيرة (webp حتى 300 كيلوبايت)، يرفعها صاحبها في مجلده، ويراها هو وزملاؤه
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 307200, array['image/webp'])
on conflict (id) do nothing;
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or app.is_colleague(app.uuid_or_null((storage.foldername(name))[1]))));

-- ── 3) صلاحية جديدة: قبول طلبات الانضمام (للمالك ومدير الفرع والمشرف) ───────────
insert into public.permissions (key, label) values
  ('people.approve', '{"ar": "قبول طلبات الانضمام", "en": "Approve join requests"}');
insert into public.role_permissions (company_id, role_id, permission_key)
select r.company_id, r.id, 'people.approve' from public.roles r
where r.key in ('owner', 'branch_manager', 'supervisor')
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
              'attendance.view', 'reports.view', 'people.approve']),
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

-- ── 4) الدعوات: شخصية أو رمز فريق، برمز من 6 خانات ───────────────────────
-- الرابط القديم (بصمة رمز طويل) يُستبدل بالرمز القصير؛ الدعوات القديمة غير المستخدمة تُلغى.
drop function public.create_invite(uuid, uuid, jsonb, text);
drop function public.invite_preview(text);
drop function public.redeem_invite(text, uuid);
alter table public.invites
  add column kind text not null default 'personal' check (kind in ('personal', 'team')),
  add column code text unique check (code ~ '^[A-HJKMNP-Z2-9]{6}$'),
  add column email text check (email is null or (email = lower(email) and length(email) <= 254 and email ~ '^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$')),
  add column max_uses integer check (max_uses between 1 and 500),
  add column uses integer not null default 0 check (uses >= 0),
  add column revoked_at timestamptz;
update public.invites set revoked_at = now() where used_at is null;
alter table public.invites drop column token_hash;
alter table public.invites drop constraint invites_phone_check;
alter table public.invites add constraint invites_phone_check check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');
alter table public.invites add constraint invites_kind_shape check (
  (kind = 'personal' and max_uses is null and (email is not null or code is null))
  or (kind = 'team' and max_uses is not null and email is null and uses <= max_uses));
create index invites_company_idx on public.invites (company_id, created_at desc);

-- رمز من 6 خانات بحروف وأرقام لا تتشابه (بلا I و L و O و 0 و 1): 31^6 ≈ 887 مليون احتمال
create function app.new_invite_code() returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  v_bytes bytea;
begin
  loop
    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    for i in 0..5 loop
      v_code := v_code || substr(v_abc, (get_byte(v_bytes, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.invites where code = v_code);
  end loop;
  return v_code;
end;
$$;

-- "abc-23x" أو "ABC 23X" → "ABC23X"
create function app.normalize_code(p text) returns text
language sql immutable
as $$ select upper(regexp_replace(coalesce(p, ''), '[\s-]', '', 'g')) $$;

create function app.invite_guard(p_site uuid, p_role uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare v_company uuid := app.current_company_id();
begin
  if v_company is null or not app.has_permission('people.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  perform 1 from public.sites where id = p_site and company_id = v_company;
  if not found then
    raise exception 'site_not_found' using errcode = 'P0002';
  end if;
  -- الملكية لا تُمنح بدعوة (نقل الملكية في المرحلة 15)
  perform 1 from public.roles where id = p_role and company_id = v_company and key <> 'owner';
  if not found then
    raise exception 'role_not_allowed' using errcode = '42501';
  end if;
  -- حد المقاعد من العقد: لا دعوات جديدة حتى يرفعه مسؤول المنصة
  if app.company_full(v_company) then
    raise exception 'seat_limit' using errcode = '54000';
  end if;
  return v_company;
end;
$$;

-- دعوة شخصية: لإيميل شخص محدد، يدخل مباشرة بالدور، مرة واحدة
create function public.invite_create_personal(
  p_site uuid, p_role uuid, p_email text, p_name text default null, p_phone text default null, p_days integer default 7
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid := app.invite_guard(p_site, p_role);
  v_code text := app.new_invite_code();
  v_email text := lower(trim(p_email));
begin
  if v_email !~ '^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$' or length(v_email) > 254 then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if p_days not between 1 and 30 then
    raise exception 'invalid_days' using errcode = '22023';
  end if;
  insert into public.invites (company_id, site_id, role_id, kind, code, email, full_name, phone, created_by, expires_at)
  values (v_company, p_site, p_role, 'personal', v_code, v_email,
          case when nullif(trim(p_name), '') is not null then jsonb_build_object('ar', trim(p_name), 'en', trim(p_name)) end,
          nullif(trim(p_phone), ''), auth.uid(), now() + make_interval(days => p_days));
  return v_code;
end;
$$;

-- رمز فريق: لعدد من الناس حتى تاريخ، وكل دخول ينتظر موافقة المشرف
create function public.invite_create_team(p_site uuid, p_role uuid, p_max_uses integer, p_days integer default 14)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid := app.invite_guard(p_site, p_role);
  v_code text := app.new_invite_code();
begin
  if p_max_uses not between 1 and 500 or p_days not between 1 and 90 then
    raise exception 'invalid_limits' using errcode = '22023';
  end if;
  insert into public.invites (company_id, site_id, role_id, kind, code, max_uses, created_by, expires_at)
  values (v_company, p_site, p_role, 'team', v_code, p_max_uses, auth.uid(), now() + make_interval(days => p_days));
  return v_code;
end;
$$;

create function public.invite_revoke(p_invite uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.has_permission('people.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
  where id = p_invite and company_id = app.current_company_id() and revoked_at is null;
  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- ── 5) طلبات الانضمام برمز الفريق ──────────────────────────────────────────────
create table public.join_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  invite_id uuid references public.invites on delete set null,
  user_id uuid not null references public.profiles on delete cascade,
  site_id uuid not null,
  role_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  membership_id uuid,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  check ((status = 'pending') = (decided_at is null)),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  foreign key (company_id, role_id) references public.roles (company_id, id) on delete cascade
);
create unique index join_requests_one_pending on public.join_requests (company_id, user_id) where status = 'pending';
create index join_requests_company_idx on public.join_requests (company_id, status, created_at desc);

alter table public.join_requests enable row level security;
-- صاحب الطلب يرى طلبه، ومن يقبل الطلبات يراها في شركته (المشرف في موقعه فقط)
create policy join_requests_select on public.join_requests for select to authenticated
  using (user_id = auth.uid()
    or (company_id = app.current_company_id()
        and (app.has_permission('people.manage') or app.has_permission('people.approve', site_id))));
revoke insert, update, delete on public.join_requests from authenticated;

create trigger join_requests_audit after insert or update or delete on public.join_requests
for each row execute function app.audit_row();

-- محاولات الرمز: حد للتخمين لكل حساب. للخادم فقط
create table public.join_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  ok boolean not null,
  at timestamptz not null default now()
);
create index join_attempts_user_idx on public.join_attempts (user_id, at desc);
alter table public.join_attempts enable row level security;
revoke all on public.join_attempts from authenticated;

-- ── 6) قائمة أول يوم ───────────────────────────────────────────────────────────
create table public.member_onboarding (
  membership_id uuid primary key,
  company_id uuid not null references public.companies on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  intro_task_id uuid,
  read_note_at timestamptz,
  met_supervisor_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (company_id, membership_id) references public.memberships (company_id, id) on delete cascade,
  foreign key (company_id, intro_task_id) references public.tasks (company_id, id) on delete set null (intro_task_id)
);
alter table public.member_onboarding enable row level security;
create policy member_onboarding_select on public.member_onboarding for select to authenticated
  using (company_id = app.current_company_id()
    and (user_id = auth.uid() or app.has_permission('people.manage') or app.has_permission('people.approve')));
revoke insert, update, delete on public.member_onboarding from authenticated;

-- التنبيه الجديد: طلب انضمام بانتظار القبول
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'escalation', 'precheck', 'schedule_failed', 'nobody_on_shift',
  'attendance_review', 'attendance_request', 'attendance_decided', 'absent', 'join_request'));

-- ── 7) الدوال: الملف، إنشاء الشركة، الانضمام، القبول، أول يوم ─────────────────────

-- بعد أي دخول: ينشئ الملف لحساب سجّل بنفسه (الاسم من Google أو من الإيميل مؤقتاً حتى يكمله)
create function public.ensure_my_profile(p_locale text default 'ar') returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text;
  v_done timestamptz;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select onboarded_at into v_done from public.profiles where id = v_user;
  if found then
    return v_done is not null;
  end if;
  select left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
                       split_part(u.email, '@', 1), 'user'), 80)
    into v_name
  from auth.users u where u.id = v_user;
  insert into public.profiles (id, full_name, locale)
  values (v_user, jsonb_build_object('ar', v_name, 'en', v_name),
          case when p_locale in ('ar', 'en', 'ur', 'bn', 'id') then p_locale else 'ar' end)
  on conflict (id) do nothing;
  return false;
end;
$$;
revoke execute on function public.ensure_my_profile from public, anon;
grant execute on function public.ensure_my_profile to authenticated;

-- أسئلة الملف: أول مرة تشترط موافقة الخصوصية، وبعدها لتعديل الملف من "حسابي"
create function public.save_my_profile(
  p_full_name text, p_locale text, p_phone text default null, p_job_title text default null,
  p_gender text default null, p_avatar_path text default null, p_privacy boolean default false
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := trim(coalesce(p_full_name, ''));
  v_first boolean;
begin
  select onboarded_at is null into v_first from public.profiles where id = v_user;
  if not found then
    raise exception 'profile_missing' using errcode = 'P0002';
  end if;
  if length(v_name) not between 2 and 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if p_gender is not null and p_gender not in ('male', 'female') then
    raise exception 'invalid_gender' using errcode = '22023';
  end if;
  if v_first and not p_privacy and not exists (
    select 1 from public.consents where user_id = v_user and kind = 'data_processing' and granted and withdrawn_at is null) then
    raise exception 'privacy_required' using errcode = '22023';
  end if;

  update public.profiles set
    full_name = jsonb_build_object('ar', v_name, 'en', v_name),
    locale = p_locale,
    phone = nullif(trim(p_phone), ''),
    job_title = nullif(trim(p_job_title), ''),
    avatar_path = nullif(p_avatar_path, ''),
    onboarded_at = coalesce(onboarded_at, now())
  where id = v_user;

  insert into public.profile_private (user_id, gender) values (v_user, p_gender)
  on conflict (user_id) do update set gender = excluded.gender, updated_at = now();

  if p_privacy and not exists (
    select 1 from public.consents where user_id = v_user and kind = 'data_processing' and granted and withdrawn_at is null) then
    insert into public.consents (user_id, kind, granted) values (v_user, 'data_processing', true);
  end if;
end;
$$;
revoke execute on function public.save_my_profile from public, anon;
grant execute on function public.save_my_profile to authenticated;

-- قالب "مهمة تعريفية" لكل شركة جديدة (بيانات القطاع مثل الأدوار الافتراضية، لا نصوص واجهة)
create function app.install_intro_template(p_company uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_tpl uuid;
  v_ver uuid;
begin
  insert into public.templates (company_id, name)
  values (p_company, '{"ar": "جولة أول يوم", "en": "First-day tour"}') returning id into v_tpl;
  insert into public.template_versions (company_id, template_id, version, expected_minutes, needs_final_photo)
  values (p_company, v_tpl, 1, 15, false) returning id into v_ver;
  insert into public.template_steps (company_id, version_id, position, title, instructions, needs_photo, photo_hint, expected_minutes, media_icon)
  values
    (p_company, v_ver, 0, '{"ar": "تعرّف على مهامك", "en": "Get to know your tasks"}',
     '{"ar": "هذه شاشة مهامك اليومية. كل مهمة خطوات تنجزها بالترتيب، وتضغط \"تم\" بعد كل خطوة.", "en": "This is your daily task screen. Each task has steps you do in order, tapping Done after each one."}',
     false, null, 3, 'checklist'),
    (p_company, v_ver, 1, '{"ar": "قابل مشرفك", "en": "Meet your supervisor"}',
     '{"ar": "اسأل مشرفك عن مكان عملك وأدواتك ومن تكلّم إذا احتجت مساعدة.", "en": "Ask your supervisor about your workplace, your tools and who to call for help."}',
     false, null, 10, 'handover'),
    (p_company, v_ver, 2, '{"ar": "صوّر مكان عملك", "en": "Photograph your workplace"}',
     '{"ar": "صورة واحدة واضحة لمكان عملك، حتى تتعوّد على إرفاق الصور.", "en": "One clear photo of your workplace, to get used to attaching photos."}',
     true, '{"ar": "صورة واضحة لمكان عملك", "en": "A clear photo of your workplace"}', 2, 'tool');
  update public.template_versions set status = 'published', published_at = now(), published_by = auth.uid() where id = v_ver;
  update public.company_settings set intro_template_id = v_tpl where company_id = p_company;
  return v_tpl;
end;
$$;


-- عضوية جديدة من دعوة أو طلب مقبول: المسمى من الملف، وقائمة أول يوم، والمهمة التعريفية
create function app.add_member_from_invite(p_company uuid, p_user uuid, p_site uuid, p_role uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_membership uuid;
  v_title text;
  v_tpl uuid;
  v_task uuid;
begin
  select job_title into v_title from public.profiles where id = p_user;
  insert into public.memberships (company_id, user_id, site_id, role_id, title)
  values (p_company, p_user, p_site, p_role,
          case when v_title is not null then jsonb_build_object('ar', v_title, 'en', v_title) end)
  returning id into v_membership;

  select intro_template_id into v_tpl from public.company_settings where company_id = p_company;
  if v_tpl is not null and exists (
    select 1 from public.templates t join public.template_versions v on v.template_id = t.id and v.status = 'published'
    where t.id = v_tpl and t.active) then
    v_task := app.create_task(p_company, v_tpl, p_site, now() + interval '1 day', null, p_user, null, 'normal', null);
  end if;
  insert into public.member_onboarding (membership_id, company_id, user_id, intro_task_id)
  values (v_membership, p_company, p_user, v_task);

  -- يدخل الشركة الجديدة مباشرة بعد تجديد الرمز
  insert into public.user_preferences (user_id, active_membership_id) values (p_user, v_membership)
  on conflict (user_id) do update set active_membership_id = excluded.active_membership_id, updated_at = now();
  return v_membership;
end;
$$;

create function app.join_fail(p_user uuid, p_error text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.join_attempts (user_id, ok) values (p_user, false);
  return jsonb_build_object('ok', false, 'error', p_error);
end;
$$;

-- يفحص الرمز ويعيد الدعوة الصالحة، أو خطأ (المحاولة الفاشلة تُسجّل ولا تُلغى برفع خطأ)
create function app.find_invite(p_code text, out v_inv public.invites, out v_error text)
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
  -- 10 محاولات خاطئة في الساعة لكل حساب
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
    -- الدعوة الشخصية لإيميل محدد: من يعرف الرمز بحساب آخر لا يدخل بها
    v_error := 'email_mismatch';
  elsif exists (select 1 from public.memberships m where m.user_id = v_user and m.company_id = v_inv.company_id and m.active) then
    v_error := 'already_member';
  elsif v_inv.kind = 'team' and exists (
    select 1 from public.join_requests r where r.user_id = v_user and r.company_id = v_inv.company_id and r.status = 'pending') then
    v_error := 'already_requested';
  elsif app.company_full(v_inv.company_id) then
    v_error := 'company_full';
  end if;
end;
$$;

-- قبل الانضمام: اسم الشركة والموقع والدور، ونوع الدعوة
create function public.invite_lookup(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r record;
begin
  select * into r from app.find_invite(p_code);
  if r.v_error in ('invalid_code', 'email_mismatch') then
    return app.join_fail(auth.uid(), r.v_error);
  elsif r.v_error is not null then
    return jsonb_build_object('ok', false, 'error', r.v_error);
  end if;
  return jsonb_build_object('ok', true, 'kind', (r.v_inv).kind,
    'company', (select c.name from public.companies c where c.id = (r.v_inv).company_id),
    'site', (select s.name from public.sites s where s.id = (r.v_inv).site_id),
    'role', (select x.name from public.roles x where x.id = (r.v_inv).role_id));
end;
$$;
revoke execute on function public.invite_lookup from public, anon;
grant execute on function public.invite_lookup to authenticated;

-- الانضمام برمز (رابط أو 6 خانات أو QR — كلها نفس الرمز): الشخصية تدخل مباشرة، ورمز الفريق ينتظر الموافقة
create function public.join_with_code(p_code text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r record;
  v_inv public.invites;
  v_membership uuid;
  v_request uuid;
begin
  select * into r from app.find_invite(p_code);
  if r.v_error in ('invalid_code', 'email_mismatch') then
    return app.join_fail(v_user, r.v_error);
  elsif r.v_error is not null then
    return jsonb_build_object('ok', false, 'error', r.v_error);
  end if;
  v_inv := r.v_inv;
  insert into public.join_attempts (user_id, ok) values (v_user, true);

  if v_inv.kind = 'personal' then
    v_membership := app.add_member_from_invite(v_inv.company_id, v_user, v_inv.site_id, v_inv.role_id);
    update public.invites set used_at = now(), used_by = v_user, uses = 1 where id = v_inv.id;
    return jsonb_build_object('ok', true, 'status', 'joined', 'membership_id', v_membership);
  end if;

  insert into public.join_requests (company_id, invite_id, user_id, site_id, role_id)
  values (v_inv.company_id, v_inv.id, v_user, v_inv.site_id, v_inv.role_id)
  returning id into v_request;
  update public.invites set uses = uses + 1 where id = v_inv.id;
  perform app.notify_permission(v_inv.company_id, v_inv.site_id, 'people.approve', 'join_request', null,
    jsonb_build_object('request_id', v_request, 'name', (select p.full_name from public.profiles p where p.id = v_user)));
  return jsonb_build_object('ok', true, 'status', 'pending', 'request_id', v_request);
end;
$$;
revoke execute on function public.join_with_code from public, anon;
grant execute on function public.join_with_code to authenticated;

-- طلباتي (لشاشة "بانتظار الموافقة"): صاحب الطلب ليس عضواً بعد فلا يرى الشركة مباشرة
create function public.my_join_requests()
returns table (id uuid, status text, company_name jsonb, site_name jsonb, created_at timestamptz, decided_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.status, c.name, s.name, r.created_at, r.decided_at
  from public.join_requests r
  join public.companies c on c.id = r.company_id
  join public.sites s on s.id = r.site_id
  where r.user_id = auth.uid() and (r.status = 'pending' or r.decided_at > now() - interval '30 days')
  order by r.created_at desc
  limit 20
$$;
revoke execute on function public.my_join_requests from public, anon;
grant execute on function public.my_join_requests to authenticated;

create function public.join_request_cancel(p_request uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.join_requests set status = 'cancelled', decided_at = now(), decided_by = auth.uid()
  where id = p_request and user_id = auth.uid() and status = 'pending';
  if not found then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.join_request_cancel from public, anon;
grant execute on function public.join_request_cancel to authenticated;

-- طلبات الانضمام لمن يقبلها: الاسم والمسمى والإيميل (ليتأكد من هوية الشخص)
create function public.company_join_requests()
returns table (id uuid, user_id uuid, full_name jsonb, job_title text, email text, phone text,
               site_id uuid, site_name jsonb, role_id uuid, role_name jsonb, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.user_id, p.full_name, p.job_title, u.email, p.phone, r.site_id, s.name, r.role_id, x.name, r.created_at
  from public.join_requests r
  join public.profiles p on p.id = r.user_id
  join auth.users u on u.id = r.user_id
  join public.sites s on s.id = r.site_id
  join public.roles x on x.id = r.role_id
  where r.company_id = app.current_company_id() and r.status = 'pending'
    and (app.has_permission('people.manage') or app.has_permission('people.approve', r.site_id))
  order by r.created_at
$$;
revoke execute on function public.company_join_requests from public, anon;
grant execute on function public.company_join_requests to authenticated;

-- القبول أو الرفض (المشرف في موقعه، أو من يدير الموظفين). يمكن تغيير الدور عند القبول، إلا الملكية
create function public.join_request_decide(p_request uuid, p_approve boolean, p_role uuid default null)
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
  -- تغيير الدور لمن يدير الموظفين فقط؛ والملكية لا تُمنح هنا
  if v_role <> v_req.role_id and not app.has_permission('people.manage') then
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
revoke execute on function public.join_request_decide from public, anon;
grant execute on function public.join_request_decide to authenticated;

-- قائمة أول يوم لعضويتي النشطة: التعليمات، المشرف ومكانه، والمهمة التعريفية
create function public.my_first_day() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'read_note_at', o.read_note_at,
    'met_supervisor_at', o.met_supervisor_at,
    'dismissed_at', o.dismissed_at,
    'welcome_note', cs.welcome_note,
    'work_hours', cs.work_hours,
    'site', jsonb_build_object('name', s.name, 'lat', s.lat, 'lng', s.lng),
    'supervisors', coalesce((
      select jsonb_agg(jsonb_build_object('name', p.full_name, 'phone', p.phone, 'role', r.name) order by r.key = 'supervisor' desc, p.created_at)
      from public.memberships m2
      join public.roles r on r.id = m2.role_id
      join public.profiles p on p.id = m2.user_id
      where m2.company_id = o.company_id and m2.active and m2.user_id <> o.user_id
        and ((m2.site_id = m.site_id and r.key in ('supervisor', 'branch_manager')) or r.key = 'owner')
    ), '[]'),
    'intro_task', case when t.id is not null then jsonb_build_object('id', t.id, 'code', t.code, 'status', t.status) end
  )
  from public.member_onboarding o
  join public.memberships m on m.id = o.membership_id
  join public.sites s on s.id = m.site_id
  join public.company_settings cs on cs.company_id = o.company_id
  left join public.tasks t on t.id = o.intro_task_id
  where o.membership_id = app.current_membership_id() and o.user_id = auth.uid()
$$;
revoke execute on function public.my_first_day from public, anon;
grant execute on function public.my_first_day to authenticated;

create function public.first_day_mark(p_item text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_item not in ('note', 'supervisor', 'dismiss') then
    raise exception 'invalid_item' using errcode = '22023';
  end if;
  update public.member_onboarding set
    read_note_at = case when p_item = 'note' then coalesce(read_note_at, now()) else read_note_at end,
    met_supervisor_at = case when p_item = 'supervisor' then coalesce(met_supervisor_at, now()) else met_supervisor_at end,
    dismissed_at = case when p_item = 'dismiss' then coalesce(dismissed_at, now()) else dismissed_at end
  where membership_id = app.current_membership_id() and user_id = auth.uid();
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.first_day_mark from public, anon;
grant execute on function public.first_day_mark to authenticated;

-- الدوال الداخلية لا تُستدعى من الواجهة
revoke execute on function app.add_member_from_invite, app.join_fail, app.find_invite, app.install_intro_template,
  app.new_invite_code, app.invite_guard from public, anon, authenticated;
revoke execute on function public.invite_create_personal, public.invite_create_team, public.invite_revoke from public, anon;
grant execute on function public.invite_create_personal, public.invite_create_team, public.invite_revoke to authenticated;

-- ── 7ب) لوحة مسؤول المنصة، والمقاعد، ووصول المنصة ───────────────────────

-- صلاحية من العضوية فقط (بلا زيارة المنصة): إعدادات الوصول يقررها أهل الشركة، لا الزائر
create function app.member_can(perm text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m join public.role_permissions rp on rp.role_id = m.role_id
    where m.user_id = auth.uid() and m.active and m.company_id = app.current_company_id() and rp.permission_key = perm)
$$;

create function app.platform_guard() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

-- إنشاء شركة بعد التعاقد: مسؤول المنصة فقط. بلا عضوية له؛ وإذن إعداد 7 أيام يظهر في سجل الشركة
create function public.create_company(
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
  if p_pack not in ('catering', 'field_ops', 'facilities', 'blank') then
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

-- قائمة الشركات للوحة المنصة
create function public.platform_companies()
returns table (id uuid, name jsonb, business_type text, status text, seat_limit integer, seats_used integer,
               data_access text, access_until timestamptz, managers integer, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  return query
  select c.id, c.name::jsonb, c.business_type, c.status, c.seat_limit, app.seats_used(c.id), c.data_access,
    (select max(g.expires_at) from public.company_access_grants g
     where g.company_id = c.id and g.revoked_at is null and g.expires_at > now()),
    (select count(*)::integer from public.memberships m join public.roles r on r.id = m.role_id
     where m.company_id = c.id and m.active and r.key = 'owner'),
    c.created_at
  from public.companies c where not c.is_demo
  order by c.created_at desc;
end;
$$;

-- العقد: حد المقاعد، والإيقاف عند انتهاء العقد أو إعادة التفعيل
create function public.platform_set_company(p_company uuid, p_seat_limit integer, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  if p_status not in ('active', 'suspended') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  update public.companies set seat_limit = p_seat_limit, status = p_status where id = p_company and not is_demo;
  if not found then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- أول دعوة لمدير الشركة نفسه: شخصية بدور المالك (كل الصلاحيات داخل شركته)
create function public.platform_invite_manager(p_company uuid, p_email text, p_name text default null, p_days integer default 14)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_email text := lower(trim(p_email));
  v_code text := app.new_invite_code();
  v_site uuid;
  v_role uuid;
begin
  if v_email !~ '^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$' or length(v_email) > 254 then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if p_days not between 1 and 30 then
    raise exception 'invalid_days' using errcode = '22023';
  end if;
  select s.id into v_site from public.sites s where s.company_id = p_company order by s.created_at limit 1;
  select r.id into v_role from public.roles r where r.company_id = p_company and r.key = 'owner';
  if v_site is null or v_role is null then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
  if app.company_full(p_company) then
    raise exception 'seat_limit' using errcode = '54000';
  end if;
  insert into public.invites (company_id, site_id, role_id, kind, code, email, full_name, created_by, expires_at)
  values (p_company, v_site, v_role, 'personal', v_code, v_email,
          case when nullif(trim(p_name), '') is not null then jsonb_build_object('ar', trim(p_name), 'en', trim(p_name)) end,
          v_admin, now() + make_interval(days => p_days));
  return v_code;
end;
$$;

-- دخول مسؤول المنصة لشركة: حسب إعداد الشركة، أو طوارئ بسبب مكتوب. لا تنبيه للشركة، لكن سطر دائم في سجلها
create function public.platform_enter_company(p_company uuid, p_reason text default null, p_emergency boolean default false)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_mode text;
  v_grant timestamptz;
  v_until timestamptz := now() + interval '4 hours';
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select data_access into v_mode from public.companies where id = p_company and not is_demo;
  if not found then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
  if p_emergency then
    if v_reason is null or length(v_reason) < 5 then
      raise exception 'reason_required' using errcode = '22023';
    end if;
  elsif v_mode = 'on_request' then
    select max(expires_at) into v_grant from public.company_access_grants
    where company_id = p_company and revoked_at is null and expires_at > now();
    if v_grant is null then
      raise exception 'access_not_granted' using errcode = '42501';
    end if;
    v_until := least(v_until, v_grant);
  end if;

  insert into public.platform_visits (user_id, company_id, emergency, expires_at)
  values (v_admin, p_company, p_emergency, v_until)
  on conflict (user_id) do update set company_id = excluded.company_id, emergency = excluded.emergency,
    expires_at = excluded.expires_at, created_at = now();

  perform app.append_audit(p_company, v_admin, 'platform_access', 'companies', p_company::text,
    case when p_emergency then '{"ar": "دخول طوارئ من مسؤول المنصة", "en": "Emergency access by the platform admin"}'::jsonb
         else '{"ar": "دخول مسؤول المنصة", "en": "Platform admin access"}'::jsonb end,
    jsonb_build_object('reason', left(v_reason, 500), 'emergency', p_emergency, 'mode', v_mode, 'until', v_until));
  return v_until;
end;
$$;

create function public.platform_leave() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid;
begin
  perform app.platform_guard();
  delete from public.platform_visits where user_id = auth.uid() returning company_id into v_company;
  if v_company is not null then
    perform app.append_audit(v_company, auth.uid(), 'platform_access', 'companies', v_company::text,
      '{"ar": "خروج مسؤول المنصة", "en": "Platform admin left"}', null);
  end if;
end;
$$;

-- عدّاد المقاعد للشركة: "45 من 50"
create function public.company_seats() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('used', app.seats_used(c.id), 'limit', c.seat_limit)
  from public.companies c
  where c.id = app.current_company_id()
    and (app.has_permission('people.manage') or app.has_permission('people.approve'))
$$;

-- وصول المنصة كما تراه الشركة: الوضع والإذن الساري
create function public.company_access_state() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('mode', c.data_access, 'grant', (
    select jsonb_build_object('id', g.id, 'kind', g.kind, 'expires_at', g.expires_at)
    from public.company_access_grants g
    where g.company_id = c.id and g.revoked_at is null and g.expires_at > now()
    order by g.expires_at desc limit 1))
  from public.companies c
  where c.id = app.current_company_id() and app.member_can('settings.manage')
$$;

create function app.end_platform_visits(p_company uuid) returns void
language sql security definer set search_path = ''
as $$ delete from public.platform_visits where company_id = p_company and not emergency $$;

create function public.company_set_data_access(p_mode text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.member_can('settings.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_mode not in ('always', 'on_request') then
    raise exception 'invalid_mode' using errcode = '22023';
  end if;
  update public.companies set data_access = p_mode where id = app.current_company_id();
  if p_mode = 'on_request' and not exists (
    select 1 from public.company_access_grants where company_id = app.current_company_id()
      and revoked_at is null and expires_at > now()) then
    perform app.end_platform_visits(app.current_company_id());
  end if;
end;
$$;

-- إذن مؤقت (مثلاً 24 ساعة) ينتهي وحده
create function public.access_grant(p_hours integer) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_until timestamptz := now() + make_interval(hours => p_hours);
begin
  if not app.member_can('settings.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_hours not between 1 and 168 then
    raise exception 'invalid_hours' using errcode = '22023';
  end if;
  update public.company_access_grants set revoked_at = now()
  where company_id = app.current_company_id() and revoked_at is null and expires_at > now();
  insert into public.company_access_grants (company_id, kind, granted_by, expires_at)
  values (app.current_company_id(), 'manual', auth.uid(), v_until);
  return v_until;
end;
$$;

create function public.access_revoke() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.member_can('settings.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  update public.company_access_grants set revoked_at = now()
  where company_id = app.current_company_id() and revoked_at is null and expires_at > now();
  if (select data_access from public.companies where id = app.current_company_id()) = 'on_request' then
    perform app.end_platform_visits(app.current_company_id());
  end if;
end;
$$;

create function public.i_am_platform_admin() returns boolean
language sql stable as $$ select app.is_platform_admin() $$;

revoke execute on function public.create_company, public.platform_companies, public.platform_set_company,
  public.platform_invite_manager, public.platform_enter_company, public.platform_leave, public.company_seats,
  public.company_access_state, public.company_set_data_access, public.access_grant, public.access_revoke,
  public.i_am_platform_admin from public, anon;
grant execute on function public.create_company, public.platform_companies, public.platform_set_company,
  public.platform_invite_manager, public.platform_enter_company, public.platform_leave, public.company_seats,
  public.company_access_state, public.company_set_data_access, public.access_grant, public.access_revoke,
  public.i_am_platform_admin to authenticated;
grant execute on function app.member_can to authenticated, service_role;
revoke execute on function app.platform_guard, app.end_platform_visits from public, anon, authenticated;

-- ── 8) حذف الحساب يمسح بيانات الملف الجديدة أيضاً (PDPL) ──────────────────
-- ملف الصورة نفسه يحذفه التطبيق من التخزين بجلسة صاحبه قبل استدعاء الحذف.
create or replace function public.account_delete(p_confirm text) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  r record;
begin
  if v_uid is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(p_confirm, '') <> 'delete' then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.memberships m join public.companies c on c.id = m.company_id where m.user_id = v_uid and c.is_demo) then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if exists (
    select 1 from public.memberships m join public.roles ro on ro.id = m.role_id
    where m.user_id = v_uid and m.active and ro.key = 'owner'
      and not exists (select 1 from public.memberships m2 join public.roles r2 on r2.id = m2.role_id
                      where m2.company_id = m.company_id and m2.active and r2.key = 'owner' and m2.user_id <> v_uid)) then
    raise exception 'last_owner' using errcode = 'check_violation';
  end if;

  for r in select distinct company_id from public.memberships where user_id = v_uid loop
    perform app.append_audit(r.company_id, v_uid, 'account_deleted', 'profiles', v_uid::text, null, null);
  end loop;
  update public.profiles set full_name = '{"ar": "مستخدم محذوف", "en": "Deleted user"}', phone = null,
    job_title = null, avatar_path = null where id = v_uid;
  delete from public.profile_private where user_id = v_uid;
  update public.join_requests set status = 'cancelled', decided_at = now(), decided_by = v_uid
  where user_id = v_uid and status = 'pending';
  update public.memberships set active = false where user_id = v_uid;
  update public.devices set revoked_at = now() where user_id = v_uid and revoked_at is null;
  delete from public.push_subscriptions where user_id = v_uid;
  delete from public.user_preferences where user_id = v_uid;
  delete from auth.sessions where user_id = v_uid;
  update auth.users set email = 'deleted-' || v_uid || '@invalid.tick', phone = null, raw_user_meta_data = '{}',
    banned_until = 'infinity' where id = v_uid;
end;
$fn$;
