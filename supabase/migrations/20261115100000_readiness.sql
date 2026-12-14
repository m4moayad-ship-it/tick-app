-- ═══════════════════════════════════════════════════════════════════════════
-- الجاهزية الكاملة (البرومبت §8، ARCHITECTURE §5)
-- الحجز الذري بالأقرب انتهاءً، طلبات النقص، إعادة الفحص التلقائية، التجاوز بسبب،
-- المعدات (المعايرة والأعطال وQR)، التصاريح، مؤهلات الشخص ومنع الإسناد، الخصم عند الإكمال.
-- مرآة المنطق: packages/domain/src/readiness.ts
-- ═══════════════════════════════════════════════════════════════════════════

-- ── الوثائق: أنواع للشركة، والوثيقة مربوطة بنوعها ─────────────────────────────
create table public.document_types (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  name public.i18n_text not null,
  created_at timestamptz not null default now(),
  unique (company_id, id)
);
alter table public.person_documents add column doc_type_id uuid;
alter table public.person_documents add constraint person_documents_type_fk
  foreign key (company_id, doc_type_id) references public.document_types (company_id, id) on delete set null (doc_type_id);

-- الوثائق القائمة: نوع لكل اسم مختلف في كل شركة
insert into public.document_types (company_id, name)
select distinct on (company_id, type ->> 'ar') company_id, type from public.person_documents;
update public.person_documents d set doc_type_id = t.id
from public.document_types t where t.company_id = d.company_id and t.name ->> 'ar' = d.type ->> 'ar';

-- ── المعدات والأصول ─────────────────────────────────────────────────────────
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  site_id uuid not null,
  code text not null check (code ~ '^[A-Za-z0-9-]{2,30}\Z'),
  name public.i18n_text not null,
  kind text not null check (kind in ('pot', 'burner', 'oven', 'fridge', 'vehicle', 'probe', 'tool', 'ppe', 'platform', 'other')),
  condition text not null default 'ok' check (condition in ('ok', 'broken')),
  broken_note text,
  calibration_due date,
  last_clean_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, code),
  foreign key (company_id, site_id) references public.sites (company_id, id)
);

-- بلاغات الأعطال والإصلاح: إضافة فقط
create table public.asset_reports (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  asset_id uuid not null,
  kind text not null check (kind in ('fault', 'fixed', 'calibrated', 'cleaned')),
  note text check (note is null or length(note) <= 1000),
  actor_id uuid,
  at timestamptz not null default clock_timestamp(),
  foreign key (company_id, asset_id) references public.assets (company_id, id) on delete cascade
);
create trigger asset_reports_no_update before update or delete on public.asset_reports
for each row execute function app.append_only();

-- ── أنواع المتطلبات الجديدة في القوالب والمهام ─────────────────────────────
alter table public.template_requirements drop constraint template_requirements_kind_check;
alter table public.template_requirements add constraint template_requirements_kind_check
  check (kind in ('material', 'condition_photo', 'site_check', 'predecessor', 'asset', 'permit', 'person_qualification'));
alter table public.template_requirements
  add column asset_kind text,
  add column asset_id uuid,
  add column doc_type_id uuid,
  add constraint template_requirements_asset_fk foreign key (company_id, asset_id) references public.assets (company_id, id),
  add constraint template_requirements_doc_fk foreign key (company_id, doc_type_id) references public.document_types (company_id, id),
  add constraint template_requirements_asset_check check (kind <> 'asset' or asset_kind is not null or asset_id is not null),
  add constraint template_requirements_doc_check check (kind <> 'person_qualification' or doc_type_id is not null),
  add constraint template_requirements_permit_check check (kind <> 'permit' or label is not null);

alter table public.task_requirements drop constraint task_requirements_kind_check;
alter table public.task_requirements add constraint task_requirements_kind_check
  check (kind in ('material', 'condition_photo', 'site_check', 'predecessor', 'asset', 'permit', 'person_qualification'));
alter table public.task_requirements
  add column asset_kind text,
  add column asset_id uuid,
  -- معدة محددة (من القالب أو بتبديل المشرف) لا يغيّرها التقييم
  add column asset_pinned boolean not null default false,
  add column doc_type_id uuid,
  add column permit_ref text check (permit_ref is null or length(permit_ref) <= 80),
  add column permit_valid_until timestamptz,
  add constraint task_requirements_asset_fk foreign key (company_id, asset_id) references public.assets (company_id, id),
  add constraint task_requirements_doc_fk foreign key (company_id, doc_type_id) references public.document_types (company_id, id);

-- التجاوز يُسجّل على المهمة
alter table public.tasks
  add column override_reason text,
  add column override_note text,
  add column override_by uuid,
  add column override_at timestamptz;

-- ── الحجوزات وطلبات النقص ──────────────────────────────────────────────────
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  task_id uuid not null,
  requirement_id uuid not null,
  batch_id uuid not null,
  qty numeric not null check (qty > 0),
  created_at timestamptz not null default now(),
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade,
  foreign key (company_id, requirement_id) references public.task_requirements (company_id, id) on delete cascade,
  foreign key (company_id, batch_id) references public.batches (company_id, id)
);
create index reservations_batch_idx on public.reservations (batch_id);
create index reservations_task_idx on public.reservations (task_id);

create table public.shortage_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  task_id uuid not null,
  requirement_id uuid not null,
  item_id uuid not null,
  site_id uuid not null,
  qty numeric not null check (qty > 0),
  status text not null default 'open' check (status in ('open', 'ordered', 'resolved')),
  created_at timestamptz not null default now(),
  ordered_at timestamptz,
  resolved_at timestamptz,
  resolved_by uuid,
  unique (company_id, id),
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade,
  foreign key (company_id, requirement_id) references public.task_requirements (company_id, id) on delete cascade,
  foreign key (company_id, item_id) references public.items (company_id, id)
);
create unique index shortage_requests_open on public.shortage_requests (requirement_id) where status <> 'resolved';

-- طابور إعادة الفحص: حركة مخزون أو تغيّر معدة أو وثيقة يضيف المهام المعنية
create table public.readiness_jobs (
  task_id uuid primary key references public.tasks on delete cascade,
  queued_at timestamptz not null default now()
);

-- حركة النقل بين المستودعات (صرف من الرئيسي إلى مخزن الموقع)
alter table public.stock_movements drop constraint stock_movements_kind_check;
alter table public.stock_movements add constraint stock_movements_kind_check
  check (kind in ('receive', 'issue', 'damaged', 'adjust', 'consume', 'transfer'));

-- ═══════════════════════════════════════════════════════════════════════════
-- المتاح والتقييم
-- ═══════════════════════════════════════════════════════════════════════════

-- المحجوز من دفعة لغير هذه المهمة
create function app.reserved_by_others(p_batch uuid, p_task uuid) returns numeric
language sql stable security definer set search_path = ''
as $fn$
  select coalesce(sum(r.qty), 0) from public.reservations r where r.batch_id = p_batch and r.task_id is distinct from p_task
$fn$;

-- دفعات صالحة لموقع المهمة (مخازن تغذّي الجاهزية) لصنف
create function app.readiness_batches(p_site uuid, p_item uuid, p_today date)
returns setof public.batches
language sql stable security definer set search_path = ''
as $fn$
  select b.* from public.batches b join public.warehouses w on w.id = b.warehouse_id
  where b.item_id = p_item and w.site_id = p_site and w.feeds_readiness and w.active
    and b.qty_on_hand > 0 and (b.expires_on is null or b.expires_on >= p_today)
$fn$;

-- معدة صالحة: سليمة، معايرتها سارية، وغير محجوزة لمهمة أخرى جاهزة أو قيد التنفيذ
create function app.asset_free(p_asset uuid, p_task uuid, p_today date) returns text
language sql stable security definer set search_path = ''
as $fn$
  select case
    when a.id is null or not a.active then 'unavailable'
    when a.condition = 'broken' then 'broken'
    when a.calibration_due is not null and a.calibration_due < p_today then 'calibration_expired'
    when exists (select 1 from public.task_requirements r join public.tasks t on t.id = r.task_id
                 where r.asset_id = a.id and r.task_id <> p_task and t.status in ('ready', 'in_progress')) then 'in_use'
    else 'ok' end
  from (select 1) d left join public.assets a on a.id = p_asset
$fn$;

-- تقييم الجاهزية كاملاً (بدون حجز): يحدّث حالة كل متطلب ويرجع ready | blocked | checking
create or replace function app.evaluate_task(p_task uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_task public.tasks;
  v_today date;
  v_outcome text;
  rq record;
  v_free numeric;
  v_own numeric;
  v_asset uuid;
  v_state text;
begin
  select * into v_task from public.tasks where id = p_task;
  v_today := app.company_today(v_task.company_id);

  -- المواد: محجوزي + المتاح بعد حجوزات غيري
  for rq in select * from public.task_requirements where task_id = p_task and kind = 'material' loop
    select coalesce(sum(x.qty), 0) into v_own from public.reservations x where x.requirement_id = rq.id;
    select coalesce(sum(b.qty_on_hand - app.reserved_by_others(b.id, p_task)), 0) - v_own into v_free
    from app.readiness_batches(v_task.site_id, rq.item_id, v_today) b;
    v_free := greatest(v_free, 0);
    update public.task_requirements set
      shortage = greatest(0, rq.qty - v_own - v_free),
      state = case when v_own + v_free >= rq.qty then 'met' else 'missing' end,
      reason = case when v_own + v_free >= rq.qty then 'ok' else 'shortage' end
    where id = rq.id;
  end loop;

  -- المعدات: المحددة كما هي، وإلا أول معدة صالحة من النوع في الموقع
  for rq in select * from public.task_requirements where task_id = p_task and kind = 'asset' loop
    v_asset := rq.asset_id;
    if v_asset is null or (not rq.asset_pinned and app.asset_free(v_asset, p_task, v_today) <> 'ok') then
      select a.id into v_asset from public.assets a
      where a.company_id = v_task.company_id and a.site_id = v_task.site_id and a.kind = rq.asset_kind
        and app.asset_free(a.id, p_task, v_today) = 'ok'
      order by a.code limit 1;
      -- لا معدة حرة: نعرض حالة معدة موجودة من النوع (مشغولة/معطلة) بدل "غير متوفرة"
      if v_asset is null then
        select a.id into v_asset from public.assets a
        where a.company_id = v_task.company_id and a.site_id = v_task.site_id and a.kind = rq.asset_kind and a.active
        order by a.code limit 1;
      end if;
      v_asset := coalesce(v_asset, rq.asset_id);
    end if;
    v_state := app.asset_free(v_asset, p_task, v_today);
    update public.task_requirements set
      asset_id = v_asset,
      state = case when v_state = 'ok' then 'met' else 'missing' end,
      reason = v_state
    where id = rq.id;
  end loop;

  -- مؤهلات الشخص: وثيقة سارية من النوع المطلوب للمنفذ
  update public.task_requirements q set
    state = case when v_task.assignee_id is null then 'pending'
                 when d.ok then 'met' else 'missing' end,
    reason = case when v_task.assignee_id is null then 'assignee_pending'
                  when d.ok then 'ok'
                  when d.any_doc then 'document_expired' else 'document_missing' end
  from (
    select q2.id,
      exists (select 1 from public.person_documents pd where pd.user_id = v_task.assignee_id and pd.company_id = v_task.company_id
              and pd.doc_type_id = q2.doc_type_id and (pd.expires_at is null or pd.expires_at >= v_today)) as ok,
      exists (select 1 from public.person_documents pd where pd.user_id = v_task.assignee_id and pd.company_id = v_task.company_id
              and pd.doc_type_id = q2.doc_type_id) as any_doc
    from public.task_requirements q2 where q2.task_id = p_task and q2.kind = 'person_qualification'
  ) d
  where q.id = d.id;

  -- التصاريح: رقم وصلاحية يسجّلها المشرف
  update public.task_requirements set
    state = case when permit_valid_until is not null and permit_valid_until > now() then 'met' else 'missing' end,
    reason = case when permit_valid_until is null then 'permit_missing'
                  when permit_valid_until <= now() then 'permit_expired' else 'ok' end
  where task_id = p_task and kind = 'permit';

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

-- فك الحجز (مواد ومعدات غير مثبتة)
create function app.release_task(p_task uuid) returns void
language sql security definer set search_path = ''
as $fn$
  delete from public.reservations where task_id = p_task;
$fn$;

-- الحجز الذري بالأقرب انتهاءً: يُستدعى والدفعات مقفولة؛ يرجع false إن لم يكفِ شيء (الكل أو لا شيء)
create function app.reserve_task(p_task uuid) returns boolean
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_task public.tasks;
  v_today date;
  r record;
  b record;
  v_need numeric;
  v_take numeric;
begin
  select * into v_task from public.tasks where id = p_task;
  v_today := app.company_today(v_task.company_id);
  for r in select * from public.task_requirements where task_id = p_task and kind = 'material' order by id loop
    select r.qty - coalesce(sum(x.qty), 0) into v_need from public.reservations x where x.requirement_id = r.id;
    for b in
      select bt.id, bt.qty_on_hand - app.reserved_by_others(bt.id, p_task) - coalesce((select sum(x.qty) from public.reservations x where x.batch_id = bt.id and x.task_id = p_task), 0) as free
      from app.readiness_batches(v_task.site_id, r.item_id, v_today) bt
      order by bt.expires_on asc nulls last, bt.received_at, bt.id
    loop
      exit when v_need <= 0;
      v_take := least(v_need, b.free);
      if v_take > 0 then
        insert into public.reservations (company_id, task_id, requirement_id, batch_id, qty)
        values (v_task.company_id, p_task, r.id, b.id, v_take);
        v_need := v_need - v_take;
      end if;
    end loop;
    if v_need > 0 then
      return false;
    end if;
  end loop;
  return true;
end;
$fn$;

-- طلبات النقص تتبع حالة المواد: ناقص = طلب مفتوح بالكمية، متوفر = يُحل
create function app.sync_shortages(p_task uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_task public.tasks;
begin
  select * into v_task from public.tasks where id = p_task;
  insert into public.shortage_requests (company_id, task_id, requirement_id, item_id, site_id, qty)
  select r.company_id, r.task_id, r.id, r.item_id, v_task.site_id, r.shortage
  from public.task_requirements r
  where r.task_id = p_task and r.kind = 'material' and r.state = 'missing' and r.shortage > 0
  on conflict (requirement_id) where status <> 'resolved'
  do update set qty = excluded.qty;
  update public.shortage_requests s set status = 'resolved', resolved_at = now()
  from public.task_requirements r
  where s.requirement_id = r.id and s.task_id = p_task and s.status <> 'resolved'
    and (r.state = 'met' or v_task.status in ('cancelled', 'completed'));
end;
$fn$;

-- يقفل دفعات ومعدات المهمة بترتيب ثابت (المعرّف) قبل التقييم والحجز: يمنع الجمود والسباق
create function app.lock_task_resources(p_task uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_task public.tasks;
begin
  select * into v_task from public.tasks where id = p_task;
  perform 1 from public.batches b join public.warehouses w on w.id = b.warehouse_id
  where w.site_id = v_task.site_id and w.feeds_readiness
    and b.item_id in (select item_id from public.task_requirements where task_id = p_task and kind = 'material')
  order by b.id for update of b;
  perform 1 from public.assets a
  where a.company_id = v_task.company_id and a.site_id = v_task.site_id
    and (a.kind in (select asset_kind from public.task_requirements where task_id = p_task and kind = 'asset')
         or a.id in (select asset_id from public.task_requirements where task_id = p_task and kind = 'asset'))
  order by a.id for update of a;
end;
$fn$;

-- يطبّق الجاهزية على مهمة لم تبدأ: تقييم ← حجز ذري إن اكتمل ← انتقال آلي ← مزامنة النقص
create or replace function app.apply_readiness(p_task uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks;
  v_outcome text;
begin
  select * into v from public.tasks where id = p_task for update;
  if v.status not in ('new', 'checking', 'blocked', 'ready') then
    return v.status;
  end if;
  perform app.lock_task_resources(p_task);
  v_outcome := app.evaluate_task(p_task);
  -- المهمة المتجاوزة تبقى جاهزة بما حُجز لها؛ لا ترجع للتوقف بسبب النقص نفسه
  if v.status = 'ready' and v.override_at is not null then
    perform app.sync_shortages(p_task);
    return 'ready';
  end if;
  if v_outcome = 'ready' then
    if not app.reserve_task(p_task) then
      perform app.release_task(p_task);
      v_outcome := app.evaluate_task(p_task);
      if v_outcome = 'ready' then
        v_outcome := 'blocked';
      end if;
    end if;
  else
    perform app.release_task(p_task);
    -- التقييم بعد فك الحجز يعكس المتاح الحقيقي
    v_outcome := app.evaluate_task(p_task);
  end if;
  if v.status <> 'checking' and v.status <> v_outcome then
    perform app.check_transition(v.status, 'checking', null, true);
    update public.tasks set status = 'checking' where id = p_task;
    perform app.task_event(v, 'transition', v.status, 'checking');
    v.status := 'checking';
  end if;
  if v.status <> v_outcome then
    perform app.check_transition('checking', v_outcome, null, true);
    update public.tasks set status = v_outcome where id = p_task;
    perform app.task_event(v, 'transition', 'checking', v_outcome);
  end if;
  perform app.sync_shortages(p_task);
  return v_outcome;
end;
$fn$;

-- معالج الطابور (pg_cron كل 10 ثوانٍ، ويُستدعى فوراً بعد صرف المستودع)
create function app.process_readiness_jobs(p_limit integer default 200) returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_id uuid;
  n integer := 0;
begin
  for v_id in
    delete from public.readiness_jobs where task_id in (
      select task_id from public.readiness_jobs order by queued_at limit p_limit for update skip locked)
    returning task_id
  loop
    perform app.apply_readiness(v_id);
    n := n + 1;
  end loop;
  return n;
end;
$fn$;

-- أي حركة مخزون تضيف المهام المنتظرة لنفس الصنف في نفس الموقع
create function app.enqueue_from_movement() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  insert into public.readiness_jobs (task_id)
  select distinct t.id from public.tasks t
  join public.task_requirements r on r.task_id = t.id and r.kind = 'material' and r.item_id = new.item_id
  join public.warehouses w on w.id = new.warehouse_id and w.site_id = t.site_id
  where t.status in ('checking', 'blocked', 'ready') and t.company_id = new.company_id
  on conflict (task_id) do nothing;
  return null;
end;
$fn$;
create trigger stock_movements_enqueue after insert on public.stock_movements
for each row execute function app.enqueue_from_movement();

create function app.enqueue_from_asset() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  insert into public.readiness_jobs (task_id)
  select distinct t.id from public.tasks t
  join public.task_requirements r on r.task_id = t.id and r.kind = 'asset'
    and (r.asset_id = new.id or r.asset_kind = new.kind)
  where t.site_id = new.site_id and t.status in ('checking', 'blocked', 'ready')
  on conflict (task_id) do nothing;
  return null;
end;
$fn$;
create trigger assets_enqueue after insert or update of condition, calibration_due, active on public.assets
for each row execute function app.enqueue_from_asset();

create function app.enqueue_from_document() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_user uuid := coalesce(new.user_id, old.user_id);
begin
  insert into public.readiness_jobs (task_id)
  select distinct t.id from public.tasks t
  join public.task_requirements r on r.task_id = t.id and r.kind = 'person_qualification'
  where t.assignee_id = v_user and t.status in ('checking', 'blocked', 'ready')
  on conflict (task_id) do nothing;
  return null;
end;
$fn$;
create trigger person_documents_enqueue after insert or update or delete on public.person_documents
for each row execute function app.enqueue_from_document();

-- دفعة نقصت تحت حجوزاتها (تالف، تعديل): نفك حجوزاتها ونعيد فحص المهام المعنية
create function app.batch_reservation_guard() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  if new.qty_on_hand < (select coalesce(sum(qty), 0) from public.reservations where batch_id = new.id) then
    insert into public.readiness_jobs (task_id)
    select distinct task_id from public.reservations where batch_id = new.id
    on conflict (task_id) do nothing;
    delete from public.reservations where batch_id = new.id
      and task_id in (select id from public.tasks where status = 'ready');
  end if;
  return null;
end;
$fn$;
create trigger batches_reservation_guard after update of qty_on_hand on public.batches
for each row execute function app.batch_reservation_guard();

-- ═══════════════════════════════════════════════════════════════════════════
-- المخزون يحترم الحجوزات + النقل بين المستودعات
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.inv_issue(
  p_item uuid, p_warehouse uuid, p_qty numeric, p_unit uuid default null,
  p_batch uuid default null, p_note text default null, p_key uuid default gen_random_uuid()
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.inventory_guard('inventory.issue');
  v_prev jsonb := app.operation_result(v_company, p_key);
  v_need numeric;
  v_total numeric;
  v_available numeric;
  v_today date;
  v_take numeric;
  v_alloc jsonb := '[]';
  r record;
  v_result jsonb;
begin
  if v_prev is not null then
    return v_prev;
  end if;
  perform 1 from public.items where id = p_item and company_id = v_company;
  if not found then
    raise exception 'item_not_found' using errcode = 'no_data_found';
  end if;
  v_need := app.stock_qty_or_fail(p_item, p_unit, p_qty);
  v_total := v_need;
  v_today := app.company_today(v_company);
  perform 1 from public.batches b
  where b.company_id = v_company and b.item_id = p_item and b.warehouse_id = p_warehouse and (p_batch is null or b.id = p_batch)
  order by b.id for update;
  -- المحجوز للمهام لا يُصرف لغيرها
  select coalesce(sum(b.qty_on_hand - app.reserved_by_others(b.id, null)), 0) into v_available
  from public.batches b
  where b.company_id = v_company and b.item_id = p_item and b.warehouse_id = p_warehouse
    and (p_batch is null or b.id = p_batch) and (b.expires_on is null or b.expires_on >= v_today);
  if v_available < v_need then
    raise exception 'insufficient_stock' using errcode = 'check_violation', hint = v_available::text;
  end if;
  for r in
    select b.id, b.qty_on_hand - app.reserved_by_others(b.id, null) as free
    from public.batches b
    where b.company_id = v_company and b.item_id = p_item and b.warehouse_id = p_warehouse
      and (p_batch is null or b.id = p_batch) and b.qty_on_hand > 0 and (b.expires_on is null or b.expires_on >= v_today)
    order by b.expires_on asc nulls last, b.received_at, b.id
  loop
    exit when v_need <= 0;
    v_take := least(v_need, r.free);
    if v_take > 0 then
      update public.batches set qty_on_hand = qty_on_hand - v_take where id = r.id;
      perform app.movement_insert(v_company, p_item, r.id, p_warehouse, 'issue', -v_take,
        case when v_take = v_total then p_qty end, case when v_take = v_total then p_unit end, null, p_note);
      v_alloc := v_alloc || jsonb_build_object('batch_id', r.id, 'qty', v_take);
      v_need := v_need - v_take;
    end if;
  end loop;
  perform app.refresh_inventory_alerts(p_item);
  v_result := jsonb_build_object('qty', v_total, 'allocations', v_alloc);
  insert into public.operation_keys (company_id, key, op, result) values (v_company, p_key, 'issue', v_result);
  return v_result;
end;
$fn$;

-- النقل: من مستودع إلى آخر بالأقرب انتهاءً، مع الحفاظ على تاريخ انتهاء كل دفعة
create function public.inv_transfer(
  p_item uuid, p_from uuid, p_to uuid, p_qty numeric, p_unit uuid default null,
  p_location text default null, p_note text default null, p_key uuid default gen_random_uuid()
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.inventory_guard('inventory.issue');
  v_prev jsonb := app.operation_result(v_company, p_key);
  v_need numeric;
  v_total numeric;
  v_today date;
  v_take numeric;
  v_dest uuid;
  r record;
  v_result jsonb;
  v_alloc jsonb := '[]';
begin
  if v_prev is not null then
    return v_prev;
  end if;
  if p_from = p_to then
    raise exception 'same_warehouse' using errcode = 'check_violation';
  end if;
  perform 1 from public.warehouses where id in (p_from, p_to) and company_id = v_company and active having count(*) = 2;
  if not found then
    raise exception 'warehouse_not_found' using errcode = 'no_data_found';
  end if;
  v_need := app.stock_qty_or_fail(p_item, p_unit, p_qty);
  v_total := v_need;
  v_today := app.company_today(v_company);
  perform 1 from public.batches b where b.item_id = p_item and b.warehouse_id in (p_from, p_to) order by b.id for update;
  if (select coalesce(sum(b.qty_on_hand - app.reserved_by_others(b.id, null)), 0) from public.batches b
      where b.item_id = p_item and b.warehouse_id = p_from and (b.expires_on is null or b.expires_on >= v_today)) < v_need then
    raise exception 'insufficient_stock' using errcode = 'check_violation';
  end if;
  for r in
    select b.*, b.qty_on_hand - app.reserved_by_others(b.id, null) as free from public.batches b
    where b.item_id = p_item and b.warehouse_id = p_from and b.qty_on_hand > 0 and (b.expires_on is null or b.expires_on >= v_today)
    order by b.expires_on asc nulls last, b.received_at, b.id
  loop
    exit when v_need <= 0;
    v_take := least(v_need, r.free);
    if v_take > 0 then
      update public.batches set qty_on_hand = qty_on_hand - v_take where id = r.id;
      perform app.movement_insert(v_company, p_item, r.id, p_from, 'transfer', -v_take, null, null, null, p_note);
      select b.id into v_dest from public.batches b
      where b.item_id = p_item and b.warehouse_id = p_to and b.expires_on is not distinct from r.expires_on
        and b.lot is not distinct from r.lot and b.location is not distinct from nullif(btrim(p_location), '')
      limit 1;
      if v_dest is null then
        insert into public.batches (company_id, item_id, warehouse_id, lot, expires_on, location, qty_on_hand, received_at)
        values (v_company, p_item, p_to, r.lot, r.expires_on, nullif(btrim(p_location), ''), v_take, r.received_at)
        returning id into v_dest;
      else
        update public.batches set qty_on_hand = qty_on_hand + v_take where id = v_dest;
      end if;
      perform app.movement_insert(v_company, p_item, v_dest, p_to, 'transfer', v_take, null, null, null, p_note);
      v_alloc := v_alloc || jsonb_build_object('from_batch', r.id, 'to_batch', v_dest, 'qty', v_take);
      v_need := v_need - v_take;
    end if;
  end loop;
  perform app.refresh_inventory_alerts(p_item);
  v_result := jsonb_build_object('qty', v_total, 'allocations', v_alloc);
  insert into public.operation_keys (company_id, key, op, result) values (v_company, p_key, 'transfer', v_result);
  -- الحلقة تمتلئ فوراً: نعيد فحص المهام المنتظرة الآن بدل انتظار المعالج
  perform app.process_readiness_jobs();
  return v_result;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- عمليات الجاهزية
-- ═══════════════════════════════════════════════════════════════════════════

-- التجاوز بسبب جاهز ونص إلزامي: يحجز المتوفر فعلاً فقط، والناقص يبقى طلباً مفتوحاً
create function public.task_override(p_task uuid, p_reason text, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
begin
  if v.status <> 'blocked' then
    raise exception 'transition_not_allowed' using errcode = 'check_violation';
  end if;
  if not app.has_site_permission('readiness.override', v.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  -- سبب جاهز + نص إلزامي (البرومبت §10.7.10)
  if p_reason is null or p_reason not in ('substitute', 'small', 'emergency') or length(coalesce(btrim(p_note), '')) < 3 then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  perform app.check_transition('blocked', 'ready', p_reason, false);
  perform app.lock_task_resources(p_task);
  perform app.release_task(p_task);
  perform app.reserve_task(p_task);
  update public.tasks set status = 'ready', override_reason = p_reason, override_note = nullif(btrim(p_note), ''),
    override_by = auth.uid(), override_at = now()
  where id = p_task;
  perform app.task_event(v, 'transition', 'blocked', 'ready', p_reason, p_note, jsonb_build_object('override', true));
  perform app.sync_shortages(p_task);
end;
$fn$;

-- تسجيل تصريح (رقمه وصلاحيته) لمتطلب تصريح
create function public.task_record_permit(p_requirement uuid, p_ref text, p_valid_until timestamptz) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_req public.task_requirements;
  v public.tasks;
begin
  select * into v_req from public.task_requirements where id = p_requirement and company_id = app.current_company_id() and kind = 'permit';
  if not found then
    raise exception 'requirement_not_found' using errcode = 'no_data_found';
  end if;
  v := app.lock_task(v_req.task_id);
  if not app.has_site_permission('task.approve', v.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_ref), '') = '' or p_valid_until <= now() then
    raise exception 'invalid_permit' using errcode = 'check_violation';
  end if;
  update public.task_requirements set permit_ref = btrim(p_ref), permit_valid_until = p_valid_until, confirmed_by = auth.uid(), confirmed_at = now()
  where id = p_requirement;
  perform app.task_event(v, 'confirmed', null, null, 'permit', p_ref, jsonb_build_object('requirement', p_requirement));
  return app.apply_readiness(v.id);
end;
$fn$;

-- تبديل المعدة: المشرف يختار معدة صالحة أخرى من نفس النوع في الموقع
create function public.task_swap_asset(p_requirement uuid, p_asset uuid) returns text
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_req public.task_requirements;
  v public.tasks;
begin
  select * into v_req from public.task_requirements where id = p_requirement and company_id = app.current_company_id() and kind = 'asset';
  if not found then
    raise exception 'requirement_not_found' using errcode = 'no_data_found';
  end if;
  v := app.lock_task(v_req.task_id);
  if not app.has_site_permission('task.approve', v.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.assets a where a.id = p_asset and a.company_id = v.company_id and a.site_id = v.site_id
    and (v_req.asset_kind is null or a.kind = v_req.asset_kind);
  if not found or app.asset_free(p_asset, v.id, app.company_today(v.company_id)) <> 'ok' then
    raise exception 'asset_unavailable' using errcode = 'check_violation';
  end if;
  update public.task_requirements set asset_id = p_asset, asset_pinned = true where id = p_requirement;
  perform app.task_event(v, 'confirmed', null, null, 'asset_swap', null, jsonb_build_object('requirement', p_requirement, 'asset', p_asset));
  return app.apply_readiness(v.id);
end;
$fn$;

-- بلاغ عطل أو إصلاح أو معايرة لمعدة (من مسح QR أو اللوحة)
create function public.asset_report(p_asset uuid, p_kind text, p_note text default null, p_calibration_due date default null) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.assets;
begin
  select * into v from public.assets where id = p_asset and company_id = app.current_company_id() for update;
  if not found then
    raise exception 'asset_not_found' using errcode = 'no_data_found';
  end if;
  -- أي عضو يبلّغ عن عطل؛ الإصلاح والمعايرة لمن يدير المخزون أو يعتمد المهام
  if p_kind = 'fault' then
    if not app.has_permission('task.view') then
      raise exception 'not allowed' using errcode = 'insufficient_privilege';
    end if;
    if coalesce(btrim(p_note), '') = '' then
      raise exception 'reason_required' using errcode = 'check_violation';
    end if;
    update public.assets set condition = 'broken', broken_note = btrim(p_note) where id = p_asset;
  elsif p_kind in ('fixed', 'calibrated', 'cleaned') then
    if not (app.has_site_permission('task.approve', v.site_id) or app.has_permission('inventory.manage')) then
      raise exception 'not allowed' using errcode = 'insufficient_privilege';
    end if;
    if p_kind = 'fixed' then
      update public.assets set condition = 'ok', broken_note = null where id = p_asset;
    elsif p_kind = 'calibrated' then
      if p_calibration_due is null or p_calibration_due <= app.company_today(v.company_id) then
        raise exception 'invalid_quantity' using errcode = 'check_violation';
      end if;
      update public.assets set calibration_due = p_calibration_due where id = p_asset;
    else
      update public.assets set last_clean_at = now() where id = p_asset;
    end if;
  else
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  insert into public.asset_reports (company_id, asset_id, kind, note, actor_id) values (v.company_id, p_asset, p_kind, nullif(btrim(p_note), ''), auth.uid());
  perform app.process_readiness_jobs();
end;
$fn$;

-- طلب النقص: تم الطلب من المورد / تم الحل يدوياً
create function public.shortage_update(p_request uuid, p_status text) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.shortage_requests;
begin
  select * into v from public.shortage_requests where id = p_request and company_id = app.current_company_id() for update;
  if not found then
    raise exception 'request_not_found' using errcode = 'no_data_found';
  end if;
  if not app.has_permission('inventory.issue') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_status = 'ordered' then
    update public.shortage_requests set status = 'ordered', ordered_at = now() where id = p_request and status = 'open';
  elsif p_status = 'resolved' then
    update public.shortage_requests set status = 'resolved', resolved_at = now(), resolved_by = auth.uid() where id = p_request;
    insert into public.readiness_jobs (task_id) values (v.task_id) on conflict do nothing;
    perform app.process_readiness_jobs();
  else
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- منع الإسناد لغير المؤهل + الخصم عند الإكمال + فك الحجز عند الإلغاء
-- ═══════════════════════════════════════════════════════════════════════════
create function app.missing_qualifications(p_version uuid, p_user uuid, p_company uuid) returns integer
language sql stable security definer set search_path = ''
as $fn$
  select count(*)::integer from public.template_requirements r
  where r.version_id = p_version and r.kind = 'person_qualification'
    and not exists (select 1 from public.person_documents d where d.user_id = p_user and d.company_id = p_company
                    and d.doc_type_id = r.doc_type_id and (d.expires_at is null or d.expires_at >= app.company_today(p_company)))
$fn$;

create function app.tasks_guard() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_today date := app.company_today(new.company_id);
  r record;
begin
  -- منع إسناد مهمة لشخص بلا وثيقة سارية مطلوبة
  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and new.status not in ('completed', 'cancelled')
     and app.missing_qualifications(new.template_version_id, new.assignee_id, new.company_id) > 0 then
    raise exception 'assignee_not_qualified' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    -- الإلغاء يفك الحجز ويغلق النقص
    if new.status = 'cancelled' then
      delete from public.reservations where task_id = new.id;
      update public.shortage_requests set status = 'resolved', resolved_at = now() where task_id = new.id and status <> 'resolved';
    end if;
    -- الإكمال يخصم المحجوز بنفس الدفعات (استهلاك مهمة في الدفتر)
    if new.status = 'completed' then
      -- لا ينزل رصيد تحت الصفر لو أُتلف جزء من المحجوز أثناء التنفيذ: نستهلك الموجود فقط
      for r in
        select x.batch_id, least(sum(x.qty), max(b.qty_on_hand)) as take
        from public.reservations x join public.batches b on b.id = x.batch_id
        where x.task_id = new.id group by x.batch_id order by x.batch_id
      loop
        if r.take > 0 then
          update public.batches set qty_on_hand = qty_on_hand - r.take where id = r.batch_id;
          insert into public.stock_movements (company_id, item_id, batch_id, warehouse_id, kind, qty, task_id, actor_id, note)
          select new.company_id, b.item_id, b.id, b.warehouse_id, 'consume', -r.take, new.id, auth.uid(), new.code
          from public.batches b where b.id = r.batch_id;
        end if;
      end loop;
      delete from public.reservations where task_id = new.id;
      perform app.refresh_inventory_alerts(i.item_id) from (select distinct item_id from public.task_requirements where task_id = new.id and kind = 'material') i;
    end if;
    -- المعدة تُحرَّر عند الانتهاء
    if new.status in ('completed', 'cancelled') then
      update public.task_requirements set asset_id = null where task_id = new.id and kind = 'asset' and not asset_pinned;
    end if;
  end if;
  return new;
end;
$fn$;
create trigger tasks_guard_ins before insert on public.tasks for each row execute function app.tasks_guard();
create trigger tasks_guard_upd after update on public.tasks for each row execute function app.tasks_guard();

-- البدء: مهمة المجموعة يلتقطها المنفذ أولاً (تُفحص مؤهلاته هو) ثم تُقيّم
create or replace function public.task_start(p_task uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.tasks := app.lock_task(p_task);
  v_now text;
begin
  if not app.is_task_doer(v) then
    raise exception 'not_assignee' using errcode = 'insufficient_privilege';
  end if;
  if v.assignee_id is null then
    update public.tasks set assignee_id = auth.uid() where id = p_task;
    perform app.task_event(v, 'assigned', null, null, 'picked_up');
  end if;
  v_now := app.apply_readiness(p_task);
  if v_now <> 'ready' then
    raise exception 'not_ready' using errcode = 'check_violation', hint = v_now;
  end if;
  perform app.check_transition('ready', 'in_progress', null, false);
  update public.tasks set status = 'in_progress', started_at = now() where id = p_task;
  perform app.task_event(v, 'transition', 'ready', 'in_progress');
end;
$fn$;

-- إنشاء المهمة: نسخ متطلبات المرحلة 6 أيضاً
create or replace function app.copy_extra_requirements() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  -- task_requirements تُنسخ في task_create؛ نكمل أعمدة المعدات والوثائق من القالب
  update public.task_requirements tr set
    asset_kind = r.asset_kind, asset_id = r.asset_id, asset_pinned = r.asset_id is not null, doc_type_id = r.doc_type_id
  from public.template_requirements r
  join public.tasks t on t.template_version_id = r.version_id
  where tr.id = new.id and t.id = new.task_id and r.version_id = t.template_version_id
    and r.kind = new.kind and r.position = new.position;
  return null;
end;
$fn$;
create trigger task_requirements_copy after insert on public.task_requirements
for each row execute function app.copy_extra_requirements();

-- ═══════════════════════════════════════════════════════════════════════════
-- تنبيهات الوثائق (30 يوماً) — التوصيل في المرحلة 8
-- ═══════════════════════════════════════════════════════════════════════════
create table public.document_alerts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  document_id uuid not null references public.person_documents on delete cascade,
  kind text not null check (kind in ('expiring', 'expired')),
  raised_at timestamptz not null default now(),
  cleared_at timestamptz
);
create unique index document_alerts_open on public.document_alerts (document_id, kind) where cleared_at is null;

create function app.scan_document_alerts() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  n integer;
begin
  update public.document_alerts a set cleared_at = now()
  from public.person_documents d
  where a.document_id = d.id and a.cleared_at is null
    and (d.expires_at is null or d.expires_at > app.company_today(d.company_id) + 30
         or (a.kind = 'expiring' and d.expires_at < app.company_today(d.company_id)));
  insert into public.document_alerts (company_id, document_id, kind)
  select d.company_id, d.id, case when d.expires_at < app.company_today(d.company_id) then 'expired' else 'expiring' end
  from public.person_documents d
  where d.expires_at is not null and d.expires_at <= app.company_today(d.company_id) + 30
  on conflict (document_id, kind) where cleared_at is null do nothing;
  get diagnostics n = row_count;
  -- الوثائق المنتهية تؤثر على مهام لم تبدأ
  insert into public.readiness_jobs (task_id)
  select distinct t.id from public.tasks t join public.task_requirements r on r.task_id = t.id and r.kind = 'person_qualification'
  where t.status in ('checking', 'blocked', 'ready')
  on conflict (task_id) do nothing;
  return n;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الأمان
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.document_types enable row level security;
alter table public.assets enable row level security;
alter table public.asset_reports enable row level security;
alter table public.reservations enable row level security;
alter table public.shortage_requests enable row level security;
alter table public.readiness_jobs enable row level security;
alter table public.document_alerts enable row level security;

create policy document_types_select on public.document_types for select to authenticated using (company_id = app.current_company_id());
create policy document_types_write on public.document_types for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('people.manage'))
  with check (company_id = app.current_company_id() and app.has_permission('people.manage'));

create policy assets_select on public.assets for select to authenticated using (company_id = app.current_company_id());
create policy assets_write on public.assets for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('inventory.manage'))
  with check (company_id = app.current_company_id() and app.has_permission('inventory.manage'));
-- حالة المعدة تتغير فقط بالبلاغات (لها سجل)
revoke update (condition, broken_note, calibration_due, last_clean_at) on public.assets from authenticated;
revoke update on public.assets from authenticated;
grant update (name, kind, site_id, code, active) on public.assets to authenticated;

create policy asset_reports_select on public.asset_reports for select to authenticated using (company_id = app.current_company_id());
create policy reservations_select on public.reservations for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('task.view'));
create policy shortage_requests_select on public.shortage_requests for select to authenticated
  using (company_id = app.current_company_id() and (app.has_permission('inventory.view') or app.has_permission('task.view')));
create policy document_alerts_select on public.document_alerts for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('people.manage'));

revoke insert, update, delete, truncate on public.asset_reports, public.reservations, public.shortage_requests,
  public.readiness_jobs, public.document_alerts from authenticated;
revoke all on public.readiness_jobs from authenticated;

-- تحديث وثائق الأشخاص بنوعها: لمن يدير الموظفين (السياسة القائمة)؛ نضمن العمود
grant update (doc_type_id) on public.person_documents to authenticated;

do $do$
declare f text;
begin
  foreach f in array array['inv_transfer', 'task_override', 'task_record_permit', 'task_swap_asset', 'asset_report', 'shortage_update']
  loop
    execute format('revoke execute on function public.%I from public, anon', f);
    execute format('grant execute on function public.%I to authenticated', f);
  end loop;
end $do$;

do $do$
declare t text;
begin
  foreach t in array array['document_types', 'assets']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function app.audit_row()', t, t);
  end loop;
end $do$;

-- البث اللحظي: الحلقة تمتلئ أمام الموظف لحظة صرف المستودع (RLS يُطبق على البث)
alter publication supabase_realtime add table public.tasks, public.task_requirements, public.shortage_requests;

-- المعالج كل 10 ثوانٍ، وفحص الوثائق يومياً
select cron.schedule('readiness-jobs', '10 seconds', 'select app.process_readiness_jobs()');
select cron.schedule('document-alerts-daily', '5 21 * * *', 'select app.scan_document_alerts()');

-- ═══════════════════════════════════════════════════════════════════════════
-- منشئ القوالب: حفظ ونسخ أعمدة المتطلبات الجديدة (المعدات، المؤهلات)
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.tpl_save_draft(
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
  insert into public.template_requirements (company_id, version_id, kind, item_id, qty_per_size, unit_id, label, predecessor_template_id,
                                            asset_kind, asset_id, doc_type_id, position)
  select v_company, p_version, r.e ->> 'kind', nullif(r.e ->> 'item_id', '')::uuid, (r.e ->> 'qty_per_size')::numeric,
         nullif(r.e ->> 'unit_id', '')::uuid, nullif(r.e -> 'label', 'null'), nullif(r.e ->> 'predecessor_template_id', '')::uuid,
         nullif(r.e ->> 'asset_kind', ''), nullif(r.e ->> 'asset_id', '')::uuid, nullif(r.e ->> 'doc_type_id', '')::uuid, (r.n - 1)::integer
  from jsonb_array_elements(p_requirements) with ordinality as r(e, n);
end;
$fn$;

create or replace function public.tpl_new_draft(p_template uuid) returns uuid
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
  insert into public.template_requirements (company_id, version_id, kind, item_id, qty_per_size, unit_id, label, predecessor_template_id,
                                            asset_kind, asset_id, doc_type_id, position)
  select v_company, v_draft, kind, item_id, qty_per_size, unit_id, label, predecessor_template_id, asset_kind, asset_id, doc_type_id, position
  from public.template_requirements where version_id = v_src.id;
  return v_draft;
end;
$fn$;

-- إعادة الإسناد تعيد فحص الجاهزية فوراً (مؤهلات المنفذ الجديد)
create or replace function public.task_reassign(p_task uuid, p_assignee uuid default null, p_role uuid default null, p_note text default null) returns void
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
  perform app.apply_readiness(p_task);
end;
$fn$;
