-- ═══════════════════════════════════════════════════════════════════════════
-- لوحة صاحب المنصة
-- 1) التحقق بخطوتين إلزامي (aal2) لكل طريق للمنصة، وتأكيد كلمة السر قبل دخول الطوارئ
-- 2) سجل كامل لأفعال المنصة (إضافة فقط)
-- 3) العقد، والإيقاف التلقائي بعد المهلة
-- 4) النظرة العامة، جدول الشركات، صفحة الشركة، الصحة والسعة، التصدير
-- 5) طلبات الدعم، 6) مكتبة القوالب ونسخ التجهيز، 7) إعلان لمديري الشركات
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1) التحقق بخطوتين ──────────────────────────────────────────────────────────
-- مستوى الجلسة من الرمز: aal2 = دخل بكلمة السر أو الرمز ثم رمز تطبيق المصادقة
create function app.session_aal2() returns boolean
language sql stable set search_path = ''
as $$ select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' $$;

-- مسؤول منصة بجلسة aal2: الشرط الوحيد لكل قراءة وكتابة في المنصة
create function app.platform_ok() returns boolean
language sql stable security definer set search_path = ''
as $$ select app.is_platform_admin() and app.session_aal2() $$;

create or replace function app.platform_guard() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not app.session_aal2() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

-- الزيارة لا تعطي صلاحيات إلا بجلسة aal2 (RLS عبر has_permission)
create or replace function app.platform_visit_active() returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.session_aal2() and exists (
    select 1 from public.platform_visits v join public.platform_admins a on a.user_id = v.user_id
    where v.user_id = auth.uid() and v.company_id = app.current_company_id() and v.expires_at > now())
$$;

-- خطاف الجلسة: الزيارة في الرمز فقط لجلسة aal2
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
    if coalesce(v_claims ->> 'aal', '') = 'aal2' then
      select v.company_id, v.emergency into v_visit from public.platform_visits v
      join public.companies c on c.id = v.company_id
      where v.user_id = v_user and v.expires_at > now();
      if found then
        return jsonb_set(event, '{claims}', v_claims || jsonb_build_object(
          'company_id', v_visit.company_id, 'app_role', 'owner', 'platform_visit', true));
      end if;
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

-- ── 2) سجل المنصة: كل فعل لمسؤول المنصة، إضافة فقط ─────────────────────────────
-- company_id بلا مفتاح أجنبي (مثل actor_id في audit_log): السجل لا يتغير أبداً
create table public.platform_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  company_id uuid,
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
  at timestamptz not null default clock_timestamp()
);
create index platform_log_at_idx on public.platform_log (id desc);
create index platform_log_company_idx on public.platform_log (company_id, id desc);
alter table public.platform_log enable row level security;
create policy platform_log_select on public.platform_log for select to authenticated using (app.platform_ok());
revoke insert, update, delete, truncate on public.platform_log from authenticated, anon;
create trigger platform_log_append_only before update or delete on public.platform_log
for each row execute function app.append_only();

create function app.platform_note(p_action text, p_company uuid, p_details jsonb default '{}') returns void
language sql security definer set search_path = ''
as $$ insert into public.platform_log (actor_id, action, company_id, details) values (auth.uid(), p_action, p_company, coalesce(p_details, '{}')) $$;

-- إنشاء الشركة من المعالج (create_company) يُسجّل هنا
create function app.platform_log_company_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.is_platform_admin() then
    perform app.platform_note('company.create', new.id, jsonb_build_object('name', new.name, 'seat_limit', new.seat_limit));
  end if;
  return new;
end;
$$;
create trigger companies_platform_log after insert on public.companies
for each row execute function app.platform_log_company_insert();

-- ── 3) العقد ───────────────────────────────────────────────────────────────────
-- للمنصة فقط: الشركة لا ترى عقدها هنا (القيمة الشهرية تذكير خاص بصاحب المنصة)
create table public.company_contracts (
  company_id uuid primary key references public.companies on delete cascade,
  starts_on date,
  ends_on date,
  contact_name text check (contact_name is null or length(contact_name) between 1 and 80),
  contact_phone text check (contact_phone is null or contact_phone ~ '^\+[1-9][0-9]{7,14}$'),
  contact_email text check (contact_email is null or (length(contact_email) <= 254 and contact_email ~ '^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$')),
  monthly_value numeric(12, 2) check (monthly_value is null or monthly_value between 0 and 10000000),
  notes text check (notes is null or length(notes) <= 2000),
  auto_suspend boolean not null default false,
  grace_days integer not null default 7 check (grace_days between 0 and 90),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
alter table public.company_contracts enable row level security;
create policy company_contracts_platform on public.company_contracts for select to authenticated using (app.platform_ok());
revoke insert, update, delete, truncate on public.company_contracts from authenticated, anon;

-- وصول المنصة لبيانات الشركة الآن: "دائماً"، أو إذن ساري. الطوارئ له طريقه المسجّل
create function app.platform_can_read(p_company uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.companies c where c.id = p_company and not c.is_demo and (
    c.data_access = 'always' or exists (
      select 1 from public.company_access_grants g
      where g.company_id = c.id and g.revoked_at is null and g.expires_at > now())))
$$;

-- الإيقاف التلقائي بعد المهلة (اختياري لكل عقد) — يومياً بعد منتصف الليل بتوقيت الرياض
create function app.platform_contracts_daily() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Riyadh')::date;
  v_row record;
  v_n integer := 0;
begin
  for v_row in
    select c.id, k.ends_on, k.grace_days from public.company_contracts k
    join public.companies c on c.id = k.company_id
    where k.auto_suspend and k.ends_on is not null and c.status = 'active' and not c.is_demo
      and k.ends_on + k.grace_days < v_today
  loop
    update public.companies set status = 'suspended' where id = v_row.id;
    perform app.platform_note('contract.auto_suspend', v_row.id,
      jsonb_build_object('ends_on', v_row.ends_on, 'grace_days', v_row.grace_days));
    perform app.append_audit(v_row.id, null, 'update', 'companies', v_row.id::text,
      '{"ar": "أُوقفت الشركة تلقائياً بانتهاء العقد", "en": "Company suspended automatically at contract end"}',
      jsonb_build_object('status', 'suspended', 'ends_on', v_row.ends_on));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
select cron.schedule('platform-contracts-daily', '15 21 * * *', 'select app.platform_contracts_daily()');

create function public.platform_contract_save(
  p_company uuid, p_starts date, p_ends date, p_seat_limit integer,
  p_contact_name text default null, p_contact_phone text default null, p_contact_email text default null,
  p_monthly numeric default null, p_notes text default null, p_auto_suspend boolean default false, p_grace integer default 7
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_email text := nullif(lower(trim(coalesce(p_contact_email, ''))), '');
  v_phone text := nullif(regexp_replace(coalesce(p_contact_phone, ''), '[\s()-]', '', 'g'), '');
begin
  if not exists (select 1 from public.companies where id = p_company and not is_demo) then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
  if p_seat_limit is not null and p_seat_limit not between 1 and 100000 then
    raise exception 'invalid_seats' using errcode = '22023';
  end if;
  insert into public.company_contracts (company_id, starts_on, ends_on, contact_name, contact_phone, contact_email,
    monthly_value, notes, auto_suspend, grace_days, updated_at)
  values (p_company, p_starts, p_ends, nullif(trim(coalesce(p_contact_name, '')), ''), v_phone, v_email,
    p_monthly, nullif(trim(coalesce(p_notes, '')), ''), coalesce(p_auto_suspend, false), coalesce(p_grace, 7), now())
  on conflict (company_id) do update set starts_on = excluded.starts_on, ends_on = excluded.ends_on,
    contact_name = excluded.contact_name, contact_phone = excluded.contact_phone, contact_email = excluded.contact_email,
    monthly_value = excluded.monthly_value, notes = excluded.notes, auto_suspend = excluded.auto_suspend,
    grace_days = excluded.grace_days, updated_at = now();
  update public.companies set seat_limit = p_seat_limit where id = p_company;
  perform app.platform_note('contract.save', p_company, jsonb_build_object(
    'starts_on', p_starts, 'ends_on', p_ends, 'seat_limit', p_seat_limit, 'auto_suspend', coalesce(p_auto_suspend, false)));
end;
$$;

-- ── 4) الشركات ─────────────────────────────────────────────────────────────────
-- آخر نشاط حقيقي في الشركة (بلا دخول المنصة نفسها)
create function app.company_last_activity(p_company uuid) returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select a.at from public.audit_log a
  where a.company_id = p_company and a.action <> 'platform_access'
    and (a.actor_id is null or not exists (select 1 from public.platform_admins p where p.user_id = a.actor_id))
  order by a.id desc limit 1
$$;

create index if not exists audit_log_at_idx on public.audit_log (at);

drop function public.platform_companies();
create function public.platform_companies()
returns table (id uuid, name jsonb, business_type text, status text, seat_limit integer, seats_used integer,
               data_access text, access_until timestamptz, managers integer, created_at timestamptz,
               contract_starts date, contract_ends date, auto_suspend boolean, last_activity timestamptz,
               active_7d integer, tasks_today integer, done_today integer, late integer, open_support integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh';
begin
  perform app.platform_guard();
  return query
  select c.id, c.name::jsonb, c.business_type, c.status, c.seat_limit, app.seats_used(c.id), c.data_access,
    (select max(g.expires_at) from public.company_access_grants g
     where g.company_id = c.id and g.revoked_at is null and g.expires_at > now()),
    (select count(*)::integer from public.memberships m join public.roles r on r.id = m.role_id
     where m.company_id = c.id and m.active and r.key = 'owner'),
    c.created_at, k.starts_on, k.ends_on, coalesce(k.auto_suspend, false),
    app.company_last_activity(c.id),
    (select count(distinct a.actor_id)::integer from public.audit_log a
     where a.company_id = c.id and a.at > now() - interval '7 days' and a.actor_id is not null
       and not exists (select 1 from public.platform_admins p where p.user_id = a.actor_id)),
    (select count(*)::integer from public.tasks t
     where t.company_id = c.id and t.due_at >= v_day_start and t.due_at < v_day_start + interval '1 day' and t.status <> 'cancelled'),
    (select count(*)::integer from public.tasks t
     where t.company_id = c.id and t.due_at >= v_day_start and t.due_at < v_day_start + interval '1 day' and t.status = 'completed'),
    (select count(*)::integer from public.tasks t
     where t.company_id = c.id and t.due_at < now() and t.due_at > now() - interval '30 days'
       and t.status not in ('completed', 'cancelled')),
    (select count(*)::integer from public.support_requests s where s.company_id = c.id and s.status <> 'closed')
  from public.companies c
  left join public.company_contracts k on k.company_id = c.id
  where not c.is_demo
  order by c.created_at desc;
end;
$$;

-- النظرة العامة: أرقام كل الشركات معاً
create function public.platform_overview() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh';
begin
  perform app.platform_guard();
  return (
    with co as (select c.id, c.status, c.seat_limit from public.companies c where not c.is_demo)
    select jsonb_build_object(
      'active', (select count(*) from co where status = 'active'),
      'suspended', (select count(*) from co where status = 'suspended'),
      'staff', (select coalesce(sum(app.seats_used(id)), 0) from co),
      'seats', (select sum(seat_limit) from co),
      'staff_limited', (select coalesce(sum(app.seats_used(id)), 0) from co where seat_limit is not null),
      'active_today', (select count(distinct a.actor_id) from public.audit_log a
        where a.at >= v_day_start and a.actor_id is not null and a.company_id in (select id from co)
          and not exists (select 1 from public.platform_admins p where p.user_id = a.actor_id)),
      'tasks_today', (select count(*) from public.tasks t where t.company_id in (select id from co)
        and t.due_at >= v_day_start and t.due_at < v_day_start + interval '1 day' and t.status <> 'cancelled'),
      'done_today', (select count(*) from public.tasks t where t.company_id in (select id from co)
        and t.due_at >= v_day_start and t.due_at < v_day_start + interval '1 day' and t.status = 'completed'),
      'late', (select count(*) from public.tasks t where t.company_id in (select id from co)
        and t.due_at < now() and t.due_at > now() - interval '30 days' and t.status not in ('completed', 'cancelled')),
      'open_support', (select count(*) from public.support_requests s where s.status <> 'closed'
        and s.company_id in (select id from co))
    )
  );
end;
$$;

-- الصحة والسعة: حجم القاعدة (من 500MB) والملفات (من 1GB في الباقة المجانية)، وتقدير لكل شركة
-- التقدير: صفوف الشركة في كل جدول × متوسط حجم الصف في ذلك الجدول، وملفاتها من مسار التخزين (أول مجلد = الشركة)
create function public.platform_health() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_t record;
  v_r record;
  v_total bigint;
  v_bytes bigint;
  v_est jsonb := '{}';
  v_files jsonb;
begin
  perform app.platform_guard();
  for v_t in
    select c.relname::text as tbl, c.oid from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    v_bytes := pg_total_relation_size(v_t.oid);
    if v_bytes = 0 then continue; end if;
    execute format('select count(*) from public.%I', v_t.tbl) into v_total;
    if v_total = 0 then continue; end if;
    for v_r in execute format('select company_id::text as cid, count(*) as n from public.%I where company_id is not null group by 1', v_t.tbl) loop
      v_est := jsonb_set(v_est, array[v_r.cid],
        to_jsonb(coalesce((v_est ->> v_r.cid)::bigint, 0) + (v_r.n * v_bytes / v_total)));
    end loop;
  end loop;

  select coalesce(jsonb_object_agg(cid, bytes), '{}') into v_files from (
    select (storage.foldername(o.name))[1] as cid, sum(coalesce((o.metadata ->> 'size')::bigint, 0)) as bytes
    from storage.objects o group by 1) f
  where cid ~ '^[0-9a-f-]{36}$';

  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'db_limit', 500 * 1024 * 1024,
    'files_bytes', (select coalesce(sum(coalesce((o.metadata ->> 'size')::bigint, 0)), 0) from storage.objects o),
    'files_limit', 1024 * 1024 * 1024,
    'companies', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name,
        'db_bytes', coalesce((v_est ->> c.id::text)::bigint, 0),
        'files_bytes', coalesce((v_files ->> c.id::text)::bigint, 0))
      order by coalesce((v_est ->> c.id::text)::bigint, 0) + coalesce((v_files ->> c.id::text)::bigint, 0) desc), '[]')
      from public.companies c where not c.is_demo)
  );
end;
$$;

-- صفحة الشركة: نظرة، الأعضاء والدعوات، الإعدادات، العقد، وسجل دخولك وطوارئك
create function public.platform_company(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh';
  v_read boolean;
begin
  perform app.platform_guard();
  if not exists (select 1 from public.companies where id = p_company and not is_demo) then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
  v_read := app.platform_can_read(p_company);
  return (
    select jsonb_build_object(
      'id', c.id, 'name', c.name, 'business_type', c.business_type, 'status', c.status, 'pack', c.pack,
      'seat_limit', c.seat_limit, 'seats_used', app.seats_used(c.id), 'data_access', c.data_access,
      'created_at', c.created_at, 'can_read', v_read,
      'access_until', (select max(g.expires_at) from public.company_access_grants g
        where g.company_id = c.id and g.revoked_at is null and g.expires_at > now()),
      'modules', s.modules,
      'sites', (select count(*) from public.sites x where x.company_id = c.id),
      'templates', (select count(*) from public.templates x where x.company_id = c.id and x.active),
      'last_activity', app.company_last_activity(c.id),
      'contract', (select to_jsonb(k) - 'company_id' from public.company_contracts k where k.company_id = c.id),
      -- آخر 14 يوماً: الأشخاص النشطون، والمهام المستحقة والمنجزة
      'days', (select jsonb_agg(jsonb_build_object(
          'day', (d at time zone 'Asia/Riyadh')::date,
          'active', (select count(distinct a.actor_id) from public.audit_log a
            where a.company_id = c.id and a.at >= d and a.at < d + interval '1 day' and a.actor_id is not null
              and not exists (select 1 from public.platform_admins p where p.user_id = a.actor_id)),
          'tasks', (select count(*) from public.tasks t where t.company_id = c.id
            and t.due_at >= d and t.due_at < d + interval '1 day' and t.status <> 'cancelled'),
          'done', (select count(*) from public.tasks t where t.company_id = c.id
            and t.due_at >= d and t.due_at < d + interval '1 day' and t.status = 'completed')) order by d)
        from generate_series(v_day_start - interval '13 days', v_day_start, interval '1 day') d),
      'roles', (select coalesce(jsonb_agg(jsonb_build_object('key', r.key, 'name', r.name, 'count', n) order by n desc), '[]')
        from (select r.key, r.name, count(*) as n from public.memberships m join public.roles r on r.id = m.role_id
              where m.company_id = c.id and m.active group by r.key, r.name) r),
      -- المدراء دائماً (جهة التعاقد)، وبقية الأعضاء فقط مع الوصول الساري
      'members', (select coalesce(jsonb_agg(jsonb_build_object(
          'name', p.full_name, 'email', u.email, 'role', r.name, 'role_key', r.key, 'site', st.name,
          'active', m.active, 'joined', m.created_at) order by (r.key = 'owner') desc, m.created_at), '[]')
        from public.memberships m
        join public.profiles p on p.id = m.user_id
        join public.roles r on r.id = m.role_id
        join public.sites st on st.id = m.site_id
        left join auth.users u on u.id = m.user_id
        where m.company_id = c.id and (r.key = 'owner' or v_read)
          and not exists (select 1 from public.platform_admins a where a.user_id = m.user_id)),
      'invites', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', i.id, 'email', i.email, 'name', i.full_name, 'role', r.name, 'code', i.code,
          'expires_at', i.expires_at, 'created_at', i.created_at) order by i.created_at desc), '[]')
        from public.invites i join public.roles r on r.id = i.role_id
        where i.company_id = c.id and i.kind = 'personal' and i.used_at is null and i.revoked_at is null
          and exists (select 1 from public.platform_admins a where a.user_id = i.created_by)),
      'visits', (select coalesce(jsonb_agg(jsonb_build_object(
          'at', a.at, 'summary', a.summary, 'emergency', coalesce((a.diff ->> 'emergency')::boolean, false),
          'reason', a.diff ->> 'reason', 'until', a.diff ->> 'until', 'actor', pr.full_name) order by a.id desc), '[]')
        from (select * from public.audit_log a where a.company_id = c.id and a.action = 'platform_access'
              order by a.id desc limit 100) a
        left join public.profiles pr on pr.id = a.actor_id)
    )
    from public.companies c join public.company_settings s on s.company_id = c.id
    where c.id = p_company
  );
end;
$$;

create or replace function public.platform_set_company(p_company uuid, p_seat_limit integer, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_old text;
begin
  perform app.platform_guard();
  if p_status not in ('active', 'suspended') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  select status into v_old from public.companies where id = p_company and not is_demo;
  if not found then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
  update public.companies set seat_limit = p_seat_limit, status = p_status where id = p_company;
  perform app.platform_note('company.update', p_company,
    jsonb_build_object('seat_limit', p_seat_limit, 'status', p_status, 'previous_status', v_old));
  if v_old <> p_status then
    perform app.append_audit(p_company, auth.uid(), 'update', 'companies', p_company::text,
      case when p_status = 'suspended' then '{"ar": "أوقف مسؤول المنصة الشركة", "en": "The platform admin suspended the company"}'::jsonb
           else '{"ar": "أعاد مسؤول المنصة تفعيل الشركة", "en": "The platform admin reactivated the company"}'::jsonb end,
      jsonb_build_object('status', p_status));
  end if;
end;
$$;

-- الوحدات المفعّلة (القيم المعروفة فقط، وكلها نعم/لا)
create function public.platform_set_modules(p_company uuid, p_modules jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  if jsonb_typeof(p_modules) <> 'object' or exists (
    select 1 from jsonb_each(p_modules) e
    where e.key not in ('inventory', 'attendance', 'chat', 'assets', 'scheduling') or jsonb_typeof(e.value) <> 'boolean') then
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

create or replace function public.platform_invite_manager(p_company uuid, p_email text, p_name text default null, p_days integer default 14)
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
  perform app.platform_note('invite.create', p_company, jsonb_build_object('email', v_email));
  return v_code;
end;
$$;

-- إعادة إرسال دعوة المدير: نفس الرمز بمدة جديدة (يُنسخ الرابط ويُرسل مرة أخرى)، أو إلغاؤها
create function public.platform_invite_resend(p_invite uuid, p_days integer default 14) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.invites;
begin
  perform app.platform_guard();
  if p_days not between 1 and 30 then
    raise exception 'invalid_days' using errcode = '22023';
  end if;
  update public.invites i set expires_at = now() + make_interval(days => p_days)
  where i.id = p_invite and i.kind = 'personal' and i.used_at is null and i.revoked_at is null
    and exists (select 1 from public.platform_admins a where a.user_id = i.created_by)
  returning * into v_inv;
  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  perform app.platform_note('invite.resend', v_inv.company_id, jsonb_build_object('email', v_inv.email));
  return v_inv.code;
end;
$$;

create function public.platform_invite_cancel(p_invite uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.invites;
begin
  perform app.platform_guard();
  update public.invites i set revoked_at = now()
  where i.id = p_invite and i.kind = 'personal' and i.used_at is null and i.revoked_at is null
    and exists (select 1 from public.platform_admins a where a.user_id = i.created_by)
  returning * into v_inv;
  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  perform app.platform_note('invite.cancel', v_inv.company_id, jsonb_build_object('email', v_inv.email));
end;
$$;

-- ── تأكيد كلمة السر قبل دخول الطوارئ ───────────────────────────────────────────
-- يُفحص في القاعدة (bcrypt من auth.users) فلا تتغير الجلسة ولا ينزل مستوى aal2. 5 محاولات خاطئة كل 15 دقيقة
create table app.reauth_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  ok boolean not null,
  at timestamptz not null default now()
);
create index reauth_attempts_user_idx on app.reauth_attempts (user_id, at desc);
-- تأكيد صالح 5 دقائق، يُستهلك بدخول طوارئ واحد
create table app.platform_reauth (
  user_id uuid primary key,
  until timestamptz not null
);
revoke all on app.reauth_attempts, app.platform_reauth from public, anon, authenticated;

create function public.platform_reauth(p_password text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_hash text;
  v_ok boolean;
begin
  if (select count(*) from app.reauth_attempts
      where user_id = v_admin and not ok and at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  select encrypted_password into v_hash from auth.users where id = v_admin;
  if coalesce(v_hash, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'no_password');
  end if;
  v_ok := extensions.crypt(coalesce(p_password, ''), v_hash) = v_hash;
  insert into app.reauth_attempts (user_id, ok) values (v_admin, v_ok);
  if not v_ok then
    perform app.platform_note('security.reauth_failed', null);
    return jsonb_build_object('ok', false, 'error', 'wrong_password');
  end if;
  insert into app.platform_reauth (user_id, until) values (v_admin, now() + interval '5 minutes')
  on conflict (user_id) do update set until = excluded.until;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.platform_enter_company(p_company uuid, p_reason text default null, p_emergency boolean default false)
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
    delete from app.platform_reauth where user_id = v_admin and until > now();
    if not found then
      raise exception 'reauth_required' using errcode = '42501';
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
  perform app.platform_note(case when p_emergency then 'company.emergency' else 'company.enter' end, p_company,
    jsonb_build_object('reason', left(v_reason, 500), 'until', v_until));
  return v_until;
end;
$$;

create or replace function public.platform_leave() returns void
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
    perform app.platform_note('company.leave', v_company);
  end if;
end;
$$;

-- تصدير بيانات الشركة (نهاية العقد): كل جدول بصفوفه، بوصول ساري فقط، ومسجّل في سجلها وسجل المنصة
create function public.platform_export_company(p_company uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_out jsonb := '{}';
  v_rows jsonb;
  v_t text;
begin
  perform app.platform_guard();
  if not app.platform_can_read(p_company) then
    raise exception 'access_not_granted' using errcode = '42501';
  end if;
  v_out := jsonb_build_object('people', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', p.full_name, 'email', u.email, 'phone', p.phone, 'job_title', p.job_title, 'role', r.name, 'site', st.name,
      'active', m.active, 'joined', m.created_at) order by m.created_at), '[]')
    from public.memberships m join public.profiles p on p.id = m.user_id join public.roles r on r.id = m.role_id
    join public.sites st on st.id = m.site_id left join auth.users u on u.id = m.user_id
    where m.company_id = p_company));
  foreach v_t in array array['sites', 'departments', 'roles', 'templates', 'tasks', 'task_events', 'items', 'batches',
                             'stock_movements', 'assets', 'shifts', 'attendance', 'schedules', 'audit_log'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from (select * from public.%I where company_id = $1 limit 20000) x', v_t)
      into v_rows using p_company;
    v_out := v_out || jsonb_build_object(v_t, v_rows);
  end loop;
  perform app.append_audit(p_company, auth.uid(), 'custom', 'companies', p_company::text,
    '{"ar": "صدّر مسؤول المنصة بيانات الشركة", "en": "The platform admin exported the company data"}', null);
  perform app.platform_note('company.export', p_company);
  return v_out;
end;
$$;

-- سجل المنصة للعرض والتصدير
create function public.platform_log_list(p_limit integer default 500) returns table (
  id bigint, at timestamptz, action text, company_id uuid, company jsonb, actor jsonb, details jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  return query
  select l.id, l.at, l.action, l.company_id, c.name::jsonb, p.full_name::jsonb, l.details
  from public.platform_log l
  left join public.companies c on c.id = l.company_id
  left join public.profiles p on p.id = l.actor_id
  order by l.id desc limit least(greatest(coalesce(p_limit, 500), 1), 5000);
end;
$$;

-- ── 5) طلبات الدعم ─────────────────────────────────────────────────────────────
alter table public.company_access_grants drop constraint company_access_grants_kind_check;
alter table public.company_access_grants add constraint company_access_grants_kind_check
  check (kind in ('manual', 'setup', 'support'));

create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  created_by uuid references public.profiles on delete set null,
  subject text not null check (length(subject) between 3 and 120),
  status text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  grant_id uuid references public.company_access_grants on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (company_id, id)
);
create index support_requests_company_idx on public.support_requests (company_id, created_at desc);
create index support_requests_open_idx on public.support_requests (updated_at desc) where status <> 'closed';

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  request_id uuid not null,
  author_id uuid references public.profiles on delete set null,
  from_platform boolean not null default false,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (company_id, request_id) references public.support_requests (company_id, id) on delete cascade
);
create index support_messages_request_idx on public.support_messages (request_id, created_at);
create trigger support_messages_append_only before update on public.support_messages
for each row execute function app.append_only();

alter table public.support_requests enable row level security;
alter table public.support_messages enable row level security;
-- مدير الشركة (صلاحية الإعدادات من عضويته، لا الزائر) يرى طلبات شركته؛ ومسؤول المنصة يرى الكل
create policy support_requests_select on public.support_requests for select to authenticated
  using ((company_id = app.current_company_id() and app.member_can('settings.manage')) or app.platform_ok());
create policy support_messages_select on public.support_messages for select to authenticated
  using ((company_id = app.current_company_id() and app.member_can('settings.manage')) or app.platform_ok());
revoke insert, update, delete, truncate on public.support_requests, public.support_messages from authenticated, anon;

-- إذن وصول مؤقت يمنحه المدير (مشترك بين الإعدادات وطلب الدعم)
create function app.grant_access(p_company uuid, p_hours integer, p_kind text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_hours not between 1 and 168 then
    raise exception 'invalid_hours' using errcode = '22023';
  end if;
  update public.company_access_grants set revoked_at = now()
  where company_id = p_company and revoked_at is null and expires_at > now();
  insert into public.company_access_grants (company_id, kind, granted_by, expires_at)
  values (p_company, p_kind, auth.uid(), now() + make_interval(hours => p_hours)) returning id into v_id;
  return v_id;
end;
$$;

create function public.support_open(p_subject text, p_body text, p_grant_hours integer default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_id uuid;
  v_grant uuid;
begin
  if v_company is null or not app.member_can('settings.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  -- شركات العرض حسابات مشتركة: لا تصل طلباتها لصندوق المنصة
  if exists (select 1 from public.companies where id = v_company and is_demo) then
    raise exception 'demo_company' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_subject, ''))) not between 3 and 120 or length(trim(coalesce(p_body, ''))) not between 1 and 2000 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if (select count(*) from public.support_requests where company_id = v_company and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too_many' using errcode = '54000';
  end if;
  if p_grant_hours is not null then
    v_grant := app.grant_access(v_company, p_grant_hours, 'support');
  end if;
  insert into public.support_requests (company_id, created_by, subject, grant_id)
  values (v_company, auth.uid(), trim(p_subject), v_grant) returning id into v_id;
  insert into public.support_messages (company_id, request_id, author_id, body)
  values (v_company, v_id, auth.uid(), trim(p_body));
  return v_id;
end;
$$;

create function public.support_reply(p_request uuid, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
begin
  if v_company is null or not app.member_can('settings.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_body, ''))) not between 1 and 2000 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  -- رد المدير على طلب مغلق يعيد فتحه
  update public.support_requests set updated_at = now(),
    status = case when status = 'closed' then 'open' else status end, closed_at = null
  where id = p_request and company_id = v_company;
  if not found then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  insert into public.support_messages (company_id, request_id, author_id, body)
  values (v_company, p_request, auth.uid(), trim(p_body));
end;
$$;

-- من الطلب: إذن مؤقت بضغطة (يلغي الإذن السابق كما في الإعدادات)
create function public.support_grant(p_request uuid, p_hours integer default 24) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_grant uuid;
begin
  if v_company is null or not app.member_can('settings.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not exists (select 1 from public.support_requests where id = p_request and company_id = v_company) then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  v_grant := app.grant_access(v_company, p_hours, 'support');
  update public.support_requests set grant_id = v_grant, updated_at = now() where id = p_request;
  return (select expires_at from public.company_access_grants where id = v_grant);
end;
$$;

-- المحادثة بأسماء الكتّاب، لأي من الطرفين
create function public.support_thread(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_req public.support_requests;
begin
  select * into v_req from public.support_requests where id = p_request;
  if not found or not (app.platform_ok()
      or (v_req.company_id = app.current_company_id() and app.member_can('settings.manage'))) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'id', v_req.id, 'subject', v_req.subject, 'status', v_req.status, 'created_at', v_req.created_at,
    'company', (select name from public.companies where id = v_req.company_id), 'company_id', v_req.company_id,
    'grant_until', (select g.expires_at from public.company_access_grants g
      where g.id = v_req.grant_id and g.revoked_at is null and g.expires_at > now()),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'body', m.body, 'from_platform', m.from_platform, 'at', m.created_at, 'author', p.full_name)
        order by m.created_at), '[]')
      from public.support_messages m left join public.profiles p on p.id = m.author_id where m.request_id = v_req.id));
end;
$$;

create function public.platform_support_list() returns table (
  id uuid, company_id uuid, company jsonb, subject text, status text, created_at timestamptz, updated_at timestamptz,
  messages integer, last_from_platform boolean, grant_until timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  return query
  select s.id, s.company_id, c.name::jsonb, s.subject, s.status, s.created_at, s.updated_at,
    (select count(*)::integer from public.support_messages m where m.request_id = s.id),
    (select m.from_platform from public.support_messages m where m.request_id = s.id order by m.created_at desc limit 1),
    (select g.expires_at from public.company_access_grants g where g.id = s.grant_id and g.revoked_at is null and g.expires_at > now())
  from public.support_requests s join public.companies c on c.id = s.company_id
  order by (s.status = 'closed'), s.updated_at desc
  limit 500;
end;
$$;

create function public.platform_support_reply(p_request uuid, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid;
begin
  perform app.platform_guard();
  if length(trim(coalesce(p_body, ''))) not between 1 and 2000 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  update public.support_requests set updated_at = now(),
    status = case when status = 'open' then 'in_progress' else status end
  where id = p_request returning company_id into v_company;
  if v_company is null then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  insert into public.support_messages (company_id, request_id, author_id, from_platform, body)
  values (v_company, p_request, auth.uid(), true, trim(p_body));
  perform app.platform_note('support.reply', v_company, jsonb_build_object('request', p_request));
end;
$$;

create function public.platform_support_status(p_request uuid, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid;
begin
  perform app.platform_guard();
  if p_status not in ('open', 'in_progress', 'closed') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  update public.support_requests set status = p_status, updated_at = now(),
    closed_at = case when p_status = 'closed' then now() end
  where id = p_request returning company_id into v_company;
  if v_company is null then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  perform app.platform_note('support.status', v_company, jsonb_build_object('request', p_request, 'status', p_status));
end;
$$;

-- ── 6) مكتبة القوالب ونسخ التجهيز ──────────────────────────────────────────────
-- القالب كبيانات: الإعداد والخطوات ونماذجها. المتطلبات (المواد والمعدات) خاصة بكل شركة فلا تُنسخ
create table public.platform_templates (
  id uuid primary key default gen_random_uuid(),
  name public.i18n_text not null,
  def jsonb not null check (jsonb_typeof(def) = 'object' and jsonb_typeof(def -> 'steps') = 'array'),
  source_company uuid,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.platform_templates enable row level security;
create policy platform_templates_select on public.platform_templates for select to authenticated using (app.platform_ok());
revoke insert, update, delete, truncate on public.platform_templates from authenticated, anon;

create function app.template_def(p_template uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'name', t.name, 'expected_minutes', v.expected_minutes, 'size_unit', v.size_unit, 'default_size', v.default_size,
    'needs_final_photo', v.needs_final_photo,
    'steps', (select coalesce(jsonb_agg(jsonb_build_object(
        'title', s.title, 'instructions', s.instructions, 'photo_hint', s.photo_hint, 'needs_photo', s.needs_photo,
        'expected_minutes', s.expected_minutes, 'media_icon', s.media_icon, 'form', s.form) order by s.position), '[]')
      from public.template_steps s where s.version_id = v.id))
  from public.templates t
  join lateral (select * from public.template_versions x where x.template_id = t.id and x.status = 'published'
                order by x.version desc limit 1) v on true
  where t.id = p_template
$$;

-- يثبت قالباً منشوراً في الشركة؛ يتخطى إن وُجد قالب بنفس الاسم (null)
create function app.install_template_def(p_company uuid, p_def jsonb, p_name jsonb default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_name jsonb := coalesce(p_name, p_def -> 'name');
  v_tpl uuid;
  v_ver uuid;
  v_s jsonb;
  v_i integer := 0;
begin
  if exists (select 1 from public.templates where company_id = p_company and name ->> 'ar' = v_name ->> 'ar') then
    return null;
  end if;
  insert into public.templates (company_id, name) values (p_company, v_name) returning id into v_tpl;
  insert into public.template_versions (company_id, template_id, version, expected_minutes, size_unit, default_size, needs_final_photo)
  values (p_company, v_tpl, 1, coalesce((p_def ->> 'expected_minutes')::integer, 30),
          coalesce(p_def -> 'size_unit', '{"ar": "وحدة", "en": "unit"}'), coalesce((p_def ->> 'default_size')::numeric, 1),
          coalesce((p_def ->> 'needs_final_photo')::boolean, true))
  returning id into v_ver;
  for v_s in select * from jsonb_array_elements(p_def -> 'steps') loop
    insert into public.template_steps (company_id, version_id, position, title, instructions, photo_hint, needs_photo,
      expected_minutes, media_icon, form)
    values (p_company, v_ver, v_i, v_s -> 'title', nullif(v_s -> 'instructions', 'null'), nullif(v_s -> 'photo_hint', 'null'),
      coalesce((v_s ->> 'needs_photo')::boolean, false), coalesce((v_s ->> 'expected_minutes')::integer, 5),
      v_s ->> 'media_icon', coalesce(v_s -> 'form', '[]'));
    v_i := v_i + 1;
  end loop;
  update public.template_versions set status = 'published', published_at = now(), published_by = auth.uid() where id = v_ver;
  return v_tpl;
end;
$$;

-- قوالب شركة (بوصول ساري) لحفظها في المكتبة أو نسخها
create function public.platform_company_templates(p_company uuid) returns table (id uuid, name jsonb, steps integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  if not app.platform_can_read(p_company) then
    raise exception 'access_not_granted' using errcode = '42501';
  end if;
  return query
  select t.id, t.name::jsonb, jsonb_array_length(app.template_def(t.id) -> 'steps')
  from public.templates t
  where t.company_id = p_company and t.active
    and exists (select 1 from public.template_versions v where v.template_id = t.id and v.status = 'published')
  order by t.created_at;
end;
$$;

create function public.platform_template_capture(p_company uuid, p_template uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_def jsonb;
  v_id uuid;
begin
  if not app.platform_can_read(p_company) then
    raise exception 'access_not_granted' using errcode = '42501';
  end if;
  select app.template_def(t.id) into v_def from public.templates t where t.id = p_template and t.company_id = p_company;
  if v_def is null then
    raise exception 'template_not_found' using errcode = 'P0002';
  end if;
  insert into public.platform_templates (name, def, source_company, created_by)
  values (v_def -> 'name', v_def, p_company, v_admin) returning id into v_id;
  perform app.platform_note('template.capture', p_company, jsonb_build_object('template', v_id, 'name', v_def -> 'name'));
  return v_id;
end;
$$;

create function public.platform_template_rename(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
begin
  perform app.platform_guard();
  if length(v_name) not between 2 and 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  update public.platform_templates set name = jsonb_build_object('ar', v_name, 'en', v_name) where id = p_id;
  if not found then
    raise exception 'template_not_found' using errcode = 'P0002';
  end if;
  perform app.platform_note('template.rename', null, jsonb_build_object('template', p_id, 'name', v_name));
end;
$$;

create function public.platform_template_delete(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  delete from public.platform_templates where id = p_id;
  if not found then
    raise exception 'template_not_found' using errcode = 'P0002';
  end if;
  perform app.platform_note('template.delete', null, jsonb_build_object('template', p_id));
end;
$$;

create function public.platform_template_install(p_id uuid, p_company uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_tpl public.platform_templates;
  v_new uuid;
begin
  perform app.platform_guard();
  if not app.platform_can_read(p_company) then
    raise exception 'access_not_granted' using errcode = '42501';
  end if;
  select * into v_tpl from public.platform_templates where id = p_id;
  if not found then
    raise exception 'template_not_found' using errcode = 'P0002';
  end if;
  v_new := app.install_template_def(p_company, v_tpl.def, v_tpl.name);
  if v_new is null then
    raise exception 'template_exists' using errcode = '23505';
  end if;
  perform app.platform_note('template.install', p_company, jsonb_build_object('template', p_id, 'name', v_tpl.name));
  return v_new;
end;
$$;

-- نسخ تجهيز شركة لأخرى: القوالب المنشورة، الأدوار المخصصة بصلاحياتها، الحقول المخصصة، الوحدات والمصطلحات وساعات العمل
create function public.platform_copy_setup(p_from uuid, p_to uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_t record;
  v_r record;
  v_role uuid;
  v_templates integer := 0;
  v_roles integer := 0;
  v_fields integer;
begin
  perform app.platform_guard();
  if p_from = p_to then
    raise exception 'same_company' using errcode = '22023';
  end if;
  if not app.platform_can_read(p_from) or not app.platform_can_read(p_to) then
    raise exception 'access_not_granted' using errcode = '42501';
  end if;
  for v_t in
    select t.id from public.templates t where t.company_id = p_from and t.active
      and exists (select 1 from public.template_versions v where v.template_id = t.id and v.status = 'published')
    order by t.created_at
  loop
    if app.install_template_def(p_to, app.template_def(v_t.id)) is not null then
      v_templates := v_templates + 1;
    end if;
  end loop;

  for v_r in select r.id, r.key, r.name from public.roles r where r.company_id = p_from and not r.is_system loop
    insert into public.roles (company_id, key, name) values (p_to, v_r.key, v_r.name)
    on conflict (company_id, key) do nothing returning id into v_role;
    if v_role is not null then
      insert into public.role_permissions (company_id, role_id, permission_key)
      select p_to, v_role, rp.permission_key from public.role_permissions rp where rp.role_id = v_r.id;
      v_roles := v_roles + 1;
    end if;
    v_role := null;
  end loop;

  insert into public.custom_field_defs (company_id, entity, key, label, type, options, reportable)
  select p_to, d.entity, d.key, d.label, d.type, d.options, d.reportable from public.custom_field_defs d where d.company_id = p_from
  on conflict (company_id, entity, key) do nothing;
  get diagnostics v_fields = row_count;

  update public.company_settings t set modules = f.modules, terms = f.terms, work_hours = f.work_hours, updated_at = now()
  from public.company_settings f where f.company_id = p_from and t.company_id = p_to;

  perform app.platform_note('company.copy_setup', p_to, jsonb_build_object(
    'from', p_from, 'templates', v_templates, 'roles', v_roles, 'fields', v_fields));
  return jsonb_build_object('templates', v_templates, 'roles', v_roles, 'fields', v_fields);
end;
$$;

-- ── 7) إعلان لمديري الشركات ────────────────────────────────────────────────────
create table public.platform_announcements (
  id uuid primary key default gen_random_uuid(),
  body public.i18n_text not null,
  tone text not null default 'info' check (tone in ('info', 'warning')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check (ends_at > starts_at)
);
create index platform_announcements_live_idx on public.platform_announcements (ends_at desc) where cancelled_at is null;
alter table public.platform_announcements enable row level security;
create policy platform_announcements_select on public.platform_announcements for select to authenticated using (app.platform_ok());
revoke insert, update, delete, truncate on public.platform_announcements from authenticated, anon;

create function public.platform_announcement_save(p_body text, p_tone text, p_starts timestamptz, p_ends timestamptz) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_body text := trim(coalesce(p_body, ''));
  v_id uuid;
begin
  if length(v_body) not between 3 and 300 then
    raise exception 'invalid_body' using errcode = '22023';
  end if;
  if p_tone not in ('info', 'warning') then
    raise exception 'invalid_tone' using errcode = '22023';
  end if;
  if p_ends is null or p_ends <= coalesce(p_starts, now()) or p_ends > now() + interval '60 days' then
    raise exception 'invalid_dates' using errcode = '22023';
  end if;
  insert into public.platform_announcements (body, tone, starts_at, ends_at, created_by)
  values (jsonb_build_object('ar', v_body, 'en', v_body), p_tone, coalesce(p_starts, now()), p_ends, v_admin)
  returning id into v_id;
  perform app.platform_note('announcement.create', null, jsonb_build_object('id', v_id, 'body', v_body, 'ends_at', p_ends));
  return v_id;
end;
$$;

create function public.platform_announcement_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  update public.platform_announcements set cancelled_at = now() where id = p_id and cancelled_at is null;
  if not found then
    raise exception 'announcement_not_found' using errcode = 'P0002';
  end if;
  perform app.platform_note('announcement.cancel', null, jsonb_build_object('id', p_id));
end;
$$;

-- ما يراه مدير الشركة في لوحته: الإعلان الساري الآن (إن وُجد)
create function public.current_announcement() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', a.id, 'body', a.body, 'tone', a.tone, 'ends_at', a.ends_at)
  from public.platform_announcements a
  where a.cancelled_at is null and a.starts_at <= now() and a.ends_at > now()
    and app.current_company_id() is not null
    and (app.member_can('settings.manage') or app.member_can('people.manage') or app.member_can('task.approve'))
  order by a.created_at desc limit 1
$$;

-- ── الوصول ─────────────────────────────────────────────────────────────────────
-- الإذن اليدوي من الإعدادات يستعمل نفس الدالة
create or replace function public.access_grant(p_hours integer) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not app.member_can('settings.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  v_id := app.grant_access(app.current_company_id(), p_hours, 'manual');
  return (select expires_at from public.company_access_grants where id = v_id);
end;
$$;

revoke execute on function public.platform_companies, public.platform_overview, public.platform_health,
  public.platform_company, public.platform_set_modules, public.platform_invite_resend, public.platform_invite_cancel,
  public.platform_reauth, public.platform_export_company, public.platform_log_list, public.platform_contract_save,
  public.support_open, public.support_reply, public.support_grant, public.support_thread,
  public.platform_support_list, public.platform_support_reply, public.platform_support_status,
  public.platform_company_templates, public.platform_template_capture, public.platform_template_rename,
  public.platform_template_delete, public.platform_template_install, public.platform_copy_setup,
  public.platform_announcement_save, public.platform_announcement_cancel, public.current_announcement
  from public, anon;
grant execute on function public.platform_companies, public.platform_overview, public.platform_health,
  public.platform_company, public.platform_set_modules, public.platform_invite_resend, public.platform_invite_cancel,
  public.platform_reauth, public.platform_export_company, public.platform_log_list, public.platform_contract_save,
  public.support_open, public.support_reply, public.support_grant, public.support_thread,
  public.platform_support_list, public.platform_support_reply, public.platform_support_status,
  public.platform_company_templates, public.platform_template_capture, public.platform_template_rename,
  public.platform_template_delete, public.platform_template_install, public.platform_copy_setup,
  public.platform_announcement_save, public.platform_announcement_cancel, public.current_announcement
  to authenticated;
grant execute on function app.session_aal2, app.platform_ok, app.platform_can_read to authenticated, service_role;
revoke execute on function app.platform_note, app.platform_contracts_daily, app.template_def, app.install_template_def,
  app.grant_access, app.company_last_activity, app.platform_log_company_insert from public, anon, authenticated;

-- أداة الاختبار: جلسة بالتحقق بخطوتين (aal2)، كما يصنعها Supabase بعد رمز تطبيق المصادقة
create function tests.act_as_mfa(p_user uuid, p_company uuid) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'company_id', p_company, 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
