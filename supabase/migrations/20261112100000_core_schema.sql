-- ═══════════════════════════════════════════════════════════════════════════
-- الهوية والشركات: الجداول الأساسية
-- كل جدول خاص بشركة فيه company_id NOT NULL، وسياساته في ملف RLS التالي (ARCHITECTURE §4).
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;

-- مخطط خاص للدوال المساعدة؛ لا يُعرض عبر الواجهة البرمجية
create schema if not exists app;
revoke all on schema app from public;

-- ── نصوص متعددة اللغات: {"ar": "...", "en": "...", ...} بالعربي إلزامياً ──────────
create domain public.i18n_text as jsonb
  check (jsonb_typeof(value) = 'object' and value ? 'ar' and length(value ->> 'ar') > 0);

-- ── الشركات ──────────────────────────────────────────────────────────────────
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name public.i18n_text not null,
  pack text not null default 'blank' check (pack in ('catering', 'field_ops', 'facilities', 'blank')),
  -- شركة العرض المعزولة: الوحيدة التي يسمح فيها الدخول بضغطة
  is_demo boolean not null default false,
  numerals text not null default 'latin' check (numerals in ('latin', 'arabic')),
  timezone text not null default 'Asia/Riyadh',
  created_at timestamptz not null default now()
);

create table public.company_settings (
  company_id uuid primary key references public.companies on delete cascade,
  modules jsonb not null default '{"inventory": true, "attendance": true, "chat": true, "assets": true, "scheduling": true}',
  terms jsonb not null default '{}' check (jsonb_typeof(terms) = 'object'),
  logo_path text,
  setup_done text[] not null default '{}',
  updated_at timestamptz not null default now()
);

-- ── المواقع (الفروع، المخيمات المؤقتة، المحطات) ─────────────────────────────────
create table public.sites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  name public.i18n_text not null,
  kind text not null default 'other' check (kind in ('kitchen', 'camp', 'station', 'depot', 'office', 'other')),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  radius_m integer not null default 150 check (radius_m between 20 and 5000),
  -- المواقع المؤقتة
  active_from date,
  active_to date,
  precheck_at time not null default '21:00',
  escalation jsonb not null default '[{"after_minutes": 10, "notify": "supervisor"}, {"after_minutes": 30, "notify": "branch_manager"}, {"after_minutes": 60, "notify": "owner"}]',
  created_at timestamptz not null default now(),
  check (active_to is null or active_from is null or active_to >= active_from),
  unique (company_id, id)
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  site_id uuid,
  name public.i18n_text not null,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade
);

-- ── الأشخاص: الملف الشخصي عالمي (يمكن أن ينتمي الشخص لأكثر من شركة) ─────────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name public.i18n_text not null,
  -- رقم الجوال السعودي هو المعرّف الظاهر
  phone text unique check (phone ~ '^\+9665[0-9]{8}$'),
  locale text not null default 'ar' check (locale in ('ar', 'en', 'ur', 'bn', 'id')),
  created_at timestamptz not null default now()
);

-- ── الأدوار والصلاحيات (البرومبت §4: الصلاحيات منفصلة عن الأدوار) ────────────────
create table public.permissions (
  key text primary key check (key ~ '^[a-z]+\.[a-z_]+$'),
  label public.i18n_text not null
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  key text not null check (key ~ '^[a-z_]+$'),
  name public.i18n_text not null,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, key),
  unique (company_id, id)
);

create table public.role_permissions (
  company_id uuid not null,
  role_id uuid not null,
  permission_key text not null references public.permissions on delete cascade,
  primary key (role_id, permission_key),
  foreign key (company_id, role_id) references public.roles (company_id, id) on delete cascade
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  site_id uuid not null,
  role_id uuid not null,
  department_id uuid,
  title public.i18n_text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, site_id),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  foreign key (company_id, role_id) references public.roles (company_id, id),
  foreign key (company_id, department_id) references public.departments (company_id, id) on delete set null (department_id)
);
create index memberships_user_idx on public.memberships (user_id) where active;

-- ── تفضيلات المستخدم (البرومبت §7) ─────────────────────────────────────────────
create table public.user_preferences (
  user_id uuid primary key references public.profiles on delete cascade,
  active_membership_id uuid references public.memberships on delete set null,
  font_scale numeric(3, 2) not null default 1 check (font_scale in (1, 1.25, 1.5, 2)),
  high_contrast boolean not null default false,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  urgent_sound boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ── وثائق الموظفين (شهادة صحية، تصريح دخول...) ───────────────────────────────
create table public.person_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  type public.i18n_text not null,
  expires_at date,
  file_path text,
  created_at timestamptz not null default now()
);
create index person_documents_expiry_idx on public.person_documents (company_id, expires_at);

-- ── الأجهزة: الجلسة مربوطة بالجهاز وقابلة للإلغاء (البرومبت §6) ─────────────────
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  -- جلسة Supabase المرتبطة (auth.sessions.id) لإلغائها
  session_id uuid,
  label text not null check (length(label) <= 120),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index devices_user_idx on public.devices (user_id) where revoked_at is null;

-- ── الموافقات (PDPL) ───────────────────────────────────────────────────────────
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('notifications', 'camera', 'location', 'data_processing')),
  granted boolean not null,
  policy_version text not null default '2026-11',
  recorded_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
create index consents_user_idx on public.consents (user_id, kind, recorded_at desc);

-- ── الحقول المخصصة (المستوى 2) ────────────────────────────────────────────
create table public.custom_field_defs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  entity text not null check (entity in ('item', 'asset', 'person', 'task', 'site')),
  key text not null check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  label public.i18n_text not null,
  type text not null check (type in ('text', 'number', 'date', 'select')),
  options jsonb not null default '[]',
  reportable boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, entity, key)
);

-- ── الدعوات (رمز QR / رابط) ───────────────────────────────────────────────────
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  site_id uuid not null,
  role_id uuid not null,
  -- نخزن بصمة الرمز فقط؛ الرمز نفسه يظهر مرة واحدة في رمز QR
  token_hash text not null unique,
  full_name public.i18n_text,
  phone text check (phone is null or phone ~ '^\+9665[0-9]{8}$'),
  created_by uuid references public.profiles on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  used_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  foreign key (company_id, role_id) references public.roles (company_id, id) on delete cascade
);

-- ── محاولات رمز الدخول: 5 محاولات ثم إيقاف مؤقت (البرومبت §6). للخادم فقط ─────────
create table public.otp_attempts (
  id bigint generated always as identity primary key,
  phone text not null,
  kind text not null check (kind in ('send', 'verify')),
  success boolean not null,
  at timestamptz not null default now()
);
create index otp_attempts_phone_idx on public.otp_attempts (phone, at desc);

-- ── سجل التدقيق: إضافة فقط، مربوط بسلسلة بصمات (ARCHITECTURE §4) ────────────────
create table public.audit_log (
  id bigint generated always as identity primary key,
  -- بدون حذف متسلسل: السجل لا يُحذف ولا يُعدّل أبداً
  company_id uuid not null references public.companies,
  -- معرّف بدون مفتاح أجنبي عمداً: حذف ملف شخص (PDPL) لا يعدّل السجل، والمعرّف يصبح مجهولاً
  actor_id uuid,
  action text not null check (action in ('insert', 'update', 'delete', 'sign_in', 'override', 'custom')),
  entity text not null,
  entity_id text,
  summary public.i18n_text,
  diff jsonb,
  at timestamptz not null default clock_timestamp(),
  prev_hash text,
  hash text not null
);
create index audit_log_company_idx on public.audit_log (company_id, id desc);
