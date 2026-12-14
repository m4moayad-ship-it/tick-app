// يولّد supabase/seed/demo_inventory.sql من بيانات العرض نفسها (apps/web/demo)،
// فتعرض شركتا العرض في القاعدة نفس الأصناف والدفعات التي يعرضها النموذج التفاعلي.
// التواريخ نسبية (current_date + N) فتبقى قريبة الانتهاء بعد كل إعادة ضبط.
// التشغيل: pnpm db:seed:inventory
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// ملفات العرض تستورد './time' بدون امتداد؛ نضيف .ts (Node 24 يزيل الأنواع بنفسه)
register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('.') && !/\\.[cm]?[jt]s$/.test(spec)) {
    try { return await next(spec + '.ts', ctx); } catch {}
  }
  return next(spec, ctx);
}`),
  pathToFileURL('./'),
);

const { createCatering } = await import(
  pathToFileURL(join(root, 'apps/web/demo/catering.ts')).href
);
const { createFieldOps } = await import(
  pathToFileURL(join(root, 'apps/web/demo/field-ops.ts')).href
);

const COMPANIES = [
  {
    id: '11111111-0000-4000-8000-000000000001',
    data: createCatering(),
    sites: {
      'site-kitchen': '22222222-0000-4000-8000-000000000001',
      'site-mina-12': '22222222-0000-4000-8000-000000000002',
      'site-mina-27': '22222222-0000-4000-8000-000000000003',
    },
  },
  {
    id: '11111111-0000-4000-8000-000000000002',
    data: createFieldOps(),
    sites: {
      'site-station': '22222222-0000-4000-8000-000000000004',
      'site-depot': '22222222-0000-4000-8000-000000000005',
    },
  },
];

const CATEGORY_NAMES = {
  grains: ['الحبوب', 'Grains'],
  meat: ['اللحوم', 'Meat'],
  produce: ['الخضار والفواكه', 'Produce'],
  spices: ['البهارات', 'Spices'],
  oils: ['الزيوت', 'Oils'],
  dairy: ['الألبان', 'Dairy'],
  bakery: ['المخبوزات', 'Bakery'],
  drinks: ['المشروبات', 'Drinks'],
  packaging: ['التغليف', 'Packaging'],
  hygiene: ['النظافة', 'Hygiene'],
  parts: ['قطع الغيار', 'Spare parts'],
  consumables: ['المستهلكات', 'Consumables'],
};

/** معرّف ثابت من نص (نفس الناتج في كل توليد) بصيغة UUID. */
function uuid(...parts) {
  const h = createHash('sha256').update(parts.join(':')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const json = (o) => q(JSON.stringify(o));
const now = Date.now();
const days = (iso) => Math.round((new Date(iso).getTime() - now) / 86_400_000);

const out = [
  '-- مولّد تلقائياً بـ scripts/gen-demo-inventory.mjs من apps/web/demo — لا تعدّله يدوياً.',
  '-- مخزون شركتي العرض: نفس أصناف النموذج التفاعلي ودفعاته، بتواريخ نسبية لليوم.',
  '',
];

for (const co of COMPANIES) {
  const { data } = co;
  const cats = [...new Set(data.items.map((i) => i.category))];
  out.push(`-- ── ${data.name.en} ──`);
  out.push('insert into public.item_categories (id, company_id, name, icon, sort) values');
  out.push(
    cats
      .map(
        (c, i) =>
          `  (${q(uuid(co.id, 'cat', c))}, ${q(co.id)}, ${json({ ar: CATEGORY_NAMES[c][0], en: CATEGORY_NAMES[c][1] })}, ${q(c)}, ${i})`,
      )
      .join(',\n') + ';',
  );
  out.push('insert into public.warehouses (id, company_id, site_id, name, feeds_readiness) values');
  out.push(
    data.warehouses
      .map(
        (w) =>
          `  (${q(uuid(co.id, 'wh', w.id))}, ${q(co.id)}, ${q(co.sites[w.siteId])}, ${json(w.name)}, ${w.feedsReadiness})`,
      )
      .join(',\n') + ';',
  );
  out.push('insert into public.items (id, company_id, name, category_id, unit_id, min_qty) values');
  out.push(
    data.items
      .map(
        (i) =>
          `  (${q(uuid(co.id, 'item', i.id))}, ${q(co.id)}, ${json(i.name)}, ${q(uuid(co.id, 'cat', i.category))}, ` +
          `(select id from public.units where company_id = ${q(co.id)} and code = ${q(i.unit)}), ${i.minQty})`,
      )
      .join(',\n') + ';',
  );
  const batches = data.items.flatMap((i) => i.batches.map((b, n) => ({ ...b, item: i.id, n })));
  out.push(
    'insert into public.batches (id, company_id, item_id, warehouse_id, expires_on, location, qty_on_hand, received_at) values',
  );
  out.push(
    batches
      .map(
        (b) =>
          `  (${q(uuid(co.id, 'batch', b.id))}, ${q(co.id)}, ${q(uuid(co.id, 'item', b.item))}, ${q(uuid(co.id, 'wh', b.warehouseId))}, ` +
          `${b.expiresAt ? `current_date + ${days(b.expiresAt)}` : 'null'}, ${q(b.location)}, ${b.qty}, now() - interval '${10 + b.n} days')`,
      )
      .join(',\n') + ';',
  );
  // الدفتر يطابق الأرصدة دائماً: كل رصيد افتتاحي له حركة استلام
  out.push(
    'insert into public.stock_movements (company_id, item_id, batch_id, warehouse_id, kind, qty, note, at)',
  );
  out.push(
    `select company_id, item_id, id, warehouse_id, 'receive', qty_on_hand, 'رصيد افتتاحي', received_at from public.batches where company_id = ${q(co.id)} and qty_on_hand > 0;`,
  );
  out.push('');
}
out.push('select app.scan_inventory_alerts();');
out.push('');

// المخزون جزء من app.demo_reseed() (يُكتب مع المهام في supabase/seed/demo.sql)

// ═══════════════════════════════════════════════════════════════════════════
// القوالب والمهام: عبر نفس دوال القاعدة التي يستخدمها التطبيق، بحساب مدير العرض ثم المالك،
// فكل قالب ومهمة تمر بنفس القواعد (النشر، النسخ، الجاهزية). الحالات المتقدمة (بدأت، أُرسلت، اكتملت)
// تُضبط بعدها كتاريخ سابق لأن العرض يحتاج مهاماً في كل مرحلة.
// ═══════════════════════════════════════════════════════════════════════════
const PEOPLE = {
  '11111111-0000-4000-8000-000000000001': { manager: 'p-manager', owner: 'p-owner' },
  '11111111-0000-4000-8000-000000000002': { manager: 'f-manager', owner: 'f-owner' },
};
// ── الجدولة في العرض: المواسم بالهجري تُحسب بتقويم أم القرى من نفس دوال الدومين ──
const { hijriRange, occurrenceDays } = await import(
  pathToFileURL(join(root, 'packages/domain/src/schedule.ts')).href
);
const riyadhToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(
  new Date(),
);
const t2 = (ar, en, extra = {}) => ({ ar, en, ...extra });
const hijri = (year, month, from, to) => {
  const r = hijriRange(year, month, from, to);
  if (!r) throw new Error(`no hijri range ${year}/${month}`);
  return { from: r.startsOn, to: r.endsOn, hijri: { year, month, from: from ?? 1, to: to ?? 0 } };
};
const SCHEDULING = {
  '11111111-0000-4000-8000-000000000001': {
    shifts: [
      {
        id: 'morning',
        site: 'site-kitchen',
        name: t2('الصباحية', 'Morning'),
        starts: '05:00',
        ends: '13:00',
        days: [0, 1, 2, 3, 4, 5, 6],
        members: ['p-rafiq', 'p-rahim', 'p-agus'],
      },
      {
        id: 'evening',
        site: 'site-kitchen',
        name: t2('المسائية', 'Evening'),
        starts: '13:00',
        ends: '23:59',
        days: [0, 1, 2, 3, 4, 6],
        members: ['p-rahim', 'p-agus'],
      },
    ],
    calendars: [
      {
        id: 'ramadan',
        kind: 'season',
        name: t2('رمضان', 'Ramadan'),
        periods: [1448, 1449].map((y) => ({
          name: t2(`رمضان ${y}`, `Ramadan ${y}`),
          action: 'retime',
          times: ['13:00'],
          ...hijri(y, 9),
        })),
      },
      {
        id: 'hajj',
        kind: 'season',
        name: t2('موسم الحج', 'Hajj season'),
        periods: [
          ...[1448, 1449].map((y) => ({
            name: t2(`الحج ${y}: الحجم ×1.5`, `Hajj ${y}: size ×1.5`),
            action: 'resize',
            factor: 1.5,
            ...hijri(y, 12, 8, 13),
          })),
          ...[1448, 1449].map((y) => ({
            name: t2(`يوم عرفة ${y}`, `Day of Arafah ${y}`),
            action: 'skip',
            ...hijri(y, 12, 9, 9),
          })),
        ],
      },
      {
        id: 'maintenance',
        kind: 'maintenance',
        name: t2('صيانة المطبخ', 'Kitchen maintenance'),
        periods: [
          {
            name: t2('صيانة المداخن الدورية', 'Routine hood maintenance'),
            action: 'skip',
            from: 3,
            to: 3,
            window: ['22:00', '23:59'],
          },
        ],
      },
    ],
    schedules: [
      {
        site: 'site-kitchen',
        template: 'tpl-opening',
        title: t2('افتتاح المطبخ', 'Kitchen opening'),
        rrule: 'FREQ=WEEKLY;BYDAY=SU,MO,TU,WE,TH,SA',
        times: ['06:00'],
        assignment: 'shift',
        shift: 'morning',
        calendars: ['ramadan'],
      },
      {
        site: 'site-kitchen',
        template: 'tpl-kabsa',
        title: t2('كبسة غداء المخيمات', 'Camp lunch kabsa'),
        rrule: 'FREQ=DAILY',
        times: ['11:30'],
        size: 1000,
        assignment: 'rotation',
        shift: 'morning',
        calendars: ['hajj'],
        priority: 'high',
      },
      {
        site: 'site-kitchen',
        template: 'tpl-closing',
        title: t2('إغلاق وتنظيف', 'Closing and cleaning'),
        rrule: 'FREQ=WEEKLY;BYDAY=SU,MO,TU,WE,TH,SA',
        times: ['23:00'],
        assignment: 'group',
        role: 'worker',
        calendars: ['maintenance'],
      },
      {
        site: 'site-kitchen',
        template: 'tpl-breakfast',
        title: t2('إفطار مخيم 27', 'Camp 27 breakfast'),
        rrule: 'FREQ=DAILY',
        times: ['04:30'],
        size: 600,
        assignment: 'person',
        assignee: 'p-agus',
        paused: true,
      },
    ],
  },
  '11111111-0000-4000-8000-000000000002': {
    shifts: [
      {
        id: 'dawn',
        site: 'site-station',
        name: t2('الفجرية', 'Dawn'),
        starts: '04:00',
        ends: '12:00',
        days: [0, 1, 2, 3, 4, 5, 6],
        members: ['f-hasan', 'f-omar'],
      },
    ],
    calendars: [
      {
        id: 'maintenance',
        kind: 'maintenance',
        name: t2('نافذة الصيانة الشهرية', 'Monthly maintenance window'),
        periods: occurrenceDays('FREQ=MONTHLY;BYDAY=1FR', riyadhToday, riyadhToday, 100).map(
          (d) => ({
            name: t2('إغلاق المسار لأعمال الصيانة', 'Track closed for maintenance'),
            action: 'skip',
            from: d,
            to: d,
            window: ['01:00', '06:00'],
          }),
        ),
      },
    ],
    schedules: [
      {
        site: 'site-station',
        template: 'tpl-platform-prep',
        title: t2('تحضير المنصات قبل التشغيل', 'Platform prep before service'),
        rrule: 'FREQ=DAILY',
        times: ['04:45'],
        assignment: 'shift',
        shift: 'dawn',
        calendars: ['maintenance'],
      },
    ],
  },
};

// ── سجل العرض للتقارير ──
// مهام منجزة لكل يوم من الأسابيع الأربعة الماضية بحتمية (hashtext لا random): البدء في الوقت يتحسن من ~45% إلى ~80%،
// توقفات بأسبابها، نقص يُحل قبل الموعد، تجاوزات، قراءات خارج النطاق (تحت الحد الأدنى أو فوق الأعلى)، واستهلاك وتالف في الدفتر (موازَن باستلام فلا يتغير الرصيد).
const HISTORY = {
  '11111111-0000-4000-8000-000000000001': {
    site: 'site-kitchen',
    reasons: ['material', 'material', 'asset', 'site_check'],
  },
  '11111111-0000-4000-8000-000000000002': {
    site: 'site-station',
    reasons: ['permit', 'asset', 'person_qualification', 'material'],
  },
};

function historySql(co, site, h) {
  return `alter table public.task_events disable trigger task_events_to_chat;
do $hist$
<<hist>>
declare
  v_co uuid := ${q(co)};
  v_site uuid := ${q(site)};
  v_tz text := app.company_tz(${q(co)});
  v_today date := app.company_today(${q(co)});
  v_reasons text[] := array[${h.reasons.map(q).join(', ')}];
  v_ovr text[] := array['substitute', 'small', 'emergency'];
  v_dmg text[] := array['expired', 'spoiled', 'dropped'];
  v_workers uuid[];
  v_super uuid;
  v_items uuid[];
  r record;
  d integer;
  n integer;
  h integer;
  v_thr integer;
  v_late integer;
  v_due timestamptz;
  v_start timestamptz;
  v_task uuid;
  v_code integer;
  v_item uuid;
  v_req uuid;
  v_reason text;
  v_b timestamptz;
  v_batch uuid;
  v_wh uuid;
  v_q numeric;
  v_step record;
begin
  select array_agg(m.user_id order by m.created_at) into v_workers
  from public.memberships m join public.roles ro on ro.id = m.role_id
  where m.company_id = v_co and m.active and ro.key = 'worker';
  select m.user_id into v_super from public.memberships m join public.roles ro on ro.id = m.role_id
  where m.company_id = v_co and m.active and ro.key in ('supervisor', 'branch_manager') order by ro.key desc limit 1;
  select array_agg(i.id order by i.created_at) into v_items from public.items i
  where i.company_id = v_co and exists (select 1 from public.batches b join public.warehouses w on w.id = b.warehouse_id
                                        where b.item_id = i.id and w.site_id = v_site);
  exit hist when v_workers is null;

  for d in reverse 28..1 loop
    n := 0;
    for r in
      select tv.id as ver, tv.expected_minutes, tv.default_size, tp.name
      from public.template_versions tv join public.templates tp on tp.id = tv.template_id
      where tv.company_id = v_co and tv.status = 'published' order by tp.created_at limit 4
    loop
      n := n + 1;
      h := abs(hashtext(v_co::text || ':' || d || ':' || n)) % 100;
      v_due := ((v_today - d) + make_time(5 + n * 3, (h % 4) * 15, 0)) at time zone v_tz;
      v_thr := 45 + (28 - d) * 13 / 10;
      v_late := case when h < v_thr then h % 5
                     when h < v_thr + (100 - v_thr) / 2 then 6 + h % 24
                     when h < 95 then 31 + h % 29
                     else 61 + h % 60 end;
      v_start := v_due + make_interval(mins => v_late);
      insert into public.task_counters (company_id, last) values (v_co, 1)
      on conflict (company_id) do update set last = public.task_counters.last + 1 returning last into v_code;
      insert into public.tasks (company_id, site_id, code, template_version_id, title, size, due_at, assignee_id,
        expected_minutes, needs_final_photo, status, started_at, submitted_at, completed_at, created_at, approval_level)
      values (v_co, v_site, 'T-' || lpad(v_code::text, 4, '0'), r.ver, r.name, r.default_size, v_due,
        v_workers[1 + (d + n) % cardinality(v_workers)], r.expected_minutes, false, 'completed', v_start,
        v_start + make_interval(mins => r.expected_minutes), v_start + make_interval(mins => r.expected_minutes + 20),
        v_due - interval '1 day', 1)
      returning id into v_task;

      -- الخطوات منجزة؛ قراءة خارج النطاق أحياناً في أول حقل رقمي له حد أعلى
      for v_step in select * from public.template_steps where version_id = r.ver order by position loop
        insert into public.task_steps (company_id, task_id, position, title, instructions, needs_photo, expected_minutes, form,
          status, "values", out_of_range, done_by, done_at)
        select v_co, v_task, v_step.position, v_step.title, v_step.instructions, false, v_step.expected_minutes, v_step.form, 'done',
          case when h % 13 = 0 and f.el is not null then jsonb_build_object(f.el ->> 'id', case when f.el ? 'max' then (f.el ->> 'max')::numeric + 1 + h % 4 else (f.el ->> 'min')::numeric - 3 - h % 6 end) else '{}' end,
          case when h % 13 = 0 and f.el is not null then array[f.el ->> 'id'] else '{}' end,
          v_workers[1 + (d + n) % cardinality(v_workers)],
          least(v_start + make_interval(mins => 5 * (v_step.position + 1)), v_start + make_interval(mins => r.expected_minutes))
        from (select (select el from jsonb_array_elements(v_step.form) el
                      where el ->> 'type' = 'number' and (el ? 'max' or (el ->> 'min')::numeric > 0) limit 1) as el) f;
      end loop;

      -- توقف بسببه، ثم عاد قبل الموعد
      if h % 6 = 0 then
        v_reason := v_reasons[1 + (h / 6) % cardinality(v_reasons)];
        v_b := v_due - make_interval(hours => 3 + h % 4);
        insert into public.task_events (company_id, task_id, kind, from_status, to_status, data, at)
        values (v_co, v_task, 'transition', 'checking', 'blocked', jsonb_build_object('missing', jsonb_build_array(v_reason)), v_b);
        insert into public.task_events (company_id, task_id, kind, from_status, to_status, at)
        values (v_co, v_task, 'transition', 'blocked', 'checking', v_b + make_interval(mins => 50 + h % 120));
        if v_reason = 'material' and v_items is not null then
          v_item := v_items[1 + h % cardinality(v_items)];
          insert into public.task_requirements (company_id, task_id, kind, position, item_id, qty, state)
          values (v_co, v_task, 'material', 99, v_item, 5 + h % 20, 'met') returning id into v_req;
          insert into public.shortage_requests (company_id, task_id, requirement_id, item_id, site_id, qty, status, created_at, ordered_at, resolved_at)
          values (v_co, v_task, v_req, v_item, v_site, 5 + h % 20, 'resolved', v_b, v_b + interval '20 minutes',
                  v_b + make_interval(mins => 50 + h % 120));
        end if;
      end if;

      -- تجاوز بسبب مسجّل
      if h % 11 = 0 and v_super is not null then
        update public.tasks set override_at = v_due - interval '40 minutes', override_by = v_super,
          override_reason = v_ovr[1 + h % 3], override_note = 'سجل العرض'
        where id = v_task;
      end if;
    end loop;

    -- الدفتر: استهلاك يومي وتالف أحياناً، موازَن باستلام قبله فلا يتغير الرصيد
    if v_items is not null then
      for n in 1..least(4, cardinality(v_items)) loop
        v_item := v_items[n];
        select b.id, b.warehouse_id into v_batch, v_wh from public.batches b join public.warehouses w on w.id = b.warehouse_id
        where b.item_id = v_item and w.site_id = v_site order by b.received_at limit 1;
        h := abs(hashtext(v_item::text || ':' || d)) % 100;
        v_q := 2 + h % 9;
        v_b := ((v_today - d) + time '06:00') at time zone v_tz;
        insert into public.stock_movements (company_id, item_id, batch_id, warehouse_id, kind, qty, reason, note, at)
        values (v_co, v_item, v_batch, v_wh, 'receive', v_q + case when h % 9 = 0 then 1 else 0 end, null, 'سجل العرض', v_b),
               (v_co, v_item, v_batch, v_wh, 'consume', -v_q, null, 'سجل العرض', v_b + interval '5 hours');
        if h % 9 = 0 then
          insert into public.stock_movements (company_id, item_id, batch_id, warehouse_id, kind, qty, reason, note, at)
          values (v_co, v_item, v_batch, v_wh, 'damaged', -1, v_dmg[1 + (h / 9) % 3], 'سجل العرض', v_b + interval '9 hours');
        end if;
      end loop;
    end if;
  end loop;
end hist $hist$;
alter table public.task_events enable trigger task_events_to_chat;`;
}

// ── الحضور في العرض. day = كم يوماً قبل اليوم ──
const ATTENDANCE = {
  '11111111-0000-4000-8000-000000000001': {
    site: 'site-kitchen',
    settings: { grace_minutes: 5, max_accuracy_m: 100, selfie: 'optional' },
    records: [
      { who: 'p-rafiq', shift: 'morning', day: 1, in: '05:02', out: '13:04' },
      { who: 'p-rahim', shift: 'morning', day: 1, in: '05:17', out: '13:00', late: 12 },
      {
        who: 'p-agus',
        shift: 'morning',
        day: 1,
        in: '04:58',
        out: '12:20',
        early: 40,
        accuracy: 1,
        flags: ['mock_location'],
      },
      { who: 'p-rahim', shift: 'morning', day: 2, in: '05:01', out: '13:02' },
      { who: 'p-agus', shift: 'morning', day: 2, in: '05:09', out: '13:00', late: 4 },
    ],
    requests: [
      { who: 'p-rafiq', day: 2, in: '05:04', out: '13:00', reason: 'الجوال فصل شحن عند الوصول' },
    ],
  },
  '11111111-0000-4000-8000-000000000002': {
    site: 'site-station',
    // محطة طولية: حدود مستطيلة على امتداد الرصيف بدل دائرة
    boundary: {
      site: 'site-station',
      corners: [
        [21.4185, 39.8165],
        [21.4215, 39.8165],
        [21.4215, 39.8235],
        [21.4185, 39.8235],
      ],
    },
    records: [{ who: 'f-hasan', shift: 'dawn', day: 1, in: '04:11', out: '12:00', late: 6 }],
    requests: [],
  },
};

// ── المحادثات في العرض ──
const CHAT = {
  '11111111-0000-4000-8000-000000000001': [
    {
      from: 'p-super',
      to: 'site',
      site: 'site-kitchen',
      body: 'صباح الخير يا شباب. غداء مخيم منى 12 اليوم لألف حاج، والأولوية للكبسة.',
    },
    {
      from: 'p-wh',
      to: 'site',
      site: 'site-kitchen',
      body: 'الرز الناقص موجود في المستودع الرئيسي، أنقله لمخزن المطبخ قبل العاشرة.',
    },
    {
      from: 'p-rafiq',
      to: 'site',
      site: 'site-kitchen',
      body: 'تمام. القدر رقم 1 والموقد جاهزين.',
    },
    {
      from: 'p-rafiq',
      to: 'task',
      task: 'كبسة لحم — غداء مخيم منى 12',
      body: '@خالد الرز ناقص 70 كغ، ننتظر المستودع قبل ما نبدأ.',
      mentions: ['p-super'],
    },
    {
      from: 'p-super',
      to: 'task',
      task: 'كبسة لحم — غداء مخيم منى 12',
      body: 'تابعت مع فيصل، يوصل خلال نص ساعة. جهّز الصورة للنظافة.',
    },
    {
      from: 'p-manager',
      to: 'direct',
      with: 'p-super',
      body: 'خالد، أرسل لي قراءة حرارة الثلاجات بعد الفحص لو سمحت.',
    },
  ],
  '11111111-0000-4000-8000-000000000002': [
    {
      from: 'f-super',
      to: 'site',
      site: 'site-station',
      body: 'تذكير: لا عمل على المسار بدون تصريح ساري ومعدات وقاية.',
    },
    {
      from: 'f-hasan',
      to: 'site',
      site: 'site-station',
      body: 'تصريح دخول المسار عندي انتهى أمس، أحتاج تجديده.',
    },
    {
      from: 'f-super',
      to: 'direct',
      with: 'f-omar',
      body: 'عمر، تستلم صيانة الإشارات بدل حسن اليوم.',
      urgent: true,
    },
  ],
};

const fieldId = (id) =>
  id
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/^([^a-z])/, 'f_$1');
const minutes = (iso) => Math.round((new Date(iso).getTime() - now) / 60_000);
const person = (demoId) =>
  `(select id from auth.users where raw_app_meta_data ->> 'demo_person' = ${q(demoId)})`;
const claims = (co, demoId) =>
  `select set_config('request.jwt.claims', json_build_object('sub', ${person(demoId)}, 'role', 'authenticated', 'company_id', ${q(co)})::text, false);`;

function formOf(step) {
  return (step.form ?? []).map((f) => {
    const base = { id: fieldId(f.id), label: f.label };
    switch (f.type) {
      case 'number':
        return {
          ...base,
          type: 'number',
          unit: f.unit,
          ...(f.min !== undefined && { min: f.min }),
          ...(f.max !== undefined && { max: f.max }),
        };
      case 'count':
        return { ...base, type: 'number', unit: f.unit, min: 0 };
      case 'checklist':
        return {
          ...base,
          type: 'checklist',
          items: f.items.map((label, i) => ({ id: `i${i + 1}`, label })),
        };
      case 'signature':
        return { ...base, type: 'signature' };
      default:
        throw new Error(`unknown demo field type ${f.type}`);
    }
  });
}

const tasksOut = [
  '-- مولّد تلقائياً بـ scripts/gen-demo-seed.mjs من apps/web/demo — لا تعدّله يدوياً.',
  '-- قوالب ومهام شركتي العرض، عبر دوال القاعدة نفسها وبحسابات العرض.',
  '',
  'drop table if exists demo_map;',
  'create temp table demo_map (key text primary key, id uuid);',
  '',
];

for (const co of COMPANIES) {
  const { data } = co;
  const who = PEOPLE[co.id];

  // ── الوثائق وأنواعها والمعدات، من بيانات النموذج نفسها ──
  const docNames = new Map();
  for (const tpl of data.templates)
    for (const qn of tpl.qualifications ?? []) docNames.set(qn.ar, qn);
  for (const p of data.people) for (const d of p.documents ?? []) docNames.set(d.type.ar, d.type);
  const docType = (ar) =>
    `(select id from public.document_types where company_id = ${q(co.id)} and name ->> 'ar' = ${q(ar)} limit 1)`;
  tasksOut.push(`-- ── ${data.name.en}: الوثائق والمعدات ──`);
  tasksOut.push(`delete from public.person_documents where company_id = ${q(co.id)};`);
  for (const [, name] of docNames) {
    tasksOut.push(
      `insert into public.document_types (company_id, name) values (${q(co.id)}, ${json(name)});`,
    );
  }
  for (const p of data.people) {
    for (const d of p.documents ?? []) {
      tasksOut.push(
        `insert into public.person_documents (company_id, user_id, type, doc_type_id, expires_at) ` +
          `select ${q(co.id)}, u.id, ${json(d.type)}, ${docType(d.type.ar)}, ${d.expiresAt ? `current_date + ${days(d.expiresAt)}` : 'null'} ` +
          `from auth.users u where u.raw_app_meta_data ->> 'demo_person' = ${q(p.id)};`,
      );
    }
  }
  for (const a of data.assets) {
    tasksOut.push(
      `insert into public.assets (company_id, site_id, code, name, kind, condition, broken_note, calibration_due) values ` +
        `(${q(co.id)}, ${q(co.sites[a.siteId])}, ${q(a.code)}, ${json(a.name)}, ${q(a.kind)}, ${a.condition === 'broken' ? "'broken'" : "'ok'"}, ` +
        `${a.brokenReason ? q(a.brokenReason.ar) : 'null'}, ${a.calibrationDueAt ? `current_date + ${days(a.calibrationDueAt)}` : 'null'});`,
    );
  }

  tasksOut.push(`-- ── ${data.name.en}: القوالب (بحساب المدير) ──`);
  tasksOut.push(claims(co.id, who.manager));
  for (const tpl of data.templates) {
    const k = `${co.id}:tpl:${tpl.id}`;
    const dep = data.departments.find((d) => d.id === tpl.departmentId);
    tasksOut.push(
      `insert into demo_map values (${q(k)}, public.tpl_create(${json(tpl.name)}, ` +
        `${dep ? `(select id from public.departments where company_id = ${q(co.id)} and name ->> 'en' = ${q(dep.name.en)} limit 1)` : 'null'}));`,
    );
    const ver = `(select id from public.template_versions where template_id = (select id from demo_map where key = ${q(k)}) and status = 'draft')`;
    tasksOut.push(
      `update public.template_versions set size_unit = ${json(tpl.sizeUnit)}, default_size = ${tpl.defaultSize}, ` +
        `expected_minutes = ${Math.max(
          1,
          tpl.steps.reduce((n, s) => n + s.expectedMinutes, 0),
        )}, ` +
        `approval_chain = array[(select id from public.roles where company_id = ${q(co.id)} and key = 'supervisor')], ` +
        `note = ${json(tpl.versions[0]?.note ?? { ar: 'الإصدار الأول', en: 'First version' })} where id = ${ver};`,
    );
    tpl.steps.forEach((s, i) => {
      tasksOut.push(
        `insert into public.template_steps (company_id, version_id, position, title, instructions, photo_hint, needs_photo, expected_minutes, media_icon, form) values ` +
          `(${q(co.id)}, ${ver}, ${i}, ${json(s.title)}, ${json(s.instructions)}, ${s.photoHint ? json(s.photoHint) : 'null'}, ${s.needsPhoto}, ` +
          `${s.expectedMinutes}, ${q(s.media)}, ${json(formOf(s))});`,
      );
    });
    tpl.materials.forEach((m, i) => {
      const item = data.items.find((x) => x.id === m.itemId);
      tasksOut.push(
        `insert into public.template_requirements (company_id, version_id, kind, item_id, qty_per_size, unit_id, position) values ` +
          `(${q(co.id)}, ${ver}, 'material', ${q(uuid(co.id, 'item', m.itemId))}, ${m.perUnit}, ` +
          `(select id from public.units where company_id = ${q(co.id)} and code = ${q(item.unit)}), ${i});`,
      );
    });
    // المعدات المحددة في القالب (مثبتة) والمؤهلات بأنواع الوثائق
    (tpl.assets ?? []).forEach((assetId, i) => {
      const a = data.assets.find((x) => x.id === assetId);
      if (!a) return;
      tasksOut.push(
        `insert into public.template_requirements (company_id, version_id, kind, asset_kind, asset_id, position) values ` +
          `(${q(co.id)}, ${ver}, 'asset', ${q(a.kind)}, (select id from public.assets where company_id = ${q(co.id)} and code = ${q(a.code)}), ${50 + i});`,
      );
    });
    (tpl.qualifications ?? []).forEach((qn, i) => {
      tasksOut.push(
        `insert into public.template_requirements (company_id, version_id, kind, doc_type_id, position) values ` +
          `(${q(co.id)}, ${ver}, 'person_qualification', ${docType(qn.ar)}, ${80 + i});`,
      );
    });
    if (tpl.needsCleanPhoto) {
      tasksOut.push(
        `insert into public.template_requirements (company_id, version_id, kind, label, position) values ` +
          `(${q(co.id)}, ${ver}, 'condition_photo', ${json({ ar: 'الأدوات ومكان العمل نظيفة', en: 'Tools and workspace are clean' })}, 100);`,
      );
    }
    tasksOut.push(`select public.tpl_publish(${ver});`);
  }

  tasksOut.push(`-- ── ${data.name.en}: المهام (بحساب المالك) ──`);
  tasksOut.push(claims(co.id, who.owner));
  // في القصة انتهت بعض الوثائق بعد الإسناد: تُنشأ المهام والوثيقة سارية، ثم يعود تاريخها الحقيقي ويُعاد الفحص
  tasksOut.push(
    `create temp table demo_expired as select id, expires_at from public.person_documents where company_id = ${q(co.id)} and expires_at < current_date;`,
  );
  tasksOut.push(
    `update public.person_documents set expires_at = current_date + 1 where id in (select id from demo_expired);`,
  );
  const ordered = [...data.tasks].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  for (const task of ordered) {
    const k = `${co.id}:task:${task.id}`;
    const exists = data.people.find((p) => p.id === task.assigneeId);
    tasksOut.push(
      `insert into demo_map values (${q(k)}, public.task_create(` +
        `(select id from demo_map where key = ${q(`${co.id}:tpl:${task.templateId}`)}), ${q(co.sites[task.siteId])}, ` +
        `now() + interval '${minutes(task.dueAt)} minutes', ${task.size}, ` +
        `${exists ? person(task.assigneeId) : 'null'}, ` +
        `case when ${exists ? person(task.assigneeId) : 'null'} is null then (select id from public.roles where company_id = ${q(co.id)} and key = 'worker') end, ` +
        `${q(task.priority)}, ${json(task.title)}));`,
    );
    const id = `(select id from demo_map where key = ${q(k)})`;
    const done = task.steps.filter((s) => s.done).length;
    if (['in_progress', 'pending_approval', 'completed'].includes(task.status)) {
      // تاريخ سابق: المتطلبات استوفيت، والمهمة بدأت، والخطوات المنجزة سُجّلت
      tasksOut.push(
        `update public.task_requirements set state = 'met', reason = 'ok', confirmed_at = now() where task_id = ${id};`,
      );
      tasksOut.push(
        `update public.tasks set status = ${q(task.status)}, started_at = now() + interval '${minutes(task.startedAt ?? task.dueAt) - 30} minutes'` +
          `${task.submittedAt ? `, submitted_at = now() + interval '${minutes(task.submittedAt)} minutes', approval_level = 1` : ''}` +
          `${task.completedAt ? `, completed_at = now() + interval '${minutes(task.completedAt)} minutes', submitted_at = now() + interval '${minutes(task.completedAt) - 5} minutes'` : ''}` +
          `, assignee_id = coalesce(assignee_id, ${person(task.assigneeId)}) where id = ${id};`,
      );
      tasksOut.push(
        `update public.task_steps set status = 'done', done_at = now() - interval '${60} minutes' + (position * interval '8 minutes') where task_id = ${id} and position < ${task.status === 'in_progress' ? done : 999};`,
      );
      tasksOut.push(
        `insert into public.task_events (company_id, task_id, kind, from_status, to_status, note) values (${q(co.id)}, ${id}, 'transition', 'ready', ${q(task.status)}, 'بيانات عرض');`,
      );
    }
  }
  tasksOut.push(
    `update public.person_documents d set expires_at = e.expires_at from demo_expired e where d.id = e.id;`,
  );
  tasksOut.push('drop table demo_expired;');
  tasksOut.push('select app.process_readiness_jobs();');

  // ── الجدولة: مناوبات وتقاويم وجداول تبدأ من الغد، فلا تكرر مهام اليوم المكتوبة أعلاه ──
  const sched = SCHEDULING[co.id];
  if (sched) {
    tasksOut.push(`-- ── ${data.name.en}: المناوبات والتقاويم والجداول (بحساب المدير) ──`);
    tasksOut.push(claims(co.id, who.manager));
    for (const sh of sched.shifts) {
      tasksOut.push(
        `insert into public.shifts (id, company_id, site_id, name, starts, ends, days) values ` +
          `(${q(uuid(co.id, 'shift', sh.id))}, ${q(co.id)}, ${q(co.sites[sh.site])}, ${json(sh.name)}, ${q(sh.starts)}, ${q(sh.ends)}, '{${sh.days.join(',')}}');`,
      );
      for (const m of sh.members) {
        tasksOut.push(
          `insert into public.shift_members (company_id, shift_id, user_id) values (${q(co.id)}, ${q(uuid(co.id, 'shift', sh.id))}, ${person(m)});`,
        );
      }
    }
    for (const cal of sched.calendars) {
      tasksOut.push(
        `insert into public.calendars (id, company_id, name, kind) values (${q(uuid(co.id, 'cal', cal.id))}, ${q(co.id)}, ${json(cal.name)}, ${q(cal.kind)});`,
      );
      for (const e of cal.periods) {
        const date = (d) =>
          typeof d === 'number' ? `app.company_today(${q(co.id)}) + ${d}` : q(d);
        tasksOut.push(
          `insert into public.calendar_exceptions (company_id, calendar_id, name, starts_on, ends_on, action, from_time, to_time, times, size_factor, hijri) values ` +
            `(${q(co.id)}, ${q(uuid(co.id, 'cal', cal.id))}, ${json(e.name)}, ${date(e.from)}, ${date(e.to)}, ${q(e.action)}, ` +
            `${e.window ? q(e.window[0]) : 'null'}, ${e.window ? q(e.window[1]) : 'null'}, ${e.times ? `'{${e.times.join(',')}}'` : 'null'}, ` +
            `${e.factor ?? 'null'}, ${e.hijri ? json(e.hijri) : 'null'});`,
        );
      }
    }
    for (const s of sched.schedules) {
      const site = q(co.sites[s.site]);
      // الموقوف يُكتب صفاً مباشرة (الحفظ بالدالة يولّد موعد الغد فوراً)
      if (s.paused) {
        tasksOut.push(
          `insert into public.schedules (company_id, site_id, template_id, title, rrule, starts_on, times, size, assignment, assignee_id, paused, created_by) values ` +
            `(${q(co.id)}, ${site}, (select id from demo_map where key = ${q(`${co.id}:tpl:${s.template}`)}), ${json(s.title)}, ${q(s.rrule)}, ` +
            `app.company_today(${q(co.id)}) + 1, '{${s.times.join(',')}}', ${s.size ?? 'null'}, ${q(s.assignment)}, ${s.assignee ? person(s.assignee) : 'null'}, true, ${person(who.manager)});`,
        );
        continue;
      }
      tasksOut.push(
        `select public.schedule_save(p_id => null, p_site => ${site}, ` +
          `p_template => (select id from demo_map where key = ${q(`${co.id}:tpl:${s.template}`)}), ` +
          `p_rrule => ${q(s.rrule)}, p_starts_on => app.company_today(${q(co.id)}) + 1, p_times => '{${s.times.join(',')}}', ` +
          `p_assignment => ${q(s.assignment)}, p_size => ${s.size ?? 'null'}, ` +
          `p_assignee => ${s.assignee ? person(s.assignee) : 'null'}, ` +
          `p_role => ${s.role ? `(select id from public.roles where company_id = ${q(co.id)} and key = ${q(s.role)})` : 'null'}, ` +
          `p_shift => ${s.shift ? q(uuid(co.id, 'shift', s.shift)) : 'null'}, ` +
          `p_calendars => array[${(s.calendars ?? []).map((c) => `${q(uuid(co.id, 'cal', c))}::uuid`).join(', ')}]::uuid[], ` +
          `p_priority => ${q(s.priority ?? 'normal')}, p_title => ${json(s.title)});`,
      );
    }
    tasksOut.push('select app.process_readiness_jobs();');
  }

  // ── المحادثات: رسائل عبر chat_send نفسها بحساب كل شخص ──
  const chat = CHAT[co.id];
  if (chat) {
    tasksOut.push(`-- ── ${data.name.en}: المحادثات ──`);
    tasksOut.push("select set_config('app.allow_message_cleanup', 'on', false);");
    for (const m of chat) {
      tasksOut.push(claims(co.id, m.from));
      const conv =
        m.to === 'site'
          ? `(select id from public.conversations where kind = 'site' and site_id = ${q(co.sites[m.site])})`
          : m.to === 'task'
            ? `public.chat_task_conversation((select id from public.tasks where company_id = ${q(co.id)} and title ->> 'ar' = ${q(m.task)} order by created_at limit 1))`
            : `public.chat_direct(${person(m.with)})`;
      const mentions = (m.mentions ?? []).map((p) => `${person(p)}`).join(', ');
      // أوقات متدرجة (الأقدم أولاً) ليظهر غير المقروء كما في الواقع
      const mins = (chat.length - chat.indexOf(m)) * 7;
      tasksOut.push(
        `select public.chat_send(${conv}, ${q(m.body)}, null, array[${mentions}]::uuid[], ${m.urgent ? 'true' : 'false'});`,
      );
      tasksOut.push(
        `update public.messages set created_at = now() - interval '${mins} minutes' ` +
          `where id = (select max(id) from public.messages where author_id = ${person(m.from)});`,
      );
      tasksOut.push(
        `update public.conversation_members set last_read_at = now() - interval '${mins} minutes', last_delivered_at = now() - interval '${mins} minutes' ` +
          `where user_id = ${person(m.from)} and last_read_at >= now() - interval '1 second';`,
      );
    }
    // قرأ الكاتبون محادثاتهم؛ والباقي يبقى غير مقروء للعرض
    tasksOut.push(`delete from public.push_outbox where company_id = ${q(co.id)};`);
    tasksOut.push(
      `update public.conversations c set last_message_at = (select max(m.created_at) from public.messages m where m.conversation_id = c.id) ` +
        `where c.company_id = ${q(co.id)} and c.last_message_at is not null;`,
    );
    tasksOut.push("select set_config('app.allow_message_cleanup', 'off', false);");
  }

  // ── الحضور: سجل أمس بتأخير وخروج مبكر وعلامة للمراجعة، وطلب تصحيح معلّق ──
  const att = ATTENDANCE[co.id];
  if (att) {
    tasksOut.push(`-- ── ${data.name.en}: الحضور ──`);
    if (att.settings) {
      tasksOut.push(
        `update public.company_settings set attendance = ${json(att.settings)} where company_id = ${q(co.id)};`,
      );
    }
    if (att.boundary) {
      const ring = [...att.boundary.corners, att.boundary.corners[0]]
        .map(([lat, lng]) => `${lng} ${lat}`)
        .join(', ');
      tasksOut.push(
        `update public.sites set boundary = extensions.st_geogfromtext('SRID=4326;POLYGON((${ring}))'), ` +
          `lat = extensions.st_y(extensions.st_centroid(extensions.st_geomfromtext('POLYGON((${ring}))', 4326))), ` +
          `lng = extensions.st_x(extensions.st_centroid(extensions.st_geomfromtext('POLYGON((${ring}))', 4326))) ` +
          `where id = ${q(co.sites[att.boundary.site])};`,
      );
    }
    const at = (day, time) =>
      `((app.company_today(${q(co.id)}) - ${day}) + time ${q(time)}) at time zone 'Asia/Riyadh'`;
    const site = co.sites[att.site];
    for (const r of att.records) {
      tasksOut.push(
        `insert into public.attendance (company_id, site_id, user_id, shift_id, check_in_at, check_out_at, check_in_lat, check_in_lng, check_in_accuracy_m, check_in_distance_m, late_minutes, early_minutes, flags, review) ` +
          `select ${q(co.id)}, ${q(site)}, ${person(r.who)}, ${q(uuid(co.id, 'shift', r.shift))}, ${at(r.day, r.in)}, ${at(r.day, r.out)}, s.lat, s.lng, ${r.accuracy ?? 9}, 0, ` +
          `${r.late ?? 0}, ${r.early ?? 0}, '{${(r.flags ?? []).join(',')}}', ${q(r.flags?.length ? 'pending' : 'ok')} from public.sites s where s.id = ${q(site)};`,
      );
      if (r.flags?.length) {
        tasksOut.push(
          `select app.notify_permission(${q(co.id)}, ${q(site)}, 'attendance.manage', 'attendance_review', null, ` +
            `jsonb_build_object('attendance', (select id from public.attendance where user_id = ${person(r.who)} and review = 'pending' order by check_in_at desc limit 1), ` +
            `'user', ${person(r.who)}, 'name', (select full_name from public.profiles where id = ${person(r.who)}), 'flags', '${JSON.stringify(r.flags)}'::jsonb));`,
        );
      }
    }
    for (const r of att.requests) {
      tasksOut.push(
        `insert into public.attendance_requests (company_id, site_id, user_id, kind, check_in_at, check_out_at, reason, created_at) values ` +
          `(${q(co.id)}, ${q(site)}, ${person(r.who)}, 'missed_check_in', ${at(r.day, r.in)}, ${at(r.day, r.out)}, ${q(r.reason)}, now() - interval '20 hours');`,
      );
      tasksOut.push(
        `select app.notify_permission(${q(co.id)}, ${q(site)}, 'attendance.manage', 'attendance_request', null, ` +
          `jsonb_build_object('request', (select id from public.attendance_requests where user_id = ${person(r.who)} and status = 'pending' limit 1), ` +
          `'kind', 'missed_check_in', 'name', (select full_name from public.profiles where id = ${person(r.who)})));`,
      );
    }
    tasksOut.push(`delete from public.push_outbox where company_id = ${q(co.id)};`);
  }

  // ── السجل: 4 أسابيع منجزة لتعرض التقارير أرقاماً حقيقية ──
  const hist = HISTORY[co.id];
  if (hist) {
    tasksOut.push(`-- ── ${data.name.en}: سجل 4 أسابيع للتقارير ──`);
    tasksOut.push(historySql(co.id, co.sites[hist.site], hist));
  }
}
// ═══════════════════════════════════════════════════════════════════════════
// شركة العرض 3: رِفاد للخدمات العامة — مكتب ومستودع توزيع، بلا مخزون ولا قراءات ولا معدات.
// قوالب ومهام اليوم بحالات مختلفة وسلسلة مراحل يومية عبر دوال القاعدة نفسها. أسماء خيالية فقط.
// ═══════════════════════════════════════════════════════════════════════════
const GENERAL = {
  id: '11111111-0000-4000-8000-000000000003',
  office: '22222222-0000-4000-8000-000000000006',
  hub: '22222222-0000-4000-8000-000000000007',
  templates: [
    {
      id: 'receive',
      dep: 'Receiving & sorting',
      name: t2('استلام الشحنات الواردة', 'Receive inbound shipments', {
        ur: 'آنے والی کھیپیں وصول کریں',
        bn: 'আগত চালান গ্রহণ',
        id: 'Terima kiriman masuk',
      }),
      unit: t2('شحنة', 'shipment', { ur: 'کھیپ', bn: 'চালান', id: 'kiriman' }),
      steps: [
        {
          title: t2('طابق بيان الشحنة', 'Match the shipping manifest', {
            ur: 'شپنگ مینی فیسٹ ملائیں',
            bn: 'চালানের তালিকা মিলিয়ে দেখুন',
            id: 'Cocokkan manifes pengiriman',
          }),
          instructions: t2(
            'قارن عدد الطرود ورقم البيان بما وصل فعلاً.',
            'Compare the parcel count and manifest number with what arrived.',
            {
              ur: 'پارسلوں کی تعداد اور مینی فیسٹ نمبر کو آنے والے سامان سے ملائیں۔',
              bn: 'পার্সেলের সংখ্যা ও তালিকার নম্বর যা এসেছে তার সাথে মিলিয়ে দেখুন।',
              id: 'Bandingkan jumlah paket dan nomor manifes dengan yang tiba.',
            },
          ),
          media: 'checklist',
          minutes: 10,
          form: [
            {
              id: 'manifest',
              label: t2('بنود المطابقة', 'Match items', {
                ur: 'ملانے کے نکات',
                bn: 'মিলানোর বিষয়',
                id: 'Butir pencocokan',
              }),
              type: 'checklist',
              items: [
                t2('رقم البيان صحيح', 'Manifest number is correct', {
                  ur: 'مینی فیسٹ نمبر درست ہے',
                  bn: 'তালিকার নম্বর সঠিক',
                  id: 'Nomor manifes benar',
                }),
                t2('الأختام سليمة', 'Seals are intact', {
                  ur: 'سیلیں سلامت ہیں',
                  bn: 'সিল অক্ষত আছে',
                  id: 'Segel utuh',
                }),
              ],
            },
          ],
        },
        {
          title: t2('عدّ الطرود', 'Count the parcels', {
            ur: 'پارسل گنیں',
            bn: 'পার্সেল গুনুন',
            id: 'Hitung paket',
          }),
          instructions: t2('سجّل العدد الفعلي المستلم.', 'Record the actual number received.', {
            ur: 'اصل وصول شدہ تعداد درج کریں۔',
            bn: 'প্রকৃত প্রাপ্ত সংখ্যা লিখুন।',
            id: 'Catat jumlah yang benar-benar diterima.',
          }),
          media: 'box',
          minutes: 15,
          form: [
            {
              id: 'parcels',
              label: t2('عدد الطرود', 'Parcels', { ur: 'پارسل', bn: 'পার্সেল', id: 'Paket' }),
              type: 'number',
              unit: t2('طرد', 'parcel', { ur: 'پارسل', bn: 'পার্সেল', id: 'paket' }),
              min: 0,
            },
          ],
        },
        {
          title: t2('صوّر الشحنة عند الاستلام', 'Photograph the shipment on arrival', {
            ur: 'آمد پر کھیپ کی تصویر لیں',
            bn: 'পৌঁছানোর সময় চালানের ছবি তুলুন',
            id: 'Foto kiriman saat tiba',
          }),
          instructions: t2(
            'صورة واضحة للطرود والأختام.',
            'A clear photo of the parcels and seals.',
            {
              ur: 'پارسلوں اور سیلوں کی واضح تصویر۔',
              bn: 'পার্সেল ও সিলের স্পষ্ট ছবি।',
              id: 'Foto jelas paket dan segelnya.',
            },
          ),
          media: 'truck',
          minutes: 5,
          photo: true,
        },
      ],
    },
    {
      id: 'sort',
      dep: 'Receiving & sorting',
      name: t2('فرز الطرود حسب المسار', 'Sort parcels by route', {
        ur: 'راستے کے مطابق پارسل چھانٹیں',
        bn: 'রুট অনুযায়ী পার্সেল বাছাই',
        id: 'Sortir paket per rute',
      }),
      unit: t2('دفعة', 'batch', { ur: 'کھیپ', bn: 'ব্যাচ', id: 'batch' }),
      steps: [
        {
          title: t2('افرز حسب الحي', 'Sort by district', {
            ur: 'محلے کے مطابق چھانٹیں',
            bn: 'এলাকা অনুযায়ী বাছাই করুন',
            id: 'Sortir per wilayah',
          }),
          instructions: t2('ضع كل طرد في رف مساره.', 'Place each parcel on its route shelf.', {
            ur: 'ہر پارسل اس کے راستے کے شیلف پر رکھیں۔',
            bn: 'প্রতিটি পার্সেল তার রুটের তাকে রাখুন।',
            id: 'Letakkan setiap paket di rak rutenya.',
          }),
          media: 'box',
          minutes: 25,
        },
        {
          title: t2('أغلق الدفعة', 'Close the batch', {
            ur: 'کھیپ بند کریں',
            bn: 'ব্যাচ বন্ধ করুন',
            id: 'Tutup batch',
          }),
          instructions: t2(
            'تأكد أن لا طرد بلا مسار.',
            'Make sure no parcel is left without a route.',
            {
              ur: 'یقینی بنائیں کہ کوئی پارسل بغیر راستے کے نہ رہے۔',
              bn: 'নিশ্চিত করুন কোনো পার্সেল রুট ছাড়া নেই।',
              id: 'Pastikan tidak ada paket tanpa rute.',
            },
          ),
          media: 'checklist',
          minutes: 5,
          form: [
            {
              id: 'unsorted',
              label: t2('طرود بلا مسار', 'Parcels without a route', {
                ur: 'بغیر راستے کے پارسل',
                bn: 'রুটবিহীন পার্সেল',
                id: 'Paket tanpa rute',
              }),
              type: 'number',
              unit: t2('طرد', 'parcel', { ur: 'پارسل', bn: 'পার্সেল', id: 'paket' }),
              min: 0,
            },
          ],
        },
      ],
    },
    {
      id: 'load',
      dep: 'Delivery',
      name: t2('تحميل مركبات التوصيل', 'Load delivery vans', {
        ur: 'ڈیلیوری وین لوڈ کریں',
        bn: 'ডেলিভারি ভ্যান লোড করুন',
        id: 'Muat van pengiriman',
      }),
      unit: t2('مركبة', 'van', { ur: 'وین', bn: 'ভ্যান', id: 'van' }),
      steps: [
        {
          title: t2('حمّل بترتيب التسليم', 'Load in delivery order', {
            ur: 'ڈیلیوری کی ترتیب سے لوڈ کریں',
            bn: 'ডেলিভারির ক্রম অনুযায়ী লোড করুন',
            id: 'Muat sesuai urutan pengiriman',
          }),
          instructions: t2('آخر تسليم يدخل أولاً.', 'The last delivery goes in first.', {
            ur: 'آخری ڈیلیوری سب سے پہلے اندر جاتی ہے۔',
            bn: 'শেষ ডেলিভারি সবার আগে তুলুন।',
            id: 'Pengiriman terakhir dimuat pertama.',
          }),
          media: 'truck',
          minutes: 20,
        },
        {
          title: t2('صوّر الحمولة', 'Photograph the load', {
            ur: 'لوڈ کی تصویر لیں',
            bn: 'মালের ছবি তুলুন',
            id: 'Foto muatan',
          }),
          instructions: t2(
            'صورة للحمولة قبل إغلاق الباب.',
            'A photo of the load before closing the door.',
            {
              ur: 'دروازہ بند کرنے سے پہلے لوڈ کی تصویر۔',
              bn: 'দরজা বন্ধের আগে মালের একটি ছবি।',
              id: 'Foto muatan sebelum menutup pintu.',
            },
          ),
          media: 'truck',
          minutes: 5,
          photo: true,
        },
      ],
    },
    {
      id: 'deliver',
      dep: 'Delivery',
      name: t2('التسليم وإثبات التوصيل', 'Deliver and confirm', {
        ur: 'پہنچائیں اور تصدیق کریں',
        bn: 'পৌঁছে দিন ও নিশ্চিত করুন',
        id: 'Kirim dan konfirmasi',
      }),
      unit: t2('مسار', 'route', { ur: 'راستہ', bn: 'রুট', id: 'rute' }),
      steps: [
        {
          title: t2('سلّم الطرود', 'Hand over the parcels', {
            ur: 'پارسل حوالے کریں',
            bn: 'পার্সেল হস্তান্তর করুন',
            id: 'Serahkan paket',
          }),
          instructions: t2(
            'تحقق من اسم المستلم قبل التسليم.',
            'Check the recipient name before handing over.',
            {
              ur: 'حوالے کرنے سے پہلے وصول کنندہ کا نام چیک کریں۔',
              bn: 'হস্তান্তরের আগে প্রাপকের নাম যাচাই করুন।',
              id: 'Periksa nama penerima sebelum menyerahkan.',
            },
          ),
          media: 'handover',
          minutes: 120,
        },
        {
          title: t2('توقيع الاستلام', 'Receipt signature', {
            ur: 'وصولی کے دستخط',
            bn: 'প্রাপ্তির স্বাক্ষর',
            id: 'Tanda tangan penerimaan',
          }),
          instructions: t2('اطلب توقيع المستلم.', 'Ask the recipient to sign.', {
            ur: 'وصول کنندہ سے دستخط کروائیں۔',
            bn: 'প্রাপককে স্বাক্ষর করতে বলুন।',
            id: 'Minta penerima menandatangani.',
          }),
          media: 'handover',
          minutes: 5,
          form: [
            {
              id: 'signature',
              label: t2('توقيع المستلم', 'Recipient signature', {
                ur: 'وصول کنندہ کے دستخط',
                bn: 'প্রাপকের স্বাক্ষর',
                id: 'Tanda tangan penerima',
              }),
              type: 'signature',
            },
          ],
        },
      ],
    },
    {
      id: 'room',
      dep: 'Administration',
      name: t2('تجهيز قاعة الاجتماعات', 'Prepare the meeting room', {
        ur: 'میٹنگ روم تیار کریں',
        bn: 'মিটিং রুম প্রস্তুত করুন',
        id: 'Siapkan ruang rapat',
      }),
      unit: t2('قاعة', 'room', { ur: 'کمرہ', bn: 'কক্ষ', id: 'ruangan' }),
      steps: [
        {
          title: t2('جهّز القاعة', 'Set up the room', {
            ur: 'کمرہ ترتیب دیں',
            bn: 'কক্ষ সাজান',
            id: 'Tata ruangan',
          }),
          instructions: t2('الشاشة والمقاعد والماء.', 'Screen, chairs and water.', {
            ur: 'اسکرین، کرسیاں اور پانی۔',
            bn: 'স্ক্রিন, চেয়ার আর পানি।',
            id: 'Layar, kursi, dan air.',
          }),
          media: 'checklist',
          minutes: 15,
          form: [
            {
              id: 'room',
              label: t2('التجهيزات', 'Setup', { ur: 'ترتیب', bn: 'প্রস্তুতি', id: 'Persiapan' }),
              type: 'checklist',
              items: [
                t2('الشاشة تعمل', 'Screen works', {
                  ur: 'اسکرین کام کر رہی ہے',
                  bn: 'স্ক্রিন চলছে',
                  id: 'Layar berfungsi',
                }),
                t2('المقاعد مرتبة', 'Chairs are arranged', {
                  ur: 'کرسیاں ترتیب سے ہیں',
                  bn: 'চেয়ার সাজানো আছে',
                  id: 'Kursi sudah ditata',
                }),
              ],
            },
          ],
        },
        {
          title: t2('صوّر القاعة جاهزة', 'Photograph the ready room', {
            ur: 'تیار کمرے کی تصویر لیں',
            bn: 'প্রস্তুত কক্ষের ছবি তুলুন',
            id: 'Foto ruangan yang siap',
          }),
          instructions: t2('صورة واحدة من المدخل.', 'One photo from the entrance.', {
            ur: 'دروازے سے ایک تصویر۔',
            bn: 'প্রবেশপথ থেকে একটি ছবি।',
            id: 'Satu foto dari pintu masuk.',
          }),
          media: 'clean',
          minutes: 2,
          photo: true,
        },
      ],
    },
  ],
  // مهام اليوم: الاستلام اكتمل، الفرز جارٍ، التحميل والتسليم ينتظران المرحلة السابقة
  tasks: [
    {
      id: 'receive-1',
      tpl: 'receive',
      site: 'hub',
      due: -90,
      who: 'g-irfan',
      status: 'completed',
      size: 3,
    },
    {
      id: 'sort-1',
      tpl: 'sort',
      site: 'hub',
      due: 30,
      who: 'g-irfan',
      status: 'in_progress',
      size: 2,
      done: 1,
    },
    { id: 'load-1', tpl: 'load', site: 'hub', due: 120, who: 'g-dewi', size: 4 },
    { id: 'deliver-1', tpl: 'deliver', site: 'hub', due: 240, who: 'g-dewi', size: 4 },
    { id: 'room-1', tpl: 'room', site: 'office', due: 60, who: 'g-sami', size: 1 },
  ],
  chain: {
    name: t2('من الاستلام إلى التوصيل', 'From receiving to delivery', {
      ur: 'وصولی سے ڈیلیوری تک',
      bn: 'গ্রহণ থেকে ডেলিভারি',
      id: 'Dari penerimaan sampai pengiriman',
    }),
    stages: ['receive', 'sort', 'load', 'deliver'],
  },
};

{
  const co = GENERAL.id;
  const fieldOf = (f) =>
    f.type === 'checklist'
      ? {
          id: f.id,
          label: f.label,
          type: 'checklist',
          items: f.items.map((label, i) => ({ id: `i${i + 1}`, label })),
        }
      : f.type === 'signature'
        ? { id: f.id, label: f.label, type: 'signature' }
        : { id: f.id, label: f.label, type: 'number', unit: f.unit, min: f.min };
  tasksOut.push('-- ── Rifad General Services: القوالب (بحساب المدير) ──');
  tasksOut.push(claims(co, 'g-manager'));
  for (const tpl of GENERAL.templates) {
    const k = `${co}:tpl:${tpl.id}`;
    tasksOut.push(
      `insert into demo_map values (${q(k)}, public.tpl_create(${json(tpl.name)}, ` +
        `(select id from public.departments where company_id = ${q(co)} and name ->> 'en' = ${q(tpl.dep)} limit 1)));`,
    );
    const ver = `(select id from public.template_versions where template_id = (select id from demo_map where key = ${q(k)}) and status = 'draft')`;
    tasksOut.push(
      `update public.template_versions set size_unit = ${json(tpl.unit)}, default_size = 1, ` +
        `expected_minutes = ${tpl.steps.reduce((n, s) => n + s.minutes, 0)}, ` +
        `approval_chain = array[(select id from public.roles where company_id = ${q(co)} and key = 'supervisor')], ` +
        `note = ${json(t2('الإصدار الأول', 'First version'))} where id = ${ver};`,
    );
    tpl.steps.forEach((st, i) => {
      tasksOut.push(
        `insert into public.template_steps (company_id, version_id, position, title, instructions, needs_photo, expected_minutes, media_icon, form) values ` +
          `(${q(co)}, ${ver}, ${i}, ${json(st.title)}, ${json(st.instructions)}, ${Boolean(st.photo)}, ${st.minutes}, ${q(st.media)}, ${json((st.form ?? []).map(fieldOf))});`,
      );
    });
    tasksOut.push(`select public.tpl_publish(${ver});`);
  }
  tasksOut.push('-- ── Rifad General Services: سلسلة اليوم ──');
  tasksOut.push(
    `select public.chain_save(null, ${json(GENERAL.chain.name)}, ${q(GENERAL.hub)}, array[` +
      GENERAL.chain.stages
        .map((id) => `(select id from demo_map where key = ${q(`${co}:tpl:${id}`)})`)
        .join(', ') +
      ']);',
  );
  tasksOut.push('-- ── Rifad General Services: مهام اليوم (بحساب المالك) ──');
  tasksOut.push(claims(co, 'g-owner'));
  for (const task of GENERAL.tasks) {
    const k = `${co}:task:${task.id}`;
    tasksOut.push(
      `insert into demo_map values (${q(k)}, public.task_create(` +
        `(select id from demo_map where key = ${q(`${co}:tpl:${task.tpl}`)}), ${q(GENERAL[task.site])}, ` +
        `now() + interval '${task.due} minutes', ${task.size}, ${person(task.who)}, null, 'normal', null));`,
    );
    if (!task.status) continue;
    const id = `(select id from demo_map where key = ${q(k)})`;
    tasksOut.push(
      `update public.task_requirements set state = 'met', reason = 'ok', confirmed_at = now() where task_id = ${id};`,
    );
    tasksOut.push(
      `update public.tasks set status = ${q(task.status)}, started_at = now() + interval '${task.due - 40} minutes'` +
        (task.status === 'completed'
          ? `, submitted_at = now() + interval '${task.due + 20} minutes', completed_at = now() + interval '${task.due + 30} minutes'`
          : '') +
        ` where id = ${id};`,
    );
    tasksOut.push(
      `update public.task_steps set status = 'done', done_at = now() - interval '60 minutes' + (position * interval '8 minutes') where task_id = ${id} and position < ${task.status === 'in_progress' ? task.done : 999};`,
    );
    tasksOut.push(
      `insert into public.task_events (company_id, task_id, kind, from_status, to_status, note) values (${q(co)}, ${id}, 'transition', 'ready', ${q(task.status)}, 'بيانات عرض');`,
    );
  }
  tasksOut.push('select app.process_readiness_jobs();');
}
// ═══════════════════════════════════════════════════════════════════════════
// التشغيل الميداني في العرض: نقاط بمكانها، توزيع اليوم، حالات حية (استراحة متجاوزة للعرض)،
// تسليم ينتظر الاستلام، طلب تغطية، وطلبات إجازة/استئذان/تبديل. رمز الجهاز المشترك لكل موظفي العرض: 2580.
// ═══════════════════════════════════════════════════════════════════════════
const FIELD = [
  {
    co: '11111111-0000-4000-8000-000000000002',
    site: '22222222-0000-4000-8000-000000000004',
    actor: 'f-super',
    points: [
      {
        id: 'north-gate',
        name: t2('البوابة الشمالية', 'North gate'),
        min: 1,
        at: [21.421, 39.8175],
      },
      { id: 'signal-room', name: t2('غرفة الإشارات', 'Signal room'), min: 1, at: [21.42, 39.82] },
      { id: 'platform-2', name: t2('الرصيف 2', 'Platform 2'), min: 2, at: [21.4192, 39.8225] },
    ],
    assign: [
      { point: 'north-gate', who: 'f-hasan' },
      { point: 'signal-room', who: 'f-omar' },
    ],
    // دقائق قبل الآن
    checkIns: [
      { who: 'f-hasan', ago: 150, at: [21.4205, 39.818] },
      { who: 'f-omar', ago: 140, at: [21.4198, 39.8205] },
    ],
    status: [
      { who: 'f-hasan', status: 'on_duty', ago: 145 },
      { who: 'f-omar', status: 'on_duty', ago: 135 },
      { who: 'f-omar', status: 'break', ago: 72 },
    ],
    handover: {
      point: 'north-gate',
      from: 'f-omar',
      pending: 'بلاغ مفتوح عن إنارة الممر الشمالي، الفني يمر بكرة.',
      issues: 'باب الطوارئ رقم 3 يعلق أحياناً.',
    },
    cover: { point: 'platform-2', who: 'f-hasan', note: 'الرصيف 2 بلا أحد حتى الظهر.' },
    requests: [
      { who: 'f-omar', kind: 'leave', from: 7, to: 9, reason: 'موعد عائلي خارج المدينة' },
      {
        who: 'f-hasan',
        kind: 'permission',
        from: -3,
        fromTime: '09:00',
        toTime: '10:30',
        reason: 'مراجعة مستشفى',
        status: 'approved',
      },
    ],
    pins: ['f-hasan', 'f-omar', 'f-super'],
    // باركود المشرف مع الموقع إضافة للموقع والكشك
    settings: { methods: { location: true, qr: 'with_location', kiosk: true }, field: {} },
    returns: [],
  },
  {
    co: '11111111-0000-4000-8000-000000000003',
    site: '22222222-0000-4000-8000-000000000007',
    actor: 'g-super',
    points: [
      { id: 'dock', name: t2('رصيف الاستلام', 'Receiving dock'), min: 1, at: [21.5008, 39.2395] },
      { id: 'sorting', name: t2('منطقة الفرز', 'Sorting area'), min: 2, at: [21.4998, 39.2405] },
      { id: 'loading', name: t2('بوابة التحميل', 'Loading gate'), min: 1, at: [21.4991, 39.2388] },
    ],
    assign: [
      { point: 'sorting', who: 'g-irfan' },
      { point: 'sorting', temp: 'ياسر (مؤقت)' },
      { point: 'loading', who: 'g-dewi' },
    ],
    checkIns: [
      { who: 'g-irfan', ago: 180, at: [21.4999, 39.2402] },
      { who: 'g-dewi', ago: 170, at: [21.4993, 39.239] },
    ],
    status: [
      { who: 'g-irfan', status: 'on_duty', ago: 175 },
      { who: 'g-dewi', status: 'on_duty', ago: 165 },
      { who: 'g-dewi', status: 'off_site', ago: 25 },
      { who: 'g-irfan', status: 'break', ago: 40 },
    ],
    handover: null,
    cover: null,
    requests: [
      {
        who: 'g-dewi',
        kind: 'permission',
        from: 0,
        fromTime: '15:00',
        toTime: '16:30',
        reason: 'استلام أوراق من الجوازات',
      },
      {
        who: 'g-irfan',
        kind: 'swap',
        from: 1,
        with: 'g-dewi',
        reason: 'عندي موعد صباح بكرة',
        status: 'pending_peer',
      },
    ],
    pins: ['g-irfan', 'g-dewi', 'g-sami', 'g-super'],
    settings: {
      methods: { location: true, qr: 'only', kiosk: true },
      field: { return_confirm: 'peer', confirm_by: 'scan' },
    },
    // ضغط "رجعت" قبل دقيقتين بعد استراحة 40 دقيقة
    returns: [{ who: 'g-irfan', breakAgo: 40, ago: 2, mode: 'peer', method: 'scan' }],
  },
];
for (const f of FIELD) {
  const today = `app.company_today(${q(f.co)})`;
  const pid = (id) => q(uuid(f.co, 'point', id));
  tasksOut.push(`-- ── التشغيل الميداني (${f.co.slice(-1)}): النقاط والتوزيع والحالات والطلبات ──`);
  tasksOut.push(claims(f.co, f.actor));
  f.points.forEach((p, i) => {
    tasksOut.push(
      `insert into public.work_points (id, company_id, site_id, name, min_staff, lat, lng, position) values ` +
        `(${pid(p.id)}, ${q(f.co)}, ${q(f.site)}, ${json(p.name)}, ${p.min}, ${p.at[0]}, ${p.at[1]}, ${i});`,
    );
  });
  for (const a of f.assign) {
    tasksOut.push(
      `insert into public.point_assignments (company_id, site_id, point_id, day, user_id, temp_name, kind, created_by) values ` +
        `(${q(f.co)}, ${q(f.site)}, ${pid(a.point)}, ${today}, ${a.who ? person(a.who) : 'null'}, ${a.temp ? q(a.temp) : 'null'}, ${q(a.temp ? 'temp' : 'regular')}, ${person(f.actor)});`,
    );
  }
  for (const c of f.checkIns) {
    tasksOut.push(
      `insert into public.attendance (company_id, site_id, user_id, check_in_at, check_in_lat, check_in_lng, check_in_accuracy_m, check_in_distance_m, flags, review) values ` +
        `(${q(f.co)}, ${q(f.site)}, ${person(c.who)}, now() - interval '${c.ago} minutes', ${c.at[0]}, ${c.at[1]}, 12, 0, '{}', 'ok');`,
    );
  }
  tasksOut.push(
    `update public.company_settings set attendance = attendance || ${json({ methods: f.settings.methods })}, ` +
      `field = field || ${json(f.settings.field)} where company_id = ${q(f.co)};`,
  );
  for (const s of f.status) {
    tasksOut.push(
      `insert into public.staff_status (company_id, site_id, user_id, status, at) values ` +
        `(${q(f.co)}, ${q(f.site)}, ${person(s.who)}, ${q(s.status)}, now() - interval '${s.ago} minutes');`,
    );
  }
  if (f.handover) {
    const h = f.handover;
    tasksOut.push(
      `insert into public.shift_handovers (company_id, site_id, point_id, day, from_user, pending, issues, created_at) values ` +
        `(${q(f.co)}, ${q(f.site)}, ${pid(h.point)}, ${today} - 1, ${person(h.from)}, ${q(h.pending)}, ${q(h.issues)}, now() - interval '16 hours');`,
    );
  }
  if (f.cover) {
    const c = f.cover;
    tasksOut.push(
      `insert into public.cover_requests (company_id, site_id, point_id, day, user_id, note, requested_by) values ` +
        `(${q(f.co)}, ${q(f.site)}, ${pid(c.point)}, ${today}, ${person(c.who)}, ${q(c.note)}, ${person(f.actor)});`,
    );
  }
  for (const r of f.requests) {
    const from = `${today} + ${r.from}`;
    const to = r.kind === 'leave' ? `${today} + ${r.to}` : from;
    const decided = r.status === 'approved';
    tasksOut.push(
      `insert into public.staff_requests (company_id, site_id, user_id, kind, from_day, to_day, from_time, to_time, swap_with, reason, status, decided_by, decided_at) values ` +
        `(${q(f.co)}, ${q(f.site)}, ${person(r.who)}, ${q(r.kind)}, ${from}, ${to}, ${r.fromTime ? q(r.fromTime) : 'null'}, ${r.toTime ? q(r.toTime) : 'null'}, ` +
        `${r.with ? person(r.with) : 'null'}, ${q(r.reason)}, ${q(r.status ?? 'pending')}, ${decided ? person(f.actor) : 'null'}, ${decided ? "now() - interval '3 days'" : 'null'});`,
    );
  }
  // الرموز في جدول داخلي لا يمسحه demo_wipe: تُستبدل في كل إعادة ضبط
  for (const r of f.returns) {
    tasksOut.push(
      `insert into public.return_confirmations (company_id, site_id, user_id, break_at, requested_at, mode, method) values ` +
        `(${q(f.co)}, ${q(f.site)}, ${person(r.who)}, now() - interval '${r.breakAgo} minutes', now() - interval '${r.ago} minutes', ${q(r.mode)}, ${q(r.method)});`,
    );
  }
  for (const who of f.pins) {
    tasksOut.push(`select app.pin_store(${q(f.co)}, ${person(who)}, '2580');`);
  }
}
// ═══════════════════════════════════════════════════════════════════════════
// التواصل في العرض: تعليقات بأسباب تأخير وإشارة، إعلانات قرأها بعض الفريق فقط،
// وتقارير يومية محفوظة لآخر 7 أيام. عبر دوال القاعدة نفسها بحساب كل شخص. أسماء خيالية فقط.
// ═══════════════════════════════════════════════════════════════════════════
const COMMS = {
  '11111111-0000-4000-8000-000000000001': {
    comments: [
      {
        who: 'p-rafiq',
        task: 'كبسة لحم — غداء مخيم منى 12',
        reason: 'materials',
        body: 'الرز ما وصل مخزن المطبخ.',
        ago: 50,
      },
      {
        who: 'p-super',
        task: 'كبسة لحم — غداء مخيم منى 12',
        body: '@فيصل نحتاج 70 كغ رز لمخزن المطبخ الآن لو سمحت.',
        mentions: ['p-wh'],
        ago: 42,
      },
      {
        who: 'p-wh',
        task: 'كبسة لحم — غداء مخيم منى 12',
        body: 'تم التحويل، الرز في الطريق خلال 20 دقيقة.',
        ago: 35,
      },
      {
        who: 'p-rahim',
        task: 'تجهيز صواني السلطة',
        step: 2,
        body: 'الخس وصل ناقص صندوق، كمّلت بالموجود وبلّغت المستودع.',
        ago: 20,
      },
      {
        who: 'p-agus',
        task: 'إفطار مغلّف — مخيم منى 27',
        reason: 'equipment',
        body: 'آلة التغليف تحتاج ضبط الحرارة قبل البدء.',
        ago: 12,
      },
    ],
    announcements: [
      {
        by: 'p-owner',
        site: null,
        title: 'تغيير موعد توزيع الغداء',
        body: 'ابتداءً من اليوم يبدأ توزيع الغداء في مخيمات منى الساعة 12:30 بدل 12:00. رتّبوا التجهيز على هذا الأساس.',
        ago: 180,
        reads: ['p-super', 'p-manager', 'p-rahim', 'p-wh'],
      },
      {
        by: 'p-super',
        site: 'site-kitchen',
        title: 'إلزامي: الكمامة والقفازات في منطقة التحضير',
        body: 'بعد زيارة البلدية أمس: لا أحد يدخل منطقة التحضير بدون كمامة وقفازات. المخالفة تُسجَّل.',
        urgent: true,
        ago: 45,
        reads: ['p-rahim'],
      },
    ],
  },
  '11111111-0000-4000-8000-000000000003': {
    comments: [
      {
        who: 'g-irfan',
        task: 'فرز الطرود حسب المسار',
        body: 'طرود مسار الشمال أكثر من المعتاد اليوم، ممكن نتأخر ربع ساعة.',
        ago: 25,
      },
    ],
    announcements: [
      {
        by: 'g-owner',
        site: null,
        title: 'اجتماع الفريق الأحد',
        body: 'اجتماع قصير للفريق كله يوم الأحد الساعة 8:00 صباحاً في قاعة الاجتماعات بالمكتب الرئيسي.',
        ago: 240,
        reads: ['g-manager', 'g-super', 'g-sami'],
      },
    ],
  },
};

for (const [co, c] of Object.entries(COMMS)) {
  const sites = COMPANIES.find((x) => x.id === co)?.sites ?? {};
  const taskOf = (title) =>
    `(select id from public.tasks where company_id = ${q(co)} and title ->> 'ar' = ${q(title)} and (due_at at time zone app.company_tz(${q(co)}))::date = app.company_today(${q(co)}) order by due_at limit 1)`;
  tasksOut.push(`-- ── التواصل (${co}) ──`);
  tasksOut.push("select set_config('app.allow_message_cleanup', 'on', false);");
  for (const m of c.comments) {
    const mentions = (m.mentions ?? []).map(person).join(', ');
    tasksOut.push(claims(co, m.who));
    tasksOut.push(
      `select public.task_comment_add(${taskOf(m.task)}, ${m.body ? q(m.body) : 'null'}, ${m.step ?? 'null'}, null, ` +
        `${m.reason ? q(m.reason) : 'null'}, array[${mentions}]::uuid[], null);`,
    );
    tasksOut.push(
      `update public.task_comments set created_at = now() - interval '${m.ago} minutes' ` +
        `where id = (select max(id) from public.task_comments where author_id = ${person(m.who)});`,
    );
  }
  for (const a of c.announcements) {
    tasksOut.push(claims(co, a.by));
    tasksOut.push(
      `select public.announcement_post(${q(a.title)}, ${q(a.body)}, ${a.site ? q(sites[a.site]) : 'null'}, ${a.urgent ? 'true' : 'false'});`,
    );
    const id = `(select id from public.announcements where company_id = ${q(co)} and title = ${q(a.title)})`;
    tasksOut.push(
      `update public.announcements set created_at = now() - interval '${a.ago} minutes' where id = ${id};`,
    );
    for (const [i, who] of a.reads.entries()) {
      tasksOut.push(claims(co, who));
      tasksOut.push(`select public.announcement_ack(${id});`);
      tasksOut.push(
        `update public.announcement_reads set read_at = now() - interval '${Math.max(1, a.ago - 10 - i * 7)} minutes' ` +
          `where announcement_id = ${id} and user_id = ${person(who)};`,
      );
    }
  }
  tasksOut.push("select set_config('app.allow_message_cleanup', 'off', false);");
  tasksOut.push(`delete from public.push_outbox where company_id = ${q(co)};`);
}
// أسباب تأخير للمهام المتأخرة في الأسبوع الماضي (حتمية بـ hashtext) لتظهر في التقارير المحفوظة
tasksOut.push(
  'insert into public.task_comments (company_id, task_id, author_id, delay_reason, created_at) ' +
    "select t.company_id, t.id, t.assignee_id, (array['materials', 'equipment', 'previous_stage', 'staff', 'site_not_ready'])[1 + abs(hashtext(t.id::text)) % 5], " +
    "t.due_at + interval '3 minutes' from public.tasks t join public.companies c on c.id = t.company_id and c.is_demo " +
    "where t.assignee_id is not null and t.started_at > t.due_at + interval '5 minutes' " +
    'and (t.due_at at time zone app.company_tz(c.id))::date between app.company_today(c.id) - 7 and app.company_today(c.id) - 1;',
);
// التقارير اليومية المحفوظة لآخر 7 أيام لكل شركات العرض (من نفس دالة الحساب التي يستخدمها المؤقت)
tasksOut.push(
  'insert into public.daily_reports (company_id, day, summary, created_at) ' +
    "select c.id, app.company_today(c.id) - d, app.daily_report_compute(c.id, app.company_today(c.id) - d), now() - make_interval(days => d) + interval '1 hour' " +
    'from public.companies c cross join generate_series(1, 7) d where c.is_demo on conflict do nothing;',
);

tasksOut.push("select set_config('request.jwt.claims', '', false);");
tasksOut.push('drop table demo_map;');
tasksOut.push('');

// ═══════════════════════════════════════════════════════════════════════════
// كل بيانات العرض في دالة واحدة app.demo_reseed()، يستدعيها البذر المحلي وزر "إعادة ضبط العرض"
// والمؤقت الليلي (public.demo_reset يمسح أولاً). نفس الجمل، مع select → perform وكتلة السجل متداخلة.
// تعيد الأسماء والمواقع والإعدادات لقيم supabase/seed.sql (حدّثها هنا إن تغيّرت هناك).
const RESTORE = [
  `update public.companies set name = '{"ar": "مطابخ الضيافة المركزية", "en": "Diyafa Central Kitchens"}' where id = '11111111-0000-4000-8000-000000000001';`,
  `update public.companies set name = '{"ar": "المسار للتشغيل والصيانة", "en": "Al-Masar Operations & Maintenance"}' where id = '11111111-0000-4000-8000-000000000002';`,
  `update public.sites set lat = 21.3891, lng = 39.8579, radius_m = 150, boundary = null, active_from = null, active_to = null where id = '22222222-0000-4000-8000-000000000001';`,
  `update public.sites set lat = 21.4133, lng = 39.8933, radius_m = 120, boundary = null, active_from = current_date - 3, active_to = current_date + 9 where id = '22222222-0000-4000-8000-000000000002';`,
  `update public.sites set lat = 21.4166, lng = 39.8875, radius_m = 120, boundary = null, active_from = current_date - 3, active_to = current_date + 9 where id = '22222222-0000-4000-8000-000000000003';`,
  `update public.sites set lat = 21.42, lng = 39.82, radius_m = 250, boundary = null, active_from = null, active_to = null where id = '22222222-0000-4000-8000-000000000004';`,
  `update public.sites set lat = 21.40, lng = 39.80, radius_m = 200, boundary = null, active_from = null, active_to = null where id = '22222222-0000-4000-8000-000000000005';`,
  `update public.company_settings set logo_path = null, modules = default, attendance = default, field = default, terms = default, setup_done = '{site,items,template,team}' where company_id = '11111111-0000-4000-8000-000000000001';`,
  `update public.company_settings set logo_path = null, modules = default, attendance = default, field = default, setup_done = default, terms = '{"task": {"ar": "أمر عمل", "en": "Work order"}, "warehouse": {"ar": "مخزن القطع", "en": "Parts store"}, "site": {"ar": "المحطة", "en": "Station"}}' where company_id = '11111111-0000-4000-8000-000000000002';`,
  `update public.companies set name = '{"ar": "رِفاد للخدمات العامة", "en": "Rifad General Services"}' where id = '11111111-0000-4000-8000-000000000003';`,
  `update public.sites set lat = 21.54, lng = 39.17, radius_m = 120, boundary = null, active_from = null, active_to = null where id = '22222222-0000-4000-8000-000000000006';`,
  `update public.sites set lat = 21.50, lng = 39.24, radius_m = 250, boundary = null, active_from = null, active_to = null where id = '22222222-0000-4000-8000-000000000007';`,
  `update public.company_settings set logo_path = null, modules = '{"inventory": false, "readiness": true, "readings": false, "attendance": true, "shifts": true, "chat": true, "assets": false, "scheduling": true}', attendance = default, field = default, terms = default, setup_done = '{site,template,team}' where company_id = '11111111-0000-4000-8000-000000000003';`,
];

/** جمل البذر إلى جسم plpgsql: select في أول السطر → perform، وكتلة DO للسجل → كتلة متداخلة */
function toBody(lines) {
  // select يصير perform فقط إن بدأ جملة جديدة (لا تكملة insert … select على السطر التالي)
  let open = false;
  return lines
    .join('\n')
    .split('\n')
    .filter((l) => l !== 'do $hist$')
    .map((l) => {
      const out =
        !open && l.startsWith('select ')
          ? 'perform ' + l.slice(7)
          : l === 'end hist $hist$;'
            ? 'end hist;'
            : l;
      const t = l.trim();
      if (t && !t.startsWith('--'))
        open =
          !/;\s*$/.test(t) && !/^(begin|declare|loop|then|else)$/i.test(t) && !t.startsWith('<<');
      return out;
    })
    .map((l) => (l ? '  ' + l : l))
    .join('\n');
}

const demoFile = join(root, 'supabase/seed/demo.sql');
writeFileSync(
  demoFile,
  [
    '-- مولّد تلقائياً بـ scripts/gen-demo-seed.mjs من apps/web/demo — لا تعدّله يدوياً.',
    '-- بيانات شركات العرض الثلاث كاملة (المخزون، القوالب، المهام، المناوبات، المحادثات، الحضور، سجل 4 أسابيع) بتواريخ نسبية لليوم.',
    '-- public.demo_reset() يمسح بيانات العرض ثم يستدعي هذه الدالة (زر العرض + كل ليلة).',
    'create or replace function app.demo_reseed() returns void',
    "language plpgsql security definer set search_path = ''",
    'as $reseed$',
    'begin',
    toBody(RESTORE),
    toBody(out),
    toBody(tasksOut),
    'end;',
    '$reseed$;',
    'revoke execute on function app.demo_reseed() from public, anon, authenticated;',
    '',
    'select app.demo_reseed();',
    '',
  ].join('\n'),
);
console.log(`wrote ${demoFile}`);

// ── للسحابة: شركة العرض 3 لا تصلها البذور (--no-seed)، فملف واحد يُلصق في محرر SQL مرة واحدة ──
// المساعدات + صفوف رِفاد من seed.sql، ثم دالة العرض الجديدة، ثم إعادة ضبط العرض. معاملة واحدة: إن كانت الشركة موجودة يفشل كله بلا أثر.
{
  const seedSql = readFileSync(join(root, 'supabase/seed.sql'), 'utf8');
  const helpers = seedSql.slice(
    seedSql.indexOf('-- ينشئ مستخدماً'),
    seedSql.indexOf('-- ── شركة العرض 1'),
  );
  const general = seedSql.slice(
    seedSql.indexOf('-- ── شركة العرض 3'),
    seedSql.indexOf('-- @local-only'),
  );
  const reseed = readFileSync(demoFile, 'utf8').replace(/\nselect app\.demo_reseed\(\);\n*$/, '\n');
  const cloudFile = join(root, 'supabase/cloud/demo-general.sql');
  mkdirSync(dirname(cloudFile), { recursive: true });
  writeFileSync(
    cloudFile,
    [
      '-- مولّد تلقائياً بـ scripts/gen-demo-seed.mjs — لا تعدّله يدوياً. ليس من البذور المحلية.',
      '-- السحابة: يُلصق مرة واحدة في Supabase → SQL Editor بعد رفع هجرات المرحلة 17.',
      'begin;',
      helpers.trimEnd(),
      '',
      general.trimEnd(),
      '',
      reseed.trimEnd(),
      '',
      'select public.demo_reset(true);',
      'commit;',
      '',
    ].join('\n'),
  );
  console.log(`wrote ${cloudFile}`);
}
