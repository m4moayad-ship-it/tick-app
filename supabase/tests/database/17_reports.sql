-- التقارير: أرقام صحيحة من بيانات معروفة، سبب التوقف يُحفظ، الصلاحية، عزل الشركة والموقع.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create temp table ctx as
select a.company_id as co, a.site_id as site, b.company_id as co_b, b.site_id as site_b,
       tests.create_user('مالك', '+966500000171') as owner_u,
       tests.create_user('عامل', '+966500000172') as w1,
       tests.create_user('مالك ب', '+966500000173') as owner_b
from tests.create_company('شركة التقارير') a, tests.create_company('شركة أخرى') b;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(owner_b, co_b, site_b, 'owner') from ctx;
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- قالب بخطوة فيها قراءة حرارة 0–5
select tests.act_as(owner_u, co) from ctx;
insert into ids select 'tpl', public.tpl_create('{"ar": "تبريد"}');
insert into public.template_steps (company_id, version_id, position, title, form)
select co, (select id from public.template_versions where template_id = (select v from ids where k = 'tpl')), 0, '{"ar": "قس الحرارة"}',
  '[{"id": "temp", "type": "number", "label": {"ar": "الحرارة"}, "unit": "°C", "min": 0, "max": 5}]' from ctx;
update public.template_versions set needs_final_photo = false where template_id = (select v from ids where k = 'tpl');
select public.tpl_publish((select id from public.template_versions where template_id = (select v from ids where k = 'tpl')));
insert into ids select 'a', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 day', null, (select w1 from ctx));
insert into ids select 'b', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 day', null, (select w1 from ctx));
insert into ids select 'c', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 day', null, (select w1 from ctx));
insert into ids select 'today', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 hour', null, (select w1 from ctx));

-- التاريخ: أ بدأت بعد 3 دقائق وأُنجزت، ب بعد 40 دقيقة، ج لم تبدأ وفات موعدها (قبل يومين، 10 صباحاً بتوقيت الشركة)
select tests.act_as_admin();
create temp table d as select ((app.company_today((select co from ctx)) - 2) + time '10:00') at time zone 'Asia/Riyadh' as due;
update public.tasks set due_at = (select due from d), status = 'completed', started_at = (select due from d) + interval '3 minutes',
  completed_at = (select due from d) + interval '1 hour' where id = (select v from ids where k = 'a');
update public.tasks set due_at = (select due from d), status = 'in_progress', started_at = (select due from d) + interval '40 minutes',
  override_at = (select due from d) - interval '1 hour', override_by = (select owner_u from ctx), override_reason = 'emergency'
where id = (select v from ids where k = 'b');
update public.tasks set due_at = (select due from d), status = 'ready' where id = (select v from ids where k = 'c');
-- مهمة اليوم: ظهر اليوم بتوقيت الشركة (لا now() + ساعة، فبعد 11 مساءً بتوقيت الرياض تقع في الغد)
update public.tasks set due_at = (app.company_today((select co from ctx)) + time '12:00') at time zone 'Asia/Riyadh'
where id = (select v from ids where k = 'today');
-- قراءة خارج النطاق في أ
update public.task_steps set status = 'done', done_at = (select due from d) + interval '20 minutes', "values" = '{"temp": 9}', out_of_range = '{temp}'
where task_id = (select v from ids where k = 'a');
-- توقف أ ساعتين بسبب نقص مواد، ثم عاد
insert into public.task_events (company_id, task_id, kind, from_status, to_status, data, at)
select co, (select v from ids where k = 'a'), 'transition', 'checking', 'blocked', '{"missing": ["material"]}', (select due from d) - interval '4 hours' from ctx;
insert into public.task_events (company_id, task_id, kind, from_status, to_status, at)
select co, (select v from ids where k = 'a'), 'transition', 'blocked', 'checking', (select due from d) - interval '2 hours' from ctx;
-- نقص حُل قبل الموعد بعد 3 ساعات من فتحه
insert into public.items (company_id, name, unit_id) select co, '{"ar": "رز"}', (select id from public.units where company_id = co and code = 'kg') from ctx;
insert into public.task_requirements (company_id, task_id, kind, item_id, qty, state)
select co, (select v from ids where k = 'a'), 'material', (select id from public.items where company_id = co), 5, 'met' from ctx;
insert into public.shortage_requests (company_id, task_id, requirement_id, item_id, site_id, qty, status, created_at, resolved_at)
select co, (select v from ids where k = 'a'), (select id from public.task_requirements where task_id = (select v from ids where k = 'a')),
  (select id from public.items where company_id = co), site, 5, 'resolved', (select due from d) - interval '5 hours', (select due from d) - interval '2 hours' from ctx;

-- ── سبب التوقف يُحفظ تلقائياً مع الحدث ───────────────────────────────────────────
insert into public.task_requirements (company_id, task_id, kind, state)
select co, (select v from ids where k = 'c'), 'site_check', 'missing' from ctx;
insert into public.task_events (company_id, task_id, kind, from_status, to_status)
select co, (select v from ids where k = 'c'), 'transition', 'checking', 'blocked' from ctx;
select is((select data -> 'missing' from public.task_events where task_id = (select v from ids where k = 'c') and to_status = 'blocked'),
  '["site_check"]'::jsonb, 'a block records which requirements were missing');
select is((select data -> 'missing' from public.task_events where task_id = (select v from ids where k = 'a') and to_status = 'blocked'),
  '["material"]'::jsonb, 'and keeps a reason already given');

-- ── الأرقام ─────────────────────────────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
create temp table r as select
  public.report_compliance(app.company_today((select co from ctx)) - 3, app.company_today((select co from ctx)) - 1) as comp,
  public.report_delays(app.company_today((select co from ctx)) - 3, app.company_today((select co from ctx)) - 1) as del,
  public.report_blockage(app.company_today((select co from ctx)) - 3, app.company_today((select co from ctx)) - 1) as blk,
  public.report_overrides(app.company_today((select co from ctx)) - 3, app.company_today((select co from ctx)) - 1) as ovr,
  public.report_out_of_range(app.company_today((select co from ctx)) - 3, app.company_today((select co from ctx)) - 1) as oor,
  public.report_roi(app.company_today((select co from ctx)) - 3, app.company_today((select co from ctx)) - 1) as roi;
grant select on r to authenticated;

select is((select comp ->> 'due' from r)::int, 3, 'three tasks were due in the period');
select is((select comp ->> 'on_time' from r)::int, 1, 'one started on time (within 5 minutes)');
select is((select comp ->> 'completed' from r)::int, 1, 'one was completed');
select is((select (d ->> 'due')::int from r, jsonb_array_elements(comp -> 'days') d where d ->> 'day' = (app.company_today((select co from ctx)) - 2)::text), 3,
  'the daily series puts them on their day');
select is((select del -> 'buckets' ->> 'm60' from r)::int, 1, 'the 40-minute late start falls in 30–60');
select is((select del ->> 'not_started_overdue' from r)::int, 1, 'the unstarted overdue task is counted');
select is((select blk ->> 'hours' from r)::numeric, 2.0, 'two hours blocked');
select is((select x ->> 'reason' from r, jsonb_array_elements(blk -> 'reasons') x where x ->> 'reason' = 'material'), 'material', 'attributed to missing materials');
select is((select ovr ->> 'total' from r)::int, 1, 'one override in the period');
select is((select ovr -> 'people' -> 0 -> 'reasons' ->> 'emergency' from r)::int, 1, 'by the owner, for an emergency');
select is((select oor ->> 'total' from r)::int, 1, 'one reading out of range');
select is((select oor -> 'rows' -> 0 ->> 'value' from r), '9', 'with the value that was entered');
select is((select roi ->> 'avoided_hours' from r)::numeric, 3.0, 'a shortage fixed 3 hours before the start avoided 3 hours of downtime');
select is((select roi ->> 'protected_tasks' from r)::int, 1, 'and protected one task');

select is((public.ops_snapshot() ->> 'total')::int, 1, 'the live snapshot counts today''s task only');

-- ── الصلاحية والعزل ─────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.report_compliance(current_date - 3, current_date) $$, '42501', null, 'a worker cannot open reports');
select tests.act_as(owner_b, co_b) from ctx;
select is((public.report_compliance(app.company_today((select co_b from ctx)) - 3, app.company_today((select co_b from ctx))) ->> 'due')::int, 0,
  'another company sees none of these tasks');
select throws_ok(format($$ select public.report_delays(current_date - 3, current_date, %L) $$, (select site from ctx)), '42501', null,
  'nor can it filter by a site that is not theirs');

select * from finish();
rollback;
