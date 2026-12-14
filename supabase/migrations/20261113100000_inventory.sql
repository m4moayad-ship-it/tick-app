-- ═══════════════════════════════════════════════════════════════════════════
-- المخزون (وحدة قابلة للإيقاف). البرومبت §7، ARCHITECTURE §4–5.
-- دفتر حركات إضافة فقط، رصيد لكل دفعة لا يقل عن صفر، الصرف بالأقرب انتهاءً (FEFO)،
-- كل عملية ذرية في دالة واحدة، ومفتاح عدم تكرار لكل عملية (العمل بدون إنترنت).
-- مرآة المنطق في packages/domain/src/inventory.ts
-- ═══════════════════════════════════════════════════════════════════════════

-- ── الوحدات: الأساس جرام/مل/حبة؛ وحدات التعبئة (كرتون، علبة...) تتحول فقط بمعامل خاص بالصنف ──
create table public.units (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  code text not null check (code ~ '^[a-z][a-z0-9_]{0,15}$'),
  name public.i18n_text not null,
  dimension text not null check (dimension in ('mass', 'volume', 'count', 'pack')),
  to_base numeric not null check (to_base > 0),
  created_at timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);

create table public.item_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  name public.i18n_text not null,
  -- أيقونة من مجموعة ثابتة في الواجهة
  icon text not null default 'consumables' check (icon in (
    'grains', 'meat', 'produce', 'spices', 'oils', 'dairy', 'bakery', 'drinks',
    'packaging', 'hygiene', 'parts', 'consumables')),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  unique (company_id, id)
);

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  site_id uuid not null,
  name public.i18n_text not null,
  -- مخزن يغذّي فحص الجاهزية مباشرة، أو مستودع رئيسي يُصرف منه
  feeds_readiness boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  name public.i18n_text not null,
  category_id uuid,
  -- وحدة الرصيد: كل الكميات في الدفعات والدفتر بهذه الوحدة
  unit_id uuid not null,
  sku text check (sku is null or length(sku) between 1 and 40),
  min_qty numeric not null default 0 check (min_qty >= 0),
  expiry_alert_days integer not null default 3 check (expiry_alert_days between 0 and 365),
  image_path text,
  custom jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, sku),
  foreign key (company_id, category_id) references public.item_categories (company_id, id) on delete set null (category_id),
  foreign key (company_id, unit_id) references public.units (company_id, id)
);

-- معامل التحويل الخاص بالصنف: 1 كرتون رز = 10 كغ
create table public.item_units (
  company_id uuid not null,
  item_id uuid not null,
  unit_id uuid not null,
  factor numeric not null check (factor > 0),
  primary key (item_id, unit_id),
  foreign key (company_id, item_id) references public.items (company_id, id) on delete cascade,
  foreign key (company_id, unit_id) references public.units (company_id, id) on delete cascade
);

-- الدفعة ورصيدها معاً (رصيد لكل دفعة، لا يقل عن صفر). لا تُكتب إلا عبر دوال المخزون.
create table public.batches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  item_id uuid not null,
  warehouse_id uuid not null,
  lot text check (lot is null or length(lot) <= 60),
  expires_on date,
  location text check (location is null or length(location) <= 60),
  received_at timestamptz not null default now(),
  qty_on_hand numeric not null default 0 check (qty_on_hand >= 0),
  unique (company_id, id),
  foreign key (company_id, item_id) references public.items (company_id, id),
  foreign key (company_id, warehouse_id) references public.warehouses (company_id, id)
);
create index batches_fefo_idx on public.batches (item_id, warehouse_id, expires_on) where qty_on_hand > 0;

-- دفتر الحركات: إضافة فقط. الكمية بإشارة (+ دخول، − خروج) وبوحدة رصيد الصنف.
create table public.stock_movements (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies,
  item_id uuid not null,
  batch_id uuid not null,
  warehouse_id uuid not null,
  kind text not null check (kind in ('receive', 'issue', 'damaged', 'adjust', 'consume')),
  qty numeric not null check (qty <> 0),
  -- ما أدخله المستخدم فعلاً (مثلاً 2 كرتون) للعرض والمراجعة
  entered_qty numeric,
  entered_unit_id uuid,
  reason text check (reason is null or length(reason) <= 40),
  note text check (note is null or length(note) <= 500),
  task_id uuid,
  actor_id uuid,
  at timestamptz not null default clock_timestamp(),
  foreign key (company_id, item_id) references public.items (company_id, id),
  foreign key (company_id, batch_id) references public.batches (company_id, id),
  foreign key (company_id, warehouse_id) references public.warehouses (company_id, id)
);
create index stock_movements_item_idx on public.stock_movements (company_id, item_id, id desc);

-- مفاتيح العمليات المنفذة: إعادة إرسال نفس العملية (صندوق صادر بدون إنترنت) ترجع نفس النتيجة ولا تتكرر
create table public.operation_keys (
  company_id uuid not null references public.companies on delete cascade,
  key uuid not null,
  op text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (company_id, key)
);

-- تنبيهات المخزون: مرة واحدة لكل حالة حتى تزول (البرومبت §8: "تنبيه الحد الأدنى مرة واحدة")
create table public.inventory_alerts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  item_id uuid not null,
  batch_id uuid,
  kind text not null check (kind in ('low_stock', 'near_expiry', 'expired')),
  raised_at timestamptz not null default now(),
  cleared_at timestamptz,
  check ((kind = 'low_stock') = (batch_id is null)),
  foreign key (company_id, item_id) references public.items (company_id, id) on delete cascade,
  foreign key (company_id, batch_id) references public.batches (company_id, id) on delete cascade
);
create unique index inventory_alerts_item_open on public.inventory_alerts (item_id, kind)
  where batch_id is null and cleared_at is null;
create unique index inventory_alerts_batch_open on public.inventory_alerts (batch_id, kind)
  where batch_id is not null and cleared_at is null;

-- ═══════════════════════════════════════════════════════════════════════════
-- أدوات مساعدة
-- ═══════════════════════════════════════════════════════════════════════════

-- تاريخ اليوم بتوقيت الشركة (الانتهاء بالأيام لا بالساعات)
create function app.company_today(p_company uuid) returns date
language sql stable security definer set search_path = ''
as $fn$
  select (now() at time zone coalesce((select c.timezone from public.companies c where c.id = p_company), 'Asia/Riyadh'))::date
$fn$;

create function app.module_enabled(p_company uuid, p_module text) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select coalesce((select (s.modules ->> p_module) is distinct from 'false' from public.company_settings s where s.company_id = p_company), true)
$fn$;

-- الشركة النشطة بعد التحقق من الصلاحية وتفعيل وحدة المخزون
create function app.inventory_guard(p_perm text) returns uuid
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
begin
  if v_company is null or not app.has_permission(p_perm) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not app.module_enabled(v_company, 'inventory') then
    raise exception 'module_disabled' using errcode = 'object_not_in_prerequisite_state';
  end if;
  return v_company;
end;
$fn$;

-- تحويل كمية بأي وحدة إلى وحدة رصيد الصنف؛ null إذا لا يوجد تحويل معروف
create function app.to_stock_qty(p_item uuid, p_unit uuid, p_qty numeric) returns numeric
language sql stable security definer set search_path = ''
as $fn$
  select case
    when p_unit is null or p_unit = i.unit_id then p_qty
    when iu.factor is not null then p_qty * iu.factor
    when u.dimension = s.dimension and u.dimension <> 'pack' then p_qty * u.to_base / s.to_base
  end
  from public.items i
  join public.units s on s.id = i.unit_id
  left join public.units u on u.id = p_unit and u.company_id = i.company_id
  left join public.item_units iu on iu.item_id = i.id and iu.unit_id = p_unit
  where i.id = p_item
$fn$;

create function app.stock_qty_or_fail(p_item uuid, p_unit uuid, p_qty numeric) returns numeric
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v numeric;
begin
  if p_qty is null or p_qty <= 0 then
    raise exception 'invalid_quantity' using errcode = 'check_violation';
  end if;
  v := app.to_stock_qty(p_item, p_unit, p_qty);
  if v is null then
    raise exception 'unit_not_convertible' using errcode = 'check_violation';
  end if;
  return round(v, 3);
end;
$fn$;

create function app.operation_result(p_company uuid, p_key uuid) returns jsonb
language sql stable security definer set search_path = ''
as $fn$
  select k.result from public.operation_keys k where k.company_id = p_company and k.key = p_key
$fn$;

-- يحدّث تنبيهات صنف واحد: يرفع الجديد مرة واحدة ويغلق ما زال سببه
create function app.refresh_inventory_alerts(p_item uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_item public.items;
  v_today date;
  v_on_hand numeric;
begin
  select * into v_item from public.items where id = p_item;
  if not found then
    return;
  end if;
  v_today := app.company_today(v_item.company_id);

  select coalesce(sum(b.qty_on_hand), 0) into v_on_hand
  from public.batches b
  where b.item_id = p_item and (b.expires_on is null or b.expires_on >= v_today);

  if v_item.active and v_on_hand < v_item.min_qty then
    insert into public.inventory_alerts (company_id, item_id, kind)
    values (v_item.company_id, p_item, 'low_stock')
    on conflict (item_id, kind) where batch_id is null and cleared_at is null do nothing;
  else
    update public.inventory_alerts set cleared_at = now()
    where item_id = p_item and kind = 'low_stock' and cleared_at is null;
  end if;

  -- تُغلق تنبيهات الدفعات التي نفدت أو تغيّرت حالتها
  update public.inventory_alerts a set cleared_at = now()
  from public.batches b
  where a.batch_id = b.id and a.item_id = p_item and a.cleared_at is null
    and (b.qty_on_hand = 0
         or (a.kind = 'near_expiry' and (b.expires_on is null or b.expires_on < v_today
                                         or b.expires_on > v_today + v_item.expiry_alert_days))
         or (a.kind = 'expired' and (b.expires_on is null or b.expires_on >= v_today)));

  insert into public.inventory_alerts (company_id, item_id, batch_id, kind)
  select v_item.company_id, p_item, b.id,
         case when b.expires_on < v_today then 'expired' else 'near_expiry' end
  from public.batches b
  where b.item_id = p_item and b.qty_on_hand > 0 and b.expires_on is not null
    and b.expires_on <= v_today + v_item.expiry_alert_days
  on conflict (batch_id, kind) where batch_id is not null and cleared_at is null do nothing;
end;
$fn$;

-- فحص يومي لكل الأصناف (الانتهاء يتغير بمرور الوقت لا بالحركات فقط)
create function app.scan_inventory_alerts() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_id uuid;
  n integer := 0;
begin
  for v_id in select i.id from public.items i order by i.id loop
    perform app.refresh_inventory_alerts(v_id);
    n := n + 1;
  end loop;
  return n;
end;
$fn$;

create function app.items_alert_trigger() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.refresh_inventory_alerts(new.id);
  return null;
end;
$fn$;
create trigger items_alerts after update of min_qty, expiry_alert_days, active on public.items
for each row execute function app.items_alert_trigger();

create function app.movement_insert(
  p_company uuid, p_item uuid, p_batch uuid, p_warehouse uuid, p_kind text, p_qty numeric,
  p_entered_qty numeric, p_entered_unit uuid, p_reason text, p_note text
) returns void
language sql security definer set search_path = ''
as $fn$
  insert into public.stock_movements
    (company_id, item_id, batch_id, warehouse_id, kind, qty, entered_qty, entered_unit_id, reason, note, actor_id)
  values
    (p_company, p_item, p_batch, p_warehouse, p_kind, p_qty, p_entered_qty, p_entered_unit, p_reason, nullif(trim(p_note), ''), auth.uid())
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- العمليات (كل واحدة ذرية: تنجح كلها أو لا شيء)
-- ═══════════════════════════════════════════════════════════════════════════

-- الاستلام: دفعة جديدة (أو نفس الدفعة إن تطابق الصنف والمستودع والانتهاء والرقم والموقع)
create function public.inv_receive(
  p_item uuid, p_warehouse uuid, p_qty numeric, p_unit uuid default null,
  p_expires_on date default null, p_location text default null, p_lot text default null,
  p_note text default null, p_key uuid default gen_random_uuid()
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.inventory_guard('inventory.manage');
  v_prev jsonb := app.operation_result(v_company, p_key);
  v_qty numeric;
  v_batch uuid;
  v_result jsonb;
begin
  if v_prev is not null then
    return v_prev;
  end if;
  perform 1 from public.items where id = p_item and company_id = v_company and active;
  if not found then
    raise exception 'item_not_found' using errcode = 'no_data_found';
  end if;
  perform 1 from public.warehouses where id = p_warehouse and company_id = v_company and active;
  if not found then
    raise exception 'warehouse_not_found' using errcode = 'no_data_found';
  end if;
  v_qty := app.stock_qty_or_fail(p_item, p_unit, p_qty);

  select b.id into v_batch from public.batches b
  where b.item_id = p_item and b.warehouse_id = p_warehouse
    and b.expires_on is not distinct from p_expires_on
    and b.lot is not distinct from nullif(trim(p_lot), '')
    and b.location is not distinct from nullif(trim(p_location), '')
  order by b.id
  limit 1
  for update;

  if v_batch is null then
    insert into public.batches (company_id, item_id, warehouse_id, lot, expires_on, location, qty_on_hand)
    values (v_company, p_item, p_warehouse, nullif(trim(p_lot), ''), p_expires_on, nullif(trim(p_location), ''), v_qty)
    returning id into v_batch;
  else
    update public.batches set qty_on_hand = qty_on_hand + v_qty where id = v_batch;
  end if;

  perform app.movement_insert(v_company, p_item, v_batch, p_warehouse, 'receive', v_qty, p_qty, p_unit, null, p_note);
  perform app.refresh_inventory_alerts(p_item);

  v_result := jsonb_build_object('batch_id', v_batch, 'qty', v_qty);
  insert into public.operation_keys (company_id, key, op, result) values (v_company, p_key, 'receive', v_result);
  return v_result;
end;
$fn$;

-- خطة الصرف بالأقرب انتهاءً (معاينة بدون تنفيذ): أي دفعات وكم من كل واحدة
create function public.inv_fefo_plan(
  p_item uuid, p_warehouse uuid, p_qty numeric, p_unit uuid default null
) returns table (batch_id uuid, take numeric, expires_on date, location text, available numeric)
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.inventory_guard('inventory.view');
  v_need numeric := app.stock_qty_or_fail(p_item, p_unit, p_qty);
  v_today date := app.company_today(v_company);
  r record;
begin
  for r in
    select b.id, b.qty_on_hand, b.expires_on, b.location
    from public.batches b
    where b.company_id = v_company and b.item_id = p_item and b.warehouse_id = p_warehouse
      and b.qty_on_hand > 0 and (b.expires_on is null or b.expires_on >= v_today)
    order by b.expires_on asc nulls last, b.received_at, b.id
  loop
    exit when v_need <= 0;
    batch_id := r.id;
    take := least(v_need, r.qty_on_hand);
    expires_on := r.expires_on;
    location := r.location;
    available := r.qty_on_hand;
    v_need := v_need - take;
    return next;
  end loop;
end;
$fn$;

-- الصرف: الأقرب انتهاءً أولاً من دفعات غير منتهية، الكل أو لا شيء
create function public.inv_issue(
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

  -- قفل الدفعات بترتيب ثابت (المعرّف) يمنع الجمود بين عمليتين متزامنتين
  perform 1 from public.batches b
  where b.company_id = v_company and b.item_id = p_item and b.warehouse_id = p_warehouse
    and (p_batch is null or b.id = p_batch)
  order by b.id
  for update;

  select coalesce(sum(b.qty_on_hand), 0) into v_available
  from public.batches b
  where b.company_id = v_company and b.item_id = p_item and b.warehouse_id = p_warehouse
    and (p_batch is null or b.id = p_batch)
    and (b.expires_on is null or b.expires_on >= v_today);

  if v_available < v_need then
    raise exception 'insufficient_stock' using errcode = 'check_violation', hint = v_available::text;
  end if;

  for r in
    select b.id, b.qty_on_hand
    from public.batches b
    where b.company_id = v_company and b.item_id = p_item and b.warehouse_id = p_warehouse
      and (p_batch is null or b.id = p_batch)
      and b.qty_on_hand > 0 and (b.expires_on is null or b.expires_on >= v_today)
    order by b.expires_on asc nulls last, b.received_at, b.id
  loop
    exit when v_need <= 0;
    v_take := least(v_need, r.qty_on_hand);
    update public.batches set qty_on_hand = qty_on_hand - v_take where id = r.id;
    perform app.movement_insert(v_company, p_item, r.id, p_warehouse, 'issue', -v_take,
      case when v_take = v_total then p_qty end, case when v_take = v_total then p_unit end, null, p_note);
    v_alloc := v_alloc || jsonb_build_object('batch_id', r.id, 'qty', v_take);
    v_need := v_need - v_take;
  end loop;

  perform app.refresh_inventory_alerts(p_item);
  v_result := jsonb_build_object('qty', v_total, 'allocations', v_alloc);
  insert into public.operation_keys (company_id, key, op, result) values (v_company, p_key, 'issue', v_result);
  return v_result;
end;
$fn$;

-- التالف: من دفعة محددة (المنتهي يُتلف من دفعته)، بسبب إلزامي
create function public.inv_damage(
  p_batch uuid, p_qty numeric, p_reason text, p_unit uuid default null,
  p_note text default null, p_key uuid default gen_random_uuid()
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.inventory_guard('inventory.issue');
  v_prev jsonb := app.operation_result(v_company, p_key);
  v_batch public.batches;
  v_qty numeric;
  v_result jsonb;
begin
  if v_prev is not null then
    return v_prev;
  end if;
  if p_reason is null or p_reason not in ('expired', 'spoiled', 'dropped', 'other') then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  select * into v_batch from public.batches where id = p_batch and company_id = v_company for update;
  if not found then
    raise exception 'batch_not_found' using errcode = 'no_data_found';
  end if;
  v_qty := app.stock_qty_or_fail(v_batch.item_id, p_unit, p_qty);
  if v_qty > v_batch.qty_on_hand then
    raise exception 'insufficient_stock' using errcode = 'check_violation', hint = v_batch.qty_on_hand::text;
  end if;

  update public.batches set qty_on_hand = qty_on_hand - v_qty where id = p_batch;
  perform app.movement_insert(v_company, v_batch.item_id, p_batch, v_batch.warehouse_id, 'damaged', -v_qty, p_qty, p_unit, p_reason, p_note);
  perform app.refresh_inventory_alerts(v_batch.item_id);

  v_result := jsonb_build_object('batch_id', p_batch, 'qty', v_qty);
  insert into public.operation_keys (company_id, key, op, result) values (v_company, p_key, 'damage', v_result);
  return v_result;
end;
$fn$;

-- التعديل بعد العدّ الفعلي: الفرق يُسجّل حركة، بسبب إلزامي
create function public.inv_adjust(
  p_batch uuid, p_counted numeric, p_reason text, p_note text default null,
  p_key uuid default gen_random_uuid()
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.inventory_guard('inventory.manage');
  v_prev jsonb := app.operation_result(v_company, p_key);
  v_batch public.batches;
  v_delta numeric;
  v_result jsonb;
begin
  if v_prev is not null then
    return v_prev;
  end if;
  if p_counted is null or p_counted < 0 then
    raise exception 'invalid_quantity' using errcode = 'check_violation';
  end if;
  if p_reason is null or p_reason not in ('count', 'found', 'lost', 'correction') then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  select * into v_batch from public.batches where id = p_batch and company_id = v_company for update;
  if not found then
    raise exception 'batch_not_found' using errcode = 'no_data_found';
  end if;
  v_delta := round(p_counted, 3) - v_batch.qty_on_hand;
  if v_delta <> 0 then
    update public.batches set qty_on_hand = round(p_counted, 3) where id = p_batch;
    perform app.movement_insert(v_company, v_batch.item_id, p_batch, v_batch.warehouse_id, 'adjust', v_delta, p_counted, null, p_reason, p_note);
    perform app.refresh_inventory_alerts(v_batch.item_id);
  end if;

  v_result := jsonb_build_object('batch_id', p_batch, 'delta', v_delta);
  insert into public.operation_keys (company_id, key, op, result) values (v_company, p_key, 'adjust', v_result);
  return v_result;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- عرض الرصيد لكل صنف (يحترم RLS لأنه security_invoker)
-- ═══════════════════════════════════════════════════════════════════════════
create view public.item_stock with (security_invoker = true) as
select
  i.id as item_id,
  i.company_id,
  coalesce(sum(b.qty_on_hand) filter (where b.expires_on is null or b.expires_on >= app.company_today(i.company_id)), 0) as on_hand,
  coalesce(sum(b.qty_on_hand) filter (where b.expires_on < app.company_today(i.company_id)), 0) as expired_qty,
  min(b.expires_on) filter (where b.qty_on_hand > 0 and b.expires_on >= app.company_today(i.company_id)) as next_expiry,
  count(b.id) filter (where b.qty_on_hand > 0) as batch_count,
  bool_or(b.qty_on_hand > 0 and b.expires_on >= app.company_today(i.company_id)
          and b.expires_on <= app.company_today(i.company_id) + i.expiry_alert_days) as near_expiry,
  bool_or(b.qty_on_hand > 0 and b.expires_on < app.company_today(i.company_id)) as has_expired
from public.items i
left join public.batches b on b.item_id = i.id
group by i.id;

-- ═══════════════════════════════════════════════════════════════════════════
-- الأمان
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.units enable row level security;
alter table public.item_categories enable row level security;
alter table public.warehouses enable row level security;
alter table public.items enable row level security;
alter table public.item_units enable row level security;
alter table public.batches enable row level security;
alter table public.stock_movements enable row level security;
alter table public.operation_keys enable row level security;
alter table public.inventory_alerts enable row level security;

-- الأصناف والوحدات والتصنيفات والمستودعات: يقرؤها كل أعضاء الشركة (المهام تعرض أسماء المواد)، ويديرها inventory.manage
do $do$
declare t text;
begin
  foreach t in array array['units', 'item_categories', 'warehouses', 'items', 'item_units']
  loop
    execute format($f$
      create policy %1$I_select on public.%1$I for select to authenticated
        using (company_id = app.current_company_id());
      create policy %1$I_write on public.%1$I for all to authenticated
        using (company_id = app.current_company_id() and app.has_permission('inventory.manage'))
        with check (company_id = app.current_company_id() and app.has_permission('inventory.manage'));
    $f$, t);
  end loop;
end $do$;

-- الأرصدة والدفتر والتنبيهات: قراءة بـ inventory.view، والكتابة عبر الدوال فقط
create policy batches_select on public.batches for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('inventory.view'));
create policy stock_movements_select on public.stock_movements for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('inventory.view'));
create policy inventory_alerts_select on public.inventory_alerts for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('inventory.view'));
-- مفاتيح العمليات داخلية للدوال فقط (RLS مفعّل بدون سياسة = لا وصول)

revoke insert, update, delete, truncate on public.batches, public.stock_movements, public.inventory_alerts,
  public.operation_keys from authenticated;
revoke all on public.operation_keys from authenticated;
revoke truncate on public.stock_movements from service_role;

-- الدفتر لا يُعدّل ولا يُحذف، حتى من مدير قاعدة البيانات
create function app.stock_movements_immutable() returns trigger
language plpgsql set search_path = ''
as $fn$
begin
  raise exception 'stock_movements is append-only' using errcode = 'insufficient_privilege';
end;
$fn$;
create trigger stock_movements_no_update before update or delete on public.stock_movements
for each row execute function app.stock_movements_immutable();
create trigger stock_movements_no_truncate before truncate on public.stock_movements
for each statement execute function app.stock_movements_immutable();

-- الدوال: للمستخدمين المسجلين فقط (والصلاحية تُفحص داخلها)
revoke execute on function public.inv_receive, public.inv_issue, public.inv_damage, public.inv_adjust,
  public.inv_fefo_plan from public, anon;
grant execute on function public.inv_receive, public.inv_issue, public.inv_damage, public.inv_adjust,
  public.inv_fefo_plan to authenticated;
grant select on public.item_stock to authenticated;

-- سجل التدقيق لتغييرات الإعداد (الحركات نفسها دفتر مستقل بالفاعل والوقت)
do $do$
declare t text;
begin
  foreach t in array array['units', 'item_categories', 'warehouses', 'items', 'item_units']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function app.audit_row()', t, t);
  end loop;
end $do$;

-- قيم الحقول المخصصة للأصناف
create or replace function app.check_custom_values() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_entity text := case tg_table_name when 'memberships' then 'person' when 'sites' then 'site' when 'items' then 'item' end;
  v_errors text[];
begin
  if tg_op = 'UPDATE' and new.custom is not distinct from old.custom then
    return new;
  end if;
  v_errors := app.custom_values_errors(new.company_id, v_entity, new.custom);
  if cardinality(v_errors) > 0 then
    raise exception 'invalid custom fields: %', array_to_string(v_errors, ', ')
      using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;
create trigger items_custom_check before insert or update of custom on public.items
for each row execute function app.check_custom_values();

-- صور الأصناف في مخزن الشركة: {company}/items/... لمن يدير المخزون
create policy item_images_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'company-assets'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and (storage.foldername(name))[2] = 'items'
    and app.has_permission('inventory.manage')
  );
create policy item_images_update on storage.objects for update to authenticated
  using (
    bucket_id = 'company-assets'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and (storage.foldername(name))[2] = 'items'
    and app.has_permission('inventory.manage')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- الوحدات الافتراضية لكل شركة (جديدة وموجودة)
-- ═══════════════════════════════════════════════════════════════════════════
create function app.provision_units(p_company uuid) returns void
language sql security definer set search_path = ''
as $fn$
  insert into public.units (company_id, code, name, dimension, to_base)
  select p_company, u.code, u.name, u.dimension, u.to_base
  from (values
    ('g', '{"ar": "غ", "en": "g"}'::jsonb, 'mass', 1::numeric),
    ('kg', '{"ar": "كغ", "en": "kg"}', 'mass', 1000),
    ('ml', '{"ar": "مل", "en": "ml"}', 'volume', 1),
    ('l', '{"ar": "لتر", "en": "L"}', 'volume', 1000),
    ('pcs', '{"ar": "حبة", "en": "pcs"}', 'count', 1),
    ('box', '{"ar": "كرتون", "en": "box"}', 'pack', 1),
    ('can', '{"ar": "علبة", "en": "can"}', 'pack', 1),
    ('tray', '{"ar": "صينية", "en": "tray"}', 'pack', 1),
    ('set', '{"ar": "طقم", "en": "set"}', 'pack', 1)
  ) as u(code, name, dimension, to_base)
  on conflict (company_id, code) do nothing
$fn$;

create function app.provision_units_trigger() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.provision_units(new.id);
  return null;
end;
$fn$;
create trigger companies_provision_units after insert on public.companies
for each row execute function app.provision_units_trigger();

select app.provision_units(c.id) from public.companies c;

-- فحص يومي لتنبيهات الانتهاء (منتصف الليل بتوقيت السعودية = 21:00 UTC)
create extension if not exists pg_cron;
select cron.schedule('inventory-alerts-daily', '0 21 * * *', 'select app.scan_inventory_alerts()');
