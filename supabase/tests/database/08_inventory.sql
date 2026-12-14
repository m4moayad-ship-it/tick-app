-- المخزون: التحويل، FEFO، الكل أو لا شيء، الدفتر إضافة فقط، عدم التكرار، التنبيهات مرة واحدة، العزل.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

create temp table ctx as
select a.company_id as co, a.site_id as site, b.company_id as co_b, b.site_id as site_b,
       tests.create_user('مالك', '+966500000081') as owner_u,
       tests.create_user('أمين', '+966500000082') as keeper_u,
       tests.create_user('موظف', '+966500000083') as worker_u,
       tests.create_user('مالك ب', '+966500000084') as owner_b
from tests.create_company('شركة المخزون') a, tests.create_company('شركة أخرى') b;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(keeper_u, co, site, 'warehouse_keeper') from ctx;
select tests.add_member(worker_u, co, site, 'worker') from ctx;
select tests.add_member(owner_b, co_b, site_b, 'owner') from ctx;

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- ── الإعداد بصلاحية الإدارة ─────────────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
select is((select count(*)::int from public.units where company_id = (select co from ctx)), 9, 'every company gets the default units');

insert into ids select 'kg', id from public.units where company_id = (select co from ctx) and code = 'kg';
insert into ids select 'g', id from public.units where company_id = (select co from ctx) and code = 'g';
insert into ids select 'box', id from public.units where company_id = (select co from ctx) and code = 'box';
insert into ids select 'pcs', id from public.units where company_id = (select co from ctx) and code = 'pcs';

select lives_ok(
  $$ insert into public.warehouses (company_id, site_id, name) select co, site, '{"ar": "مخزن"}' from ctx $$,
  'a manager can create a warehouse'
);
insert into ids select 'wh', id from public.warehouses where company_id = (select co from ctx);
select lives_ok(
  $$ insert into public.items (company_id, name, unit_id, min_qty, expiry_alert_days)
     select co, '{"ar": "رز", "en": "Rice"}', (select v from ids where k = 'kg'), 40, 3 from ctx $$,
  'a manager can create an item'
);
insert into ids select 'rice', id from public.items where company_id = (select co from ctx);
insert into public.item_units (company_id, item_id, unit_id, factor)
select co, (select v from ids where k = 'rice'), (select v from ids where k = 'box'), 10 from ctx;

-- ── الاستلام والتحويل ──────────────────────────────────────────────────────
select lives_ok(
  $$ select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 30,
       (select v from ids where k = 'kg'), current_date + 10, 'R-1') $$,
  'receive 30 kg'
);
select is(
  (public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 2,
     (select v from ids where k = 'box'), current_date + 3, 'R-2') ->> 'qty')::numeric,
  20::numeric, '2 boxes convert to 20 kg with the item factor'
);
select is(
  (public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 500,
     (select v from ids where k = 'g'), current_date + 10, 'R-1') ->> 'qty')::numeric,
  0.5::numeric, '500 g converts to 0.5 kg (same dimension)'
);
select is(
  (select count(*)::int from public.batches where item_id = (select v from ids where k = 'rice')),
  2, 'a receipt matching an existing batch adds to it instead of a new batch'
);
select throws_ok(
  $$ select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 3, (select v from ids where k = 'pcs')) $$,
  '23514', 'unit_not_convertible', 'pieces cannot become kilograms without a defined factor'
);
select throws_ok(
  $$ select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 0) $$,
  '23514', 'invalid_quantity', 'zero quantity is rejected'
);
select is((select on_hand from public.item_stock where item_id = (select v from ids where k = 'rice')), 50.5::numeric, 'on hand is 50.5 kg');

-- منتهية الصلاحية تُستلم (لتُتلف) لكن لا تُصرف
select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 100, null, current_date - 1, 'OLD');

-- ── الصرف بالأقرب انتهاءً ──────────────────────────────────────────────────
select is(
  (select array_agg(take order by expires_on) from public.inv_fefo_plan((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 25)),
  array[20, 5]::numeric[], 'the FEFO plan takes the nearest expiry first and skips expired stock'
);
select is(
  jsonb_array_length(public.inv_issue((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 25, null, null, null,
    'a0000000-0000-4000-8000-000000000001') -> 'allocations'),
  2, 'issuing 25 kg draws from two batches'
);
select is(
  (select qty_on_hand from public.batches where item_id = (select v from ids where k = 'rice') and expires_on = current_date + 3),
  0::numeric, 'the nearest-expiry batch is emptied first'
);
select is(
  public.inv_issue((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 25, null, null, null,
    'a0000000-0000-4000-8000-000000000001') -> 'qty',
  '25'::jsonb, 'resending the same operation returns the same result'
);
select is((select on_hand from public.item_stock where item_id = (select v from ids where k = 'rice')), 25.5::numeric, 'and does not issue twice');

select throws_ok(
  $$ select public.inv_issue((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 26) $$,
  '23514', 'insufficient_stock', 'issuing more than the unexpired stock fails'
);
select is((select on_hand from public.item_stock where item_id = (select v from ids where k = 'rice')), 25.5::numeric, 'a failed issue changes nothing (all or nothing)');

-- ── التنبيهات مرة واحدة ────────────────────────────────────────────────────
select is(
  (select count(*)::int from public.inventory_alerts where item_id = (select v from ids where k = 'rice') and kind = 'low_stock' and cleared_at is null),
  1, 'dropping below the minimum raises one low-stock alert'
);
select public.inv_issue((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 1);
select is(
  (select count(*)::int from public.inventory_alerts where item_id = (select v from ids where k = 'rice') and kind = 'low_stock' and cleared_at is null),
  1, 'further issues do not repeat the alert'
);
select is(
  (select count(*)::int from public.inventory_alerts where item_id = (select v from ids where k = 'rice') and kind = 'expired' and cleared_at is null),
  1, 'an expired batch in stock raises an expired alert'
);
select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 30, null, current_date + 2, 'R-3');
select is(
  (select count(*)::int from public.inventory_alerts where item_id = (select v from ids where k = 'rice') and kind = 'low_stock' and cleared_at is null),
  0, 'restocking above the minimum clears the low-stock alert'
);
select is(
  (select count(*)::int from public.inventory_alerts where item_id = (select v from ids where k = 'rice') and kind = 'near_expiry' and cleared_at is null),
  1, 'a batch expiring within the alert window raises a near-expiry alert'
);

-- ── التالف والتعديل ────────────────────────────────────────────────────────
insert into ids select 'old', id from public.batches where item_id = (select v from ids where k = 'rice') and lot is null and location = 'OLD';
select throws_ok(
  $$ select public.inv_damage((select v from ids where k = 'old'), 10, null) $$,
  '23514', 'reason_required', 'damage needs a reason'
);
select lives_ok(
  $$ select public.inv_damage((select v from ids where k = 'old'), 100, 'expired') $$,
  'expired stock is written off as damaged'
);
select is(
  (select count(*)::int from public.inventory_alerts where batch_id = (select v from ids where k = 'old') and cleared_at is null),
  0, 'writing off the expired batch clears its alert'
);
select is(
  (public.inv_adjust((select id from public.batches where item_id = (select v from ids where k = 'rice') and expires_on = current_date + 10), 20, 'count') ->> 'delta')::numeric,
  -4.5::numeric, 'a stock count records the difference'
);

-- ── الدفتر إضافة فقط، والكتابة عبر الدوال فقط ───────────────────────────────
select is(
  (select sum(qty) from public.stock_movements where item_id = (select v from ids where k = 'rice')),
  (select sum(qty_on_hand) from public.batches where item_id = (select v from ids where k = 'rice')),
  'the ledger always sums to the balances'
);
select throws_ok(
  $$ update public.batches set qty_on_hand = 999 where item_id = (select v from ids where k = 'rice') $$,
  '42501', null, 'balances cannot be edited directly'
);
select throws_ok(
  $$ insert into public.stock_movements (company_id, item_id, batch_id, warehouse_id, kind, qty)
     select co, (select v from ids where k = 'rice'), (select v from ids where k = 'old'), (select v from ids where k = 'wh'), 'receive', 5 from ctx $$,
  '42501', null, 'the ledger cannot be written directly'
);
select tests.act_as_admin();
select throws_ok(
  $$ delete from public.stock_movements where item_id = (select v from ids where k = 'rice') $$,
  '42501', 'stock_movements is append-only', 'nobody can delete ledger rows, not even the database owner'
);

-- ── الصلاحيات والوحدة والعزل ───────────────────────────────────────────────
select tests.act_as(worker_u, co) from ctx;
select throws_ok(
  $$ select public.inv_issue((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 1) $$,
  '42501', null, 'a worker cannot issue stock'
);
select throws_ok(
  $$ insert into public.items (company_id, name, unit_id) select co, '{"ar": "س"}', (select v from ids where k = 'kg') from ctx $$,
  '42501', null, 'a worker cannot create items'
);
select tests.act_as(keeper_u, co) from ctx;
select lives_ok(
  $$ select public.inv_issue((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 1) $$,
  'the warehouse keeper can issue'
);

select tests.act_as_admin();
update public.company_settings set modules = modules || '{"inventory": false}' where company_id = (select co from ctx);
select tests.act_as(keeper_u, co) from ctx;
select throws_ok(
  $$ select public.inv_issue((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 1) $$,
  '55000', 'module_disabled', 'a company that turned the module off cannot use it'
);

select tests.act_as(owner_b, co_b) from ctx;
select is((select count(*)::int from public.batches where item_id = (select v from ids where k = 'rice')), 0, 'another company sees none of the batches');
select throws_ok(
  $$ select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 5) $$,
  'P0002', 'item_not_found', 'another company cannot receive into this item'
);

select * from finish();
rollback;
