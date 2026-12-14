-- ═══════════════════════════════════════════════════════════════════════════
-- القوالب والمهام والنماذج (البرومبت §7–8، ARCHITECTURE §5–6)
-- القالب بإصدارات: المسودة تُعدّل، والمنشور لا يُعدّل أبداً، والمهمة تنسخ إصدارها لحظة إنشائها.
-- كل انتقال حالة في دالة ذرية تتحقق من جدول task_transitions (المولّد من packages/domain).
-- مرآة المنطق: packages/domain/src/{task-status,forms,approvals,readiness}.ts
-- ═══════════════════════════════════════════════════════════════════════════

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  name public.i18n_text not null,
  department_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, department_id) references public.departments (company_id, id) on delete set null (department_id)
);

create table public.template_versions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  template_id uuid not null,
  version integer not null check (version > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  -- الحجم: "شخص"، "وجبة"، "متر"... والكميات لكل وحدة حجم
  size_unit public.i18n_text not null default '{"ar": "وحدة", "en": "unit"}',
  default_size numeric not null default 1 check (default_size > 0),
  expected_minutes integer not null default 30 check (expected_minutes between 1 and 1440),
  -- سلسلة الاعتماد: أدوار بالترتيب؛ فارغة = أي شخص له task.approve
  approval_chain uuid[] not null default '{}' check (cardinality(approval_chain) <= 5),
  needs_final_photo boolean not null default true,
  note public.i18n_text,
  published_at timestamptz,
  published_by uuid,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  unique (template_id, version),
  foreign key (company_id, template_id) references public.templates (company_id, id) on delete cascade
);
create unique index template_versions_one_draft on public.template_versions (template_id) where status = 'draft';
create unique index template_versions_one_published on public.template_versions (template_id) where status = 'published';

create table public.template_steps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  version_id uuid not null,
  position integer not null check (position >= 0),
  title public.i18n_text not null,
  instructions public.i18n_text,
  photo_hint public.i18n_text,
  needs_photo boolean not null default false,
  expected_minutes integer not null default 5 check (expected_minutes between 0 and 600),
  -- أيقونة توضيحية من مجموعة ثابتة + وسائط مرفوعة (صور/فيديو/صوت)
  media_icon text check (media_icon is null or media_icon in (
    'pot', 'rice', 'meat', 'thermometer', 'box', 'truck', 'handover', 'clean', 'checklist', 'tool')),
  media jsonb not null default '[]' check (jsonb_typeof(media) = 'array'),
  form jsonb not null default '[]',
  unique (version_id, position) deferrable initially deferred,
  foreign key (company_id, version_id) references public.template_versions (company_id, id) on delete cascade
);

create table public.template_requirements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  version_id uuid not null,
  -- المواد والصورة والفحص والسابقة؛ المعدات والتصاريح والمؤهلات في المرحلة 6
  kind text not null check (kind in ('material', 'condition_photo', 'site_check', 'predecessor')),
  item_id uuid,
  qty_per_size numeric check (qty_per_size is null or qty_per_size > 0),
  unit_id uuid,
  label public.i18n_text,
  predecessor_template_id uuid,
  position integer not null default 0,
  check (kind <> 'material' or (item_id is not null and qty_per_size is not null)),
  check (kind <> 'predecessor' or predecessor_template_id is not null),
  check (kind not in ('condition_photo', 'site_check') or label is not null),
  foreign key (company_id, version_id) references public.template_versions (company_id, id) on delete cascade,
  foreign key (company_id, item_id) references public.items (company_id, id),
  foreign key (company_id, unit_id) references public.units (company_id, id),
  foreign key (company_id, predecessor_template_id) references public.templates (company_id, id)
);

-- ── المهام ──────────────────────────────────────────────────────────────────
create table public.task_counters (
  company_id uuid primary key references public.companies on delete cascade,
  last integer not null default 0
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  site_id uuid not null,
  code text not null,
  template_version_id uuid not null,
  title public.i18n_text not null,
  size numeric not null check (size > 0),
  status text not null default 'new' check (status in (
    'new', 'checking', 'blocked', 'ready', 'in_progress', 'pending_approval', 'completed', 'cancelled')),
  priority text not null default 'normal' check (priority in ('normal', 'high', 'urgent')),
  due_at timestamptz not null,
  -- الإسناد: شخص محدد، أو مجموعة (دور) يلتقطها أول متاح
  assignee_id uuid references public.profiles,
  assignee_role_id uuid,
  department_id uuid,
  expected_minutes integer not null,
  approval_chain uuid[] not null default '{}',
  needs_final_photo boolean not null default true,
  approval_level integer not null default 0,
  -- قيمة خارج النطاق المسموح في نموذج: تتوقف المهمة حتى يراجعها المشرف
  flagged boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  unique (company_id, id),
  unique (company_id, code),
  check (assignee_id is not null or assignee_role_id is not null),
  foreign key (company_id, site_id) references public.sites (company_id, id),
  foreign key (company_id, template_version_id) references public.template_versions (company_id, id),
  foreign key (company_id, assignee_role_id) references public.roles (company_id, id),
  foreign key (company_id, department_id) references public.departments (company_id, id) on delete set null (department_id)
);
create index tasks_board_idx on public.tasks (company_id, site_id, status, due_at);
create index tasks_assignee_idx on public.tasks (assignee_id, status);

create table public.task_requirements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  task_id uuid not null,
  kind text not null check (kind in ('material', 'condition_photo', 'site_check', 'predecessor')),
  item_id uuid,
  -- الكمية بوحدة رصيد الصنف بعد الضرب في الحجم
  qty numeric,
  label public.i18n_text,
  predecessor_task_id uuid,
  position integer not null default 0,
  state text not null default 'pending' check (state in ('met', 'missing', 'pending')),
  reason text not null default 'check_required',
  shortage numeric,
  photo_id uuid,
  confirmed_by uuid,
  confirmed_at timestamptz,
  unique (company_id, id),
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade,
  foreign key (company_id, item_id) references public.items (company_id, id),
  foreign key (company_id, predecessor_task_id) references public.tasks (company_id, id)
);

create table public.task_steps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  task_id uuid not null,
  position integer not null,
  title public.i18n_text not null,
  instructions public.i18n_text,
  photo_hint public.i18n_text,
  needs_photo boolean not null default false,
  expected_minutes integer not null default 5,
  media_icon text,
  media jsonb not null default '[]',
  form jsonb not null default '[]',
  status text not null default 'pending' check (status in ('pending', 'done')),
  "values" jsonb not null default '{}',
  out_of_range text[] not null default '{}',
  photo_id uuid,
  done_by uuid,
  done_at timestamptz,
  unique (company_id, id),
  unique (task_id, position),
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade
);

-- الصور: ختم الوقت والموقع وعلامة الشركة تُطبع على الصورة نفسها في الجهاز؛ هنا البصمة وكشف التكرار
create table public.task_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  task_id uuid not null,
  step_position integer,
  purpose text not null check (purpose in ('step', 'final', 'condition', 'field', 'signature')),
  path text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}\Z'),
  dhash text not null check (dhash ~ '^[0-9a-f]{16}\Z'),
  taken_at timestamptz not null,
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  taken_by uuid,
  duplicate_of uuid,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, path),
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade
);
create index task_photos_recent_idx on public.task_photos (company_id, created_at desc);

-- سجل أحداث المهمة: إضافة فقط (الخط الزمني في الواجهة)
create table public.task_events (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  task_id uuid not null,
  kind text not null check (kind in (
    'created', 'transition', 'checked', 'confirmed', 'step', 'photo', 'flag', 'flag_cleared',
    'approved', 'rejected', 'assigned')),
  from_status text,
  to_status text,
  actor_id uuid,
  reason text check (reason is null or length(reason) <= 60),
  note text check (note is null or length(note) <= 1000),
  data jsonb,
  at timestamptz not null default clock_timestamp(),
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade
);
create index task_events_task_idx on public.task_events (task_id, id);

-- جدول الانتقالات: مطابق لـ TASK_TRANSITIONS في packages/domain/src/task-status.ts (اختبار يتحقق من التطابق)
create table public.task_transitions (
  from_status text not null,
  to_status text not null,
  actors text[] not null,
  requires_reason boolean not null default false,
  primary key (from_status, to_status)
);
insert into public.task_transitions (from_status, to_status, actors, requires_reason) values
  ('new', 'checking', '{system,permission:task.execute}', false),
  ('checking', 'ready', '{system}', false),
  ('checking', 'blocked', '{system}', false),
  ('blocked', 'checking', '{system}', false),
  ('blocked', 'ready', '{permission:readiness.override}', true),
  ('ready', 'checking', '{system}', false),
  ('ready', 'in_progress', '{permission:task.execute}', false),
  ('in_progress', 'pending_approval', '{permission:task.execute}', false),
  ('pending_approval', 'completed', '{permission:task.approve}', false),
  ('pending_approval', 'in_progress', '{permission:task.approve}', true),
  ('new', 'cancelled', '{permission:task.cancel}', true),
  ('checking', 'cancelled', '{permission:task.cancel}', true),
  ('blocked', 'cancelled', '{permission:task.cancel}', true),
  ('ready', 'cancelled', '{permission:task.cancel}', true),
  ('in_progress', 'cancelled', '{permission:task.cancel}', true),
  ('pending_approval', 'cancelled', '{permission:task.cancel}', true);

-- ═══════════════════════════════════════════════════════════════════════════
-- النماذج: تعريف الحقول والتحقق من القيم (مرآة packages/domain/src/forms.ts)
-- ═══════════════════════════════════════════════════════════════════════════
-- الحقل: {id, type, label, required?, unit?, min?, max?, options?: [{id, label}], items?: [{id, label}],
--         expected?, seconds?}
create function app.form_def_valid(p_form jsonb) returns boolean
language sql immutable set search_path = ''
as $fn$
  select jsonb_typeof(p_form) = 'array'
    and jsonb_array_length(p_form) <= 30
    and not exists (
      select 1 from jsonb_array_elements(p_form) f
      where jsonb_typeof(f) <> 'object'
         or coalesce(f ->> 'id', '') !~ '^[a-z][a-z0-9_]{0,30}\Z'
         or (f ->> 'type') is null
         or (f ->> 'type') not in ('text', 'number', 'select', 'checklist', 'photo', 'signature', 'datetime', 'location', 'qr', 'timer')
         or jsonb_typeof(f -> 'label') <> 'object' or coalesce(f -> 'label' ->> 'ar', '') = ''
         or ((f ->> 'type') = 'select' and coalesce(jsonb_array_length(f -> 'options'), 0) = 0)
         or ((f ->> 'type') = 'checklist' and coalesce(jsonb_array_length(f -> 'items'), 0) = 0)
         or ((f ->> 'type') = 'timer' and coalesce((f ->> 'seconds')::numeric, 0) <= 0)
         or ((f ->> 'type') = 'number' and (f ? 'min') and (f ? 'max') and (f ->> 'min')::numeric > (f ->> 'max')::numeric)
    )
    and (select count(distinct f ->> 'id') from jsonb_array_elements(p_form) f) = jsonb_array_length(p_form)
$fn$;

alter table public.template_steps add constraint template_steps_form_valid check (app.form_def_valid(form));

-- قيمة حقل واحد: 'ok' أو 'out_of_range' (مقبولة لكنها توقف المهمة) أو رمز خطأ يرفض الحفظ
create function app.form_value_check(p_field jsonb, p_value jsonb, p_task uuid) returns text
language sql stable security definer set search_path = ''
as $fn$
  select case
    when p_value is null or jsonb_typeof(p_value) = 'null'
         or (jsonb_typeof(p_value) = 'string' and btrim(p_value #>> '{}') = '')
      then case when coalesce((p_field ->> 'required')::boolean, true) then 'required' else 'ok' end
    else case p_field ->> 'type'
      when 'text' then case when jsonb_typeof(p_value) = 'string' and length(p_value #>> '{}') <= 1000 then 'ok' else 'invalid' end
      when 'number' then case
        when jsonb_typeof(p_value) <> 'number' then 'invalid'
        when (p_field ? 'min' and (p_value #>> '{}')::numeric < (p_field ->> 'min')::numeric)
          or (p_field ? 'max' and (p_value #>> '{}')::numeric > (p_field ->> 'max')::numeric) then 'out_of_range'
        else 'ok' end
      when 'select' then case
        when jsonb_typeof(p_value) = 'string' and exists (
          select 1 from jsonb_array_elements(p_field -> 'options') o where o ->> 'id' = p_value #>> '{}') then 'ok'
        else 'invalid' end
      when 'checklist' then case
        when jsonb_typeof(p_value) <> 'array' then 'invalid'
        when exists (select 1 from jsonb_array_elements_text(p_value) v
                     where not exists (select 1 from jsonb_array_elements(p_field -> 'items') i where i ->> 'id' = v)) then 'invalid'
        -- الحقل الإلزامي يحتاج كل البنود
        when coalesce((p_field ->> 'required')::boolean, true)
             and jsonb_array_length(p_value) < jsonb_array_length(p_field -> 'items') then 'incomplete'
        else 'ok' end
      when 'photo' then case
        when jsonb_typeof(p_value) = 'string' and exists (
          select 1 from public.task_photos ph where ph.task_id = p_task and ph.id::text = p_value #>> '{}') then 'ok'
        else 'invalid' end
      when 'signature' then case
        when jsonb_typeof(p_value) = 'string' and exists (
          select 1 from public.task_photos ph where ph.task_id = p_task and ph.id::text = p_value #>> '{}') then 'ok'
        else 'invalid' end
      when 'datetime' then case
        when jsonb_typeof(p_value) = 'string' and pg_input_is_valid(p_value #>> '{}', 'timestamptz') then 'ok'
        else 'invalid' end
      when 'location' then case
        when jsonb_typeof(p_value -> 'lat') = 'number' and jsonb_typeof(p_value -> 'lng') = 'number'
             and (p_value ->> 'lat')::float8 between -90 and 90 and (p_value ->> 'lng')::float8 between -180 and 180 then 'ok'
        else 'invalid' end
      when 'qr' then case
        when jsonb_typeof(p_value) <> 'string' or length(p_value #>> '{}') > 500 then 'invalid'
        when p_field ? 'expected' and (p_field ->> 'expected') <> (p_value #>> '{}') then 'qr_mismatch'
        else 'ok' end
      when 'timer' then case
        when jsonb_typeof(p_value) <> 'object'
             or not pg_input_is_valid(coalesce(p_value ->> 'started_at', ''), 'timestamptz')
             or not pg_input_is_valid(coalesce(p_value ->> 'ended_at', ''), 'timestamptz') then 'invalid'
        when extract(epoch from (p_value ->> 'ended_at')::timestamptz - (p_value ->> 'started_at')::timestamptz)
             < (p_field ->> 'seconds')::numeric then 'timer_short'
        else 'ok' end
      else 'invalid'
    end
  end
$fn$;

-- نتيجة النموذج كاملاً: {field_id: code} للحقول غير السليمة فقط
create function app.form_check(p_form jsonb, p_values jsonb, p_task uuid) returns jsonb
language sql stable security definer set search_path = ''
as $fn$
  select coalesce(jsonb_object_agg(f ->> 'id', r.code), '{}')
  from jsonb_array_elements(p_form) f
  cross join lateral (select app.form_value_check(f, p_values -> (f ->> 'id'), p_task) as code) r
  where r.code <> 'ok'
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- حماية الإصدارات المنشورة والسجلات
-- ═══════════════════════════════════════════════════════════════════════════
create function app.template_draft_only() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_status text;
begin
  select status into v_status from public.template_versions where id = coalesce(new.version_id, old.version_id);
  if v_status is distinct from 'draft' then
    raise exception 'version_locked' using errcode = 'insufficient_privilege';
  end if;
  return coalesce(new, old);
end;
$fn$;
create trigger template_steps_draft_only before insert or update or delete on public.template_steps
for each row execute function app.template_draft_only();
create trigger template_requirements_draft_only before insert or update or delete on public.template_requirements
for each row execute function app.template_draft_only();

-- إصدار منشور لا يُعدّل محتواه (يُسمح فقط بأرشفته)
create function app.template_version_guard() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  if old.status = 'published' and (new.status not in ('published', 'archived')
     or row(new.size_unit, new.default_size, new.expected_minutes, new.approval_chain, new.needs_final_photo, new.version, new.template_id)
        is distinct from row(old.size_unit, old.default_size, old.expected_minutes, old.approval_chain, old.needs_final_photo, old.version, old.template_id)) then
    raise exception 'version_locked' using errcode = 'insufficient_privilege';
  end if;
  if old.status = 'archived' and new is distinct from old then
    raise exception 'version_locked' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$fn$;
create trigger template_versions_guard before update on public.template_versions
for each row execute function app.template_version_guard();

create function app.append_only() returns trigger
language plpgsql set search_path = ''
as $fn$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end;
$fn$;
create trigger task_events_no_update before update or delete on public.task_events
for each row execute function app.append_only();
create trigger task_photos_no_update before update of path, sha256, dhash, taken_at, lat, lng, taken_by or delete on public.task_photos
for each row execute function app.append_only();

-- ═══════════════════════════════════════════════════════════════════════════
-- أدوات المهام
-- ═══════════════════════════════════════════════════════════════════════════
create function app.task_event(
  p_task public.tasks, p_kind text, p_from text, p_to text, p_reason text default null,
  p_note text default null, p_data jsonb default null
) returns void
language sql security definer set search_path = ''
as $fn$
  insert into public.task_events (company_id, task_id, kind, from_status, to_status, actor_id, reason, note, data)
  values (p_task.company_id, p_task.id, p_kind, p_from, p_to, auth.uid(), p_reason, nullif(btrim(p_note), ''), p_data)
$fn$;

-- المهمة مقفولة للتعديل في هذه العملية، بعد التحقق أنها من الشركة النشطة
create function app.lock_task(p_task uuid) returns public.tasks
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks;
begin
  select * into v from public.tasks where id = p_task and company_id = app.current_company_id() for update;
  if not found then
    raise exception 'task_not_found' using errcode = 'no_data_found';
  end if;
  return v;
end;
$fn$;

-- الانتقال مسموح؟ (حسب الجدول والصلاحية والسبب)
create function app.check_transition(p_from text, p_to text, p_reason text, p_system boolean) returns void
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v public.task_transitions;
begin
  select * into v from public.task_transitions where from_status = p_from and to_status = p_to;
  if not found then
    raise exception 'transition_not_allowed' using errcode = 'check_violation', hint = p_from || '->' || p_to;
  end if;
  if not (
    (p_system and 'system' = any (v.actors))
    or exists (select 1 from unnest(v.actors) a where a like 'permission:%' and app.has_permission(substr(a, 12)))
  ) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.requires_reason and coalesce(btrim(p_reason), '') = '' then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
end;
$fn$;

-- صلاحية في موقع محدد: عضوية بالصلاحية في نفس الموقع، أو المالك في أي موقع من الشركة
create function app.has_site_permission(p_perm text, p_site uuid) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select app.has_permission(p_perm, p_site)
    or (app.has_permission(p_perm) and exists (
      select 1 from public.memberships m join public.roles r on r.id = m.role_id
      where m.user_id = auth.uid() and m.company_id = app.current_company_id() and m.active and r.key = 'owner'))
$fn$;

-- المنفذ: المُسند إليه، أو أي عضو من دور المجموعة (يلتقطها)
create function app.is_task_doer(p_task public.tasks) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select p_task.assignee_id = auth.uid()
      or (p_task.assignee_id is null and exists (
        select 1 from public.memberships m
        where m.user_id = auth.uid() and m.company_id = p_task.company_id and m.active
          and m.role_id = p_task.assignee_role_id and m.site_id = p_task.site_id))
$fn$;

-- تقييم الجاهزية (قراءة فقط؛ الحجز الذري وطلبات النقص في المرحلة 6). يرجع ready | blocked | checking
create function app.evaluate_task(p_task uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_task public.tasks;
  v_today date;
  v_outcome text;
begin
  select * into v_task from public.tasks where id = p_task;
  v_today := app.company_today(v_task.company_id);

  -- المواد: المتوفر غير المنتهي في مخازن الموقع التي تغذّي الجاهزية
  update public.task_requirements r set
    shortage = greatest(0, r.qty - coalesce(s.available, 0)),
    state = case when coalesce(s.available, 0) >= r.qty then 'met' else 'missing' end,
    reason = case when coalesce(s.available, 0) >= r.qty then 'ok' else 'shortage' end
  from (
    select r2.id, (
      select sum(b.qty_on_hand) from public.batches b
      join public.warehouses w on w.id = b.warehouse_id
      where b.item_id = r2.item_id and w.site_id = v_task.site_id and w.feeds_readiness and w.active
        and (b.expires_on is null or b.expires_on >= v_today)
    ) as available
    from public.task_requirements r2 where r2.task_id = p_task and r2.kind = 'material'
  ) s
  where r.id = s.id;

  update public.task_requirements r set
    state = case when r.photo_id is not null then 'met' else 'pending' end,
    reason = case when r.photo_id is not null then 'photo_submitted' else 'photo_required' end
  where r.task_id = p_task and r.kind = 'condition_photo';

  update public.task_requirements r set
    state = case when r.confirmed_at is not null then 'met' else 'pending' end,
    reason = case when r.confirmed_at is not null then 'ok' else 'check_required' end
  where r.task_id = p_task and r.kind = 'site_check';

  update public.task_requirements r set
    state = case when p.status = 'completed' then 'met' else 'pending' end,
    reason = case when p.status = 'completed' then 'ok' else 'waiting_predecessor' end
  from public.tasks p
  where r.task_id = p_task and r.kind = 'predecessor' and p.id = r.predecessor_task_id;
  -- المهمة السابقة لم تُنشأ بعد: بانتظارها
  update public.task_requirements r set state = 'pending', reason = 'waiting_predecessor'
  where r.task_id = p_task and r.kind = 'predecessor' and r.predecessor_task_id is null;

  select case
    when bool_or(state = 'missing') then 'blocked'
    when bool_or(state = 'pending') then 'checking'
    else 'ready' end
  into v_outcome
  from public.task_requirements where task_id = p_task;
  return coalesce(v_outcome, 'ready');
end;
$fn$;

-- يطبّق نتيجة التقييم على حالة مهمة لم تبدأ بعد (انتقالات آلية حسب الجدول)
create function app.apply_readiness(p_task uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks;
  v_outcome text;
  v_target text;
begin
  select * into v from public.tasks where id = p_task for update;
  if v.status not in ('new', 'checking', 'blocked', 'ready') then
    return v.status;
  end if;
  v_outcome := app.evaluate_task(p_task);
  v_target := v_outcome;
  -- الطريق دائماً عبر "قيد الفحص": new/blocked/ready ← checking ← النتيجة
  if v.status <> 'checking' and v.status <> v_target then
    perform app.check_transition(v.status, 'checking', null, true);
    update public.tasks set status = 'checking' where id = p_task;
    perform app.task_event(v, 'transition', v.status, 'checking');
    v.status := 'checking';
  end if;
  if v.status <> v_target then
    perform app.check_transition('checking', v_target, null, true);
    update public.tasks set status = v_target where id = p_task;
    perform app.task_event(v, 'transition', 'checking', v_target);
  end if;
  return v_target;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- القوالب
-- ═══════════════════════════════════════════════════════════════════════════
create function app.template_guard() returns uuid
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v uuid := app.current_company_id();
begin
  if v is null or not app.has_permission('template.manage') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return v;
end;
$fn$;

-- قالب جديد بمسودة إصدار 1
create function public.tpl_create(p_name jsonb, p_department uuid default null) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.template_guard();
  v_tpl uuid;
begin
  insert into public.templates (company_id, name, department_id) values (v_company, p_name, p_department) returning id into v_tpl;
  insert into public.template_versions (company_id, template_id, version) values (v_company, v_tpl, 1);
  return v_tpl;
end;
$fn$;

-- مسودة جديدة من الإصدار المنشور (لتعديل قالب منشور بدون المساس بالمهام القائمة)
create function public.tpl_new_draft(p_template uuid) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.template_guard();
  v_src public.template_versions;
  v_draft uuid;
begin
  select id into v_draft from public.template_versions where template_id = p_template and company_id = v_company and status = 'draft';
  if v_draft is not null then
    return v_draft;
  end if;
  select * into v_src from public.template_versions
  where template_id = p_template and company_id = v_company and status = 'published';
  if not found then
    raise exception 'template_not_found' using errcode = 'no_data_found';
  end if;
  insert into public.template_versions (company_id, template_id, version, size_unit, default_size, expected_minutes, approval_chain, needs_final_photo)
  select v_company, p_template, (select max(version) + 1 from public.template_versions where template_id = p_template),
         v_src.size_unit, v_src.default_size, v_src.expected_minutes, v_src.approval_chain, v_src.needs_final_photo
  returning id into v_draft;
  insert into public.template_steps (company_id, version_id, position, title, instructions, photo_hint, needs_photo, expected_minutes, media_icon, media, form)
  select v_company, v_draft, position, title, instructions, photo_hint, needs_photo, expected_minutes, media_icon, media, form
  from public.template_steps where version_id = v_src.id;
  insert into public.template_requirements (company_id, version_id, kind, item_id, qty_per_size, unit_id, label, predecessor_template_id, position)
  select v_company, v_draft, kind, item_id, qty_per_size, unit_id, label, predecessor_template_id, position
  from public.template_requirements where version_id = v_src.id;
  return v_draft;
end;
$fn$;

-- حفظ المسودة كاملة في عملية واحدة (منشئ القوالب): الاسم والإعدادات والخطوات والمتطلبات
create function public.tpl_save_draft(
  p_version uuid, p_name jsonb, p_settings jsonb, p_steps jsonb, p_requirements jsonb
) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.template_guard();
  v public.template_versions;
begin
  select * into v from public.template_versions where id = p_version and company_id = v_company for update;
  if not found or v.status <> 'draft' then
    raise exception 'version_locked' using errcode = 'insufficient_privilege';
  end if;
  update public.templates set name = p_name,
    department_id = nullif(p_settings ->> 'department_id', '')::uuid
  where id = v.template_id;
  update public.template_versions set
    size_unit = coalesce(p_settings -> 'size_unit', size_unit),
    default_size = coalesce((p_settings ->> 'default_size')::numeric, default_size),
    expected_minutes = coalesce((p_settings ->> 'expected_minutes')::integer, expected_minutes),
    approval_chain = coalesce(array(select jsonb_array_elements_text(p_settings -> 'approval_chain')::uuid), '{}'),
    needs_final_photo = coalesce((p_settings ->> 'needs_final_photo')::boolean, needs_final_photo)
  where id = p_version;

  delete from public.template_steps where version_id = p_version;
  insert into public.template_steps (company_id, version_id, position, title, instructions, photo_hint, needs_photo, expected_minutes, media_icon, media, form)
  select v_company, p_version, (s.n - 1)::integer, s.e -> 'title', nullif(s.e -> 'instructions', 'null'), nullif(s.e -> 'photo_hint', 'null'),
         coalesce((s.e ->> 'needs_photo')::boolean, false), coalesce((s.e ->> 'expected_minutes')::integer, 5),
         nullif(s.e ->> 'media_icon', ''), coalesce(s.e -> 'media', '[]'), coalesce(s.e -> 'form', '[]')
  from jsonb_array_elements(p_steps) with ordinality as s(e, n);

  delete from public.template_requirements where version_id = p_version;
  insert into public.template_requirements (company_id, version_id, kind, item_id, qty_per_size, unit_id, label, predecessor_template_id, position)
  select v_company, p_version, r.e ->> 'kind', nullif(r.e ->> 'item_id', '')::uuid, (r.e ->> 'qty_per_size')::numeric,
         nullif(r.e ->> 'unit_id', '')::uuid, nullif(r.e -> 'label', 'null'), nullif(r.e ->> 'predecessor_template_id', '')::uuid, (r.n - 1)::integer
  from jsonb_array_elements(p_requirements) with ordinality as r(e, n);
end;
$fn$;

-- النشر: المسودة تصبح المنشورة، والسابقة تُؤرشف (المهام القائمة تبقى على إصدارها)
create function public.tpl_publish(p_version uuid, p_note jsonb default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.template_guard();
  v public.template_versions;
begin
  select * into v from public.template_versions where id = p_version and company_id = v_company for update;
  if not found or v.status <> 'draft' then
    raise exception 'version_locked' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.template_steps where version_id = p_version) then
    raise exception 'no_steps' using errcode = 'check_violation';
  end if;
  update public.template_versions set status = 'archived' where template_id = v.template_id and status = 'published';
  update public.template_versions set status = 'published', published_at = now(), published_by = auth.uid(),
    note = coalesce(p_note, note)
  where id = p_version;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- المهام
-- ═══════════════════════════════════════════════════════════════════════════
create function public.task_create(
  p_template uuid, p_site uuid, p_due_at timestamptz, p_size numeric default null,
  p_assignee uuid default null, p_assignee_role uuid default null, p_priority text default 'normal',
  p_title jsonb default null
) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_tpl public.templates;
  v_ver public.template_versions;
  v_size numeric;
  v_code integer;
  v_task uuid;
  v_row public.tasks;
begin
  if v_company is null or not app.has_site_permission('schedule.manage', p_site) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into v_tpl from public.templates where id = p_template and company_id = v_company and active;
  select * into v_ver from public.template_versions where template_id = p_template and status = 'published';
  if v_tpl.id is null or v_ver.id is null then
    raise exception 'template_not_found' using errcode = 'no_data_found';
  end if;
  perform 1 from public.sites where id = p_site and company_id = v_company;
  if not found then
    raise exception 'site_not_found' using errcode = 'no_data_found';
  end if;
  if p_assignee is null and p_assignee_role is null then
    raise exception 'assignee_required' using errcode = 'check_violation';
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.memberships m where m.user_id = p_assignee and m.company_id = v_company and m.site_id = p_site and m.active) then
    raise exception 'assignee_not_member' using errcode = 'check_violation';
  end if;
  v_size := coalesce(p_size, v_ver.default_size);
  if v_size <= 0 then
    raise exception 'invalid_quantity' using errcode = 'check_violation';
  end if;

  insert into public.task_counters (company_id, last) values (v_company, 1)
  on conflict (company_id) do update set last = public.task_counters.last + 1
  returning last into v_code;

  insert into public.tasks (company_id, site_id, code, template_version_id, title, size, priority, due_at,
    assignee_id, assignee_role_id, department_id, expected_minutes, approval_chain, needs_final_photo, created_by)
  values (v_company, p_site, 'T-' || lpad(v_code::text, 4, '0'), v_ver.id, coalesce(p_title, v_tpl.name), v_size,
    coalesce(p_priority, 'normal'), p_due_at, p_assignee, case when p_assignee is null then p_assignee_role end,
    v_tpl.department_id, v_ver.expected_minutes, v_ver.approval_chain, v_ver.needs_final_photo, auth.uid())
  returning id into v_task;

  insert into public.task_steps (company_id, task_id, position, title, instructions, photo_hint, needs_photo, expected_minutes, media_icon, media, form)
  select v_company, v_task, row_number() over (order by position) - 1, title, instructions, photo_hint, needs_photo,
         expected_minutes, media_icon, media, form
  from public.template_steps where version_id = v_ver.id;

  -- المواد بوحدة رصيد الصنف × الحجم؛ السابقة = آخر مهمة من القالب المطلوب في نفس الموقع لم تُلغَ
  insert into public.task_requirements (company_id, task_id, kind, item_id, qty, label, predecessor_task_id, position)
  select v_company, v_task, r.kind, r.item_id,
         case when r.kind = 'material' then round(app.to_stock_qty(r.item_id, r.unit_id, r.qty_per_size) * v_size, 3) end,
         r.label,
         case when r.kind = 'predecessor' then (
           select t.id from public.tasks t join public.template_versions tv on tv.id = t.template_version_id
           where tv.template_id = r.predecessor_template_id and t.site_id = p_site and t.status <> 'cancelled' and t.id <> v_task
           order by t.due_at desc limit 1) end,
         r.position
  from public.template_requirements r where r.version_id = v_ver.id;

  if exists (select 1 from public.task_requirements where task_id = v_task and kind = 'material' and qty is null) then
    raise exception 'unit_not_convertible' using errcode = 'check_violation';
  end if;
  -- سابقة مطلوبة بلا مهمة سابقة = تبقى بانتظارها بلا ربط؛ لا نرفض الإنشاء
  select * into v_row from public.tasks where id = v_task;
  perform app.task_event(v_row, 'created', null, 'new', null, null, jsonb_build_object('version', v_ver.version));
  perform app.apply_readiness(v_task);
  return v_task;
end;
$fn$;

-- إعادة فحص الجاهزية (فتح المهمة، أو بعد تغيّر شيء). يرجع النتيجة
create function public.task_check(p_task uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
begin
  if not app.has_permission('task.view') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform app.task_event(v, 'checked', v.status, null);
  return app.apply_readiness(p_task);
end;
$fn$;

-- تأكيد فحص موقع (قائمة يؤكدها شخص بصلاحية الاعتماد) أو ربط صورة النظافة
create function public.task_confirm_requirement(p_requirement uuid, p_photo uuid default null) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_req public.task_requirements;
  v public.tasks;
begin
  select * into v_req from public.task_requirements where id = p_requirement and company_id = app.current_company_id();
  if not found then
    raise exception 'requirement_not_found' using errcode = 'no_data_found';
  end if;
  v := app.lock_task(v_req.task_id);
  if v.status not in ('new', 'checking', 'blocked', 'ready') then
    raise exception 'transition_not_allowed' using errcode = 'check_violation';
  end if;
  if v_req.kind = 'site_check' then
    if not app.has_site_permission('task.approve', v.site_id) then
      raise exception 'not allowed' using errcode = 'insufficient_privilege';
    end if;
    update public.task_requirements set confirmed_by = auth.uid(), confirmed_at = now() where id = p_requirement;
  elsif v_req.kind = 'condition_photo' then
    if not (app.is_task_doer(v) or app.has_site_permission('task.approve', v.site_id)) then
      raise exception 'not allowed' using errcode = 'insufficient_privilege';
    end if;
    perform 1 from public.task_photos where id = p_photo and task_id = v.id and purpose = 'condition';
    if not found then
      raise exception 'photo_required' using errcode = 'check_violation';
    end if;
    update public.task_requirements set photo_id = p_photo, confirmed_by = auth.uid(), confirmed_at = now() where id = p_requirement;
  else
    raise exception 'transition_not_allowed' using errcode = 'check_violation';
  end if;
  perform app.task_event(v, 'confirmed', null, null, v_req.kind, null, jsonb_build_object('requirement', p_requirement));
  return app.apply_readiness(v.id);
end;
$fn$;

-- البدء بالضغط المطوّل: فقط وهي "جاهزة"، ومن المنفذ (يلتقط مهمة المجموعة)
create function public.task_start(p_task uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
  v_now text;
begin
  -- تحقق أخير قبل البدء: لو تغيّر شيء منذ آخر فحص ترجع المهمة لحالتها الصحيحة
  v_now := app.apply_readiness(p_task);
  if v_now <> 'ready' then
    raise exception 'not_ready' using errcode = 'check_violation', hint = v_now;
  end if;
  if not app.is_task_doer(v) then
    raise exception 'not_assignee' using errcode = 'insufficient_privilege';
  end if;
  perform app.check_transition('ready', 'in_progress', null, false);
  update public.tasks set status = 'in_progress', started_at = now(), assignee_id = coalesce(assignee_id, auth.uid())
  where id = p_task;
  if v.assignee_id is null then
    perform app.task_event(v, 'assigned', null, null, 'picked_up');
  end if;
  perform app.task_event(v, 'transition', 'ready', 'in_progress');
end;
$fn$;

-- تسجيل صورة: البصمة (sha256) وكشف التكرار (dHash بفرق ≤ 6 بتات خلال 60 يوماً في نفس الشركة)
create function public.task_register_photo(
  p_task uuid, p_purpose text, p_path text, p_sha256 text, p_dhash text, p_taken_at timestamptz,
  p_step_position integer default null, p_lat double precision default null, p_lng double precision default null,
  p_accuracy double precision default null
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
         -- التوقيعات تتشابه بطبيعتها؛ نقارنها بالنسخة الحرفية فقط
         or (p_purpose <> 'signature' and ph.purpose <> 'signature'
             and bit_count(('x' || ph.dhash)::bit(64) # ('x' || lower(p_dhash))::bit(64)) <= 6))
  order by ph.created_at desc limit 1;

  insert into public.task_photos (company_id, task_id, step_position, purpose, path, sha256, dhash, taken_at, lat, lng, accuracy_m, taken_by, duplicate_of)
  values (v.company_id, v.id, p_step_position, p_purpose, p_path, lower(p_sha256), lower(p_dhash), p_taken_at, p_lat, p_lng, p_accuracy, auth.uid(), v_dup)
  returning id into v_id;
  if v_dup is not null then
    perform app.task_event(v, 'photo', null, null, 'duplicate', null, jsonb_build_object('photo', v_id, 'duplicate_of', v_dup));
  end if;
  return jsonb_build_object('id', v_id, 'duplicate_of', v_dup);
end;
$fn$;

-- إكمال خطوة بالترتيب: يتحقق من النموذج؛ القيمة خارج النطاق تُقبل لكنها توقف المهمة حتى يراجعها المشرف
create function public.task_complete_step(p_task uuid, p_position integer, p_values jsonb default '{}', p_photo uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
  v_step public.task_steps;
  v_check jsonb;
  v_errors jsonb;
  v_out text[];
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

  update public.task_steps set status = 'done', "values" = coalesce(p_values, '{}'), out_of_range = v_out,
    photo_id = p_photo, done_by = auth.uid(), done_at = now()
  where id = v_step.id;
  perform app.task_event(v, 'step', null, null, null, null, jsonb_build_object('position', p_position, 'out_of_range', v_out));
  if cardinality(v_out) > 0 then
    update public.tasks set flagged = true where id = p_task;
    perform app.task_event(v, 'flag', null, null, 'out_of_range', null, jsonb_build_object('position', p_position, 'fields', v_out));
  end if;
  return jsonb_build_object('out_of_range', to_jsonb(v_out));
end;
$fn$;

-- المشرف يراجع القيمة خارج النطاق ويسمح بالمتابعة (بملاحظة إلزامية)
create function public.task_clear_flag(p_task uuid, p_note text) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
begin
  if not app.has_site_permission('task.approve', v.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_note), '') = '' then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  update public.tasks set flagged = false where id = p_task;
  perform app.task_event(v, 'flag_cleared', null, null, null, p_note);
end;
$fn$;

-- الإرسال للاعتماد: كل الخطوات منجزة، لا قيمة معلّقة، والصورة النهائية إن طُلبت
create function public.task_submit(p_task uuid, p_final_photo uuid default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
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
  update public.tasks set status = 'pending_approval', submitted_at = now(), approval_level = 1 where id = p_task;
  perform app.task_event(v, 'transition', 'in_progress', 'pending_approval', null, null,
    case when p_final_photo is not null then jsonb_build_object('photo', p_final_photo) end);
end;
$fn$;

-- من يعتمد المستوى الحالي؟ الدور المحدد في السلسلة (أو أي معتمد إن كانت فارغة)، والمالك دائماً؛ ولا يعتمد أحد مهمته
create function app.can_approve_level(p_task public.tasks) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select app.has_site_permission('task.approve', p_task.site_id)
    and (p_task.assignee_id is distinct from auth.uid())
    and (
      cardinality(p_task.approval_chain) = 0
      or exists (
        select 1 from public.memberships m join public.roles r on r.id = m.role_id
        where m.user_id = auth.uid() and m.company_id = p_task.company_id and m.active
          and (m.role_id = p_task.approval_chain[p_task.approval_level] or r.key = 'owner'))
    )
$fn$;

create function public.task_approve(p_task uuid, p_note text default null) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
  v_last boolean;
begin
  if v.status <> 'pending_approval' then
    raise exception 'transition_not_allowed' using errcode = 'check_violation';
  end if;
  if not app.can_approve_level(v) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  v_last := v.approval_level >= greatest(cardinality(v.approval_chain), 1);
  perform app.task_event(v, 'approved', null, null, null, p_note, jsonb_build_object('level', v.approval_level));
  if v_last then
    perform app.check_transition('pending_approval', 'completed', null, false);
    update public.tasks set status = 'completed', completed_at = now() where id = p_task;
    perform app.task_event(v, 'transition', 'pending_approval', 'completed');
    return 'completed';
  end if;
  update public.tasks set approval_level = approval_level + 1 where id = p_task;
  return 'next_level';
end;
$fn$;

-- الرفض بسبب يرجع المهمة لخطوة يحددها المعتمد؛ تلك الخطوة وما بعدها تُعاد
create function public.task_reject(p_task uuid, p_reason text, p_step integer, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
begin
  if v.status <> 'pending_approval' or not app.can_approve_level(v) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform app.check_transition('pending_approval', 'in_progress', p_reason, false);
  if not exists (select 1 from public.task_steps where task_id = p_task and position = p_step) then
    raise exception 'step_not_found' using errcode = 'no_data_found';
  end if;
  update public.task_steps set status = 'pending', done_at = null, done_by = null, out_of_range = '{}'
  where task_id = p_task and position >= p_step;
  update public.tasks set status = 'in_progress', approval_level = 0, submitted_at = null where id = p_task;
  perform app.task_event(v, 'rejected', 'pending_approval', 'in_progress', p_reason, p_note,
    jsonb_build_object('step', p_step, 'level', v.approval_level));
end;
$fn$;

create function public.task_cancel(p_task uuid, p_reason text, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
begin
  perform app.check_transition(v.status, 'cancelled', p_reason, false);
  update public.tasks set status = 'cancelled', cancelled_at = now() where id = p_task;
  perform app.task_event(v, 'transition', v.status, 'cancelled', p_reason, p_note);
end;
$fn$;

-- إعادة الإسناد (المشرف أو مدير الجداول): لشخص في نفس الموقع أو لمجموعة دور، قبل الإرسال للاعتماد
create function public.task_reassign(p_task uuid, p_assignee uuid default null, p_role uuid default null, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
begin
  if not (app.has_site_permission('task.approve', v.site_id) or app.has_site_permission('schedule.manage', v.site_id)) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.status not in ('new', 'checking', 'blocked', 'ready', 'in_progress') then
    raise exception 'transition_not_allowed' using errcode = 'check_violation';
  end if;
  if p_assignee is null and p_role is null then
    raise exception 'assignee_required' using errcode = 'check_violation';
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.memberships m where m.user_id = p_assignee and m.company_id = v.company_id and m.site_id = v.site_id and m.active) then
    raise exception 'assignee_not_member' using errcode = 'check_violation';
  end if;
  update public.tasks set assignee_id = p_assignee, assignee_role_id = case when p_assignee is null then p_role end where id = p_task;
  perform app.task_event(v, 'assigned', null, null, null, p_note,
    jsonb_build_object('from', v.assignee_id, 'to', p_assignee, 'role', case when p_assignee is null then p_role end));
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الأمان
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.templates enable row level security;
alter table public.template_versions enable row level security;
alter table public.template_steps enable row level security;
alter table public.template_requirements enable row level security;
alter table public.task_counters enable row level security;
alter table public.tasks enable row level security;
alter table public.task_requirements enable row level security;
alter table public.task_steps enable row level security;
alter table public.task_photos enable row level security;
alter table public.task_events enable row level security;
alter table public.task_transitions enable row level security;

-- القوالب: يقرؤها أعضاء الشركة؛ المسودات وتفاصيلها يكتبها template.manage (المنشور محمي بالمشغّلات)
do $do$
declare t text;
begin
  foreach t in array array['templates', 'template_versions', 'template_steps', 'template_requirements']
  loop
    execute format($f$
      create policy %1$I_select on public.%1$I for select to authenticated
        using (company_id = app.current_company_id());
      create policy %1$I_write on public.%1$I for all to authenticated
        using (company_id = app.current_company_id() and app.has_permission('template.manage'))
        with check (company_id = app.current_company_id() and app.has_permission('template.manage'));
    $f$, t);
  end loop;
end $do$;
-- إنشاء القوالب والإصدارات والنشر عبر الدوال فقط (المسودة الواحدة، الترقيم)
revoke insert, delete on public.templates, public.template_versions from authenticated;
revoke update on public.template_versions from authenticated;
grant update (size_unit, default_size, expected_minutes, approval_chain, needs_final_photo, note) on public.template_versions to authenticated;

-- المهام وتفاصيلها: قراءة بـ task.view، والكتابة عبر الدوال فقط
do $do$
declare t text;
begin
  foreach t in array array['tasks', 'task_requirements', 'task_steps', 'task_photos', 'task_events']
  loop
    execute format($f$
      create policy %1$I_select on public.%1$I for select to authenticated
        using (company_id = app.current_company_id() and app.has_permission('task.view'));
    $f$, t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $do$;
revoke all on public.task_counters from authenticated;
create policy task_transitions_select on public.task_transitions for select to authenticated using (true);
revoke insert, update, delete, truncate on public.task_transitions from authenticated;

-- صور المهام: مخزن خاص (ليس عاماً)، مجلد لكل شركة ثم مهمة
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-photos', 'task-photos', false, 5242880, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

create policy task_photos_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'task-photos'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and app.has_permission('task.execute')
  );
create policy task_photos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'task-photos'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and app.has_permission('task.view')
  );

-- وسائط خطوات القوالب في مخزن الشركة العام: {company}/templates/...
create policy template_media_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'company-assets'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and (storage.foldername(name))[2] = 'templates'
    and app.has_permission('template.manage')
  );

do $do$
declare f text;
begin
  foreach f in array array['tpl_create', 'tpl_new_draft', 'tpl_save_draft', 'tpl_publish', 'task_create', 'task_check',
    'task_confirm_requirement', 'task_start', 'task_register_photo', 'task_complete_step', 'task_clear_flag',
    'task_submit', 'task_approve', 'task_reject', 'task_cancel', 'task_reassign']
  loop
    execute format('revoke execute on function public.%I from public, anon', f);
    execute format('grant execute on function public.%I to authenticated', f);
  end loop;
end $do$;

-- سجل التدقيق لتغييرات القوالب (المهام لها سجل أحداثها الخاص)
do $do$
declare t text;
begin
  foreach t in array array['templates', 'template_versions', 'template_steps', 'template_requirements']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function app.audit_row()', t, t);
  end loop;
end $do$;
