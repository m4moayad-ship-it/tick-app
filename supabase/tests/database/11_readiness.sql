-- الجاهزية الكاملة: الحجز، النقص، النقل وإعادة الفحص، المعدات، التصاريح، المؤهلات، التجاوز، الخصم، الإلغاء.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('مالك', '+966500000111') as owner_u,
       tests.create_user('مشرف', '+966500000112') as super_u,
       tests.create_user('مؤهل', '+966500000113') as w1,
       tests.create_user('غير مؤهل', '+966500000114') as w2,
       tests.create_user('أمين', '+966500000115') as keeper
from tests.create_company('شركة الجاهزية') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(super_u, co, site, 'supervisor') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(w2, co, site, 'worker') from ctx;
select tests.add_member(keeper, co, site, 'warehouse_keeper') from ctx;
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- ── التجهيز (المالك) ───────────────────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
insert into public.warehouses (company_id, site_id, name, feeds_readiness) select co, site, '{"ar": "مخزن المطبخ"}', true from ctx;
insert into public.warehouses (company_id, site_id, name, feeds_readiness) select co, site, '{"ar": "الرئيسي"}', false from ctx;
insert into ids select 'store', id from public.warehouses where name ->> 'ar' = 'مخزن المطبخ' and company_id = (select co from ctx);
insert into ids select 'main', id from public.warehouses where name ->> 'ar' = 'الرئيسي' and company_id = (select co from ctx);
insert into ids select 'kg', id from public.units where company_id = (select co from ctx) and code = 'kg';
insert into public.items (company_id, name, unit_id) select co, '{"ar": "رز"}', (select v from ids where k = 'kg') from ctx;
insert into ids select 'rice', id from public.items where company_id = (select co from ctx);
select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'store'), 10, null, current_date + 30);
select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'main'), 100, null, current_date + 60);
insert into public.document_types (company_id, name) select co, '{"ar": "شهادة صحية"}' from ctx;
insert into ids select 'health', id from public.document_types where company_id = (select co from ctx);
insert into public.person_documents (company_id, user_id, type, doc_type_id, expires_at)
select co, w1, '{"ar": "شهادة صحية"}', (select v from ids where k = 'health'), current_date + 100 from ctx;
insert into public.assets (company_id, site_id, code, name, kind) select co, site, 'POT-1', '{"ar": "قدر 1"}', 'pot' from ctx;
insert into ids select 'pot1', id from public.assets where code = 'POT-1';

insert into ids select 'tpl', public.tpl_create('{"ar": "رز مطبوخ"}');
insert into ids select 'ver', id from public.template_versions where template_id = (select v from ids where k = 'tpl');
update public.template_versions set needs_final_photo = false, default_size = 1 where id = (select v from ids where k = 'ver');
insert into public.template_steps (company_id, version_id, position, title) select co, (select v from ids where k = 'ver'), 0, '{"ar": "اطبخ"}' from ctx;
insert into public.template_requirements (company_id, version_id, kind, item_id, qty_per_size, unit_id, position)
select co, (select v from ids where k = 'ver'), 'material', (select v from ids where k = 'rice'), 0.1, (select v from ids where k = 'kg'), 0 from ctx;
insert into public.template_requirements (company_id, version_id, kind, asset_kind, position) select co, (select v from ids where k = 'ver'), 'asset', 'pot', 1 from ctx;
insert into public.template_requirements (company_id, version_id, kind, doc_type_id, position) select co, (select v from ids where k = 'ver'), 'person_qualification', (select v from ids where k = 'health'), 2 from ctx;
insert into public.template_requirements (company_id, version_id, kind, label, position) select co, (select v from ids where k = 'ver'), 'permit', '{"ar": "تصريح عمل ساخن"}', 3 from ctx;
select public.tpl_publish((select v from ids where k = 'ver'));

-- ── المؤهلات ومنع الإسناد ──────────────────────────────────────────────────
select throws_ok(
  $$ select public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 hour', 50, (select w2 from ctx)) $$,
  '23514', 'assignee_not_qualified', 'a task cannot be assigned to someone without the required valid document'
);
insert into ids select 't1', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 hour', 50, (select w1 from ctx));
select is((select status from public.tasks where id = (select v from ids where k = 't1')), 'blocked', 'without a permit the task is blocked');
select is((select reason from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'permit'), 'permit_missing', 'the permit is reported missing');
select tests.act_as(owner_u, co) from ctx;
update public.person_documents set expires_at = current_date - 1 where user_id = (select w1 from ctx);
select public.task_reassign((select v from ids where k = 't1'), (select w1 from ctx));
select is((select reason from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'person_qualification'), 'document_expired', 'reassigning re-checks readiness at once (an expired document shows up)');
update public.person_documents set expires_at = current_date + 100 where user_id = (select w1 from ctx);
select public.task_check((select v from ids where k = 't1'));
select tests.act_as(owner_u, co) from ctx;
select is((select state from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'person_qualification'), 'met', 'the qualified worker meets the document requirement');
select is((select asset_id from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'asset'), (select v from ids where k = 'pot1'), 'a free pot of the required kind is picked');
select is((select count(*)::int from public.reservations where task_id = (select v from ids where k = 't1')), 0, 'nothing is reserved while blocked');

-- ── التصريح والحجز الذري ───────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok(
  $$ select public.task_record_permit((select id from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'permit'), 'P-1', now() + interval '8 hours') $$,
  '42501', null, 'a worker cannot record a permit'
);
select tests.act_as(super_u, co) from ctx;
select is(
  public.task_record_permit((select id from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'permit'), 'P-1', now() + interval '8 hours'),
  'ready', 'with the permit recorded the task becomes ready'
);
select is((select sum(qty) from public.reservations where task_id = (select v from ids where k = 't1')), 5::numeric, '5 kg is reserved for it');

-- ── مهمة ثانية: المتاح = الموجود − محجوز غيرها، والمعدة مشغولة ─────────────────
select tests.act_as(owner_u, co) from ctx;
insert into ids select 't2', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '2 hours', 80, (select w1 from ctx));
select is((select shortage from public.task_requirements where task_id = (select v from ids where k = 't2') and kind = 'material'), 3::numeric, 'only 5 of 8 kg are free, so 3 kg is short');
select is((select reason from public.task_requirements where task_id = (select v from ids where k = 't2') and kind = 'asset'), 'in_use', 'the only pot is held by the ready task');
select is((select qty from public.shortage_requests where task_id = (select v from ids where k = 't2') and status = 'open'), 3::numeric, 'a shortage request is opened for the warehouse');

-- الصرف لا يمس المحجوز
select tests.act_as(keeper, co) from ctx;
select throws_ok(
  $$ select public.inv_issue((select v from ids where k = 'rice'), (select v from ids where k = 'store'), 6) $$,
  '23514', 'insufficient_stock', 'stock reserved for a task cannot be issued to anything else'
);

-- النقل من الرئيسي يعيد فحص المهام المنتظرة فوراً ويحل النقص
select public.inv_transfer((select v from ids where k = 'rice'), (select v from ids where k = 'main'), (select v from ids where k = 'store'), 10);
select is((select state from public.task_requirements where task_id = (select v from ids where k = 't2') and kind = 'material'), 'met', 'transferring 10 kg to the store re-checks the waiting task at once');
select is((select status from public.shortage_requests where task_id = (select v from ids where k = 't2')), 'resolved', 'and resolves its shortage request');
select is(
  (select sum(qty) from public.stock_movements where item_id = (select v from ids where k = 'rice') and kind = 'transfer'),
  0::numeric, 'a transfer is one movement out and one in'
);

-- معدة ثانية تُضاف فتعاد جدولة الفحص
select tests.act_as(owner_u, co) from ctx;
insert into public.assets (company_id, site_id, code, name, kind) select co, site, 'POT-2', '{"ar": "قدر 2"}', 'pot' from ctx;
select tests.act_as_admin();
select is((select count(*)::int from public.readiness_jobs where task_id = (select v from ids where k = 't2')), 1, 'a new pot queues the waiting task for a re-check');
select app.process_readiness_jobs();
select is((select reason from public.task_requirements where task_id = (select v from ids where k = 't2') and kind = 'asset'), 'ok', 'the queued re-check finds the new pot');

-- ── عطل المعدة والتجاوز ────────────────────────────────────────────────────
select tests.act_as(w2, co) from ctx;
select lives_ok($$ select public.asset_report((select v from ids where k = 'pot1'), 'fault', 'المقبض مكسور') $$, 'any team member can report a fault');
select tests.act_as_admin();
select is(
  (select a.code from public.task_requirements r join public.assets a on a.id = r.asset_id where r.task_id = (select v from ids where k = 't1') and r.kind = 'asset'),
  'POT-2', 'the ready task moves to the other free pot by itself'
);
select tests.act_as(w2, co) from ctx;
select public.asset_report((select id from public.assets where code = 'POT-2'), 'fault', 'تسريب');
select tests.act_as_admin();
select is((select status from public.tasks where id = (select v from ids where k = 't1')), 'blocked', 'the ready task loses its broken pot and is blocked');
select is((select count(*)::int from public.reservations where task_id = (select v from ids where k = 't1')), 0, 'and its reservation is released');

select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.task_override((select v from ids where k = 't1'), 'emergency', 'عاجل') $$, '42501', null, 'a worker cannot override');
select tests.act_as(super_u, co) from ctx;
select throws_ok($$ select public.task_override((select v from ids where k = 't1'), 'small') $$, '23514', 'reason_required', 'an override needs a written note');
select lives_ok($$ select public.task_override((select v from ids where k = 't1'), 'substitute', 'نستخدم قدر المخيم') $$, 'the supervisor overrides with a reason');
select is((select status from public.tasks where id = (select v from ids where k = 't1')), 'ready', 'the overridden task is ready');
select is((select sum(qty) from public.reservations where task_id = (select v from ids where k = 't1')), 5::numeric, 'it reserves only what is actually available');

-- ── الخصم عند الإكمال ─────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select public.task_start((select v from ids where k = 't1'));
select public.task_complete_step((select v from ids where k = 't1'), 0);
select public.task_submit((select v from ids where k = 't1'));
select tests.act_as(super_u, co) from ctx;
select is(public.task_approve((select v from ids where k = 't1')), 'completed', 'the task is approved and completed');
select is(
  (select sum(qty) from public.stock_movements where task_id = (select v from ids where k = 't1') and kind = 'consume'),
  -5::numeric, 'completion consumes exactly the reserved 5 kg from the ledger'
);
select is((select count(*)::int from public.reservations where task_id = (select v from ids where k = 't1')), 0, 'and clears its reservations');

-- ── الإلغاء يفك الحجز، ومهمة المجموعة لا يلتقطها غير مؤهل ─────────────────────
select public.task_record_permit((select id from public.task_requirements where task_id = (select v from ids where k = 't2') and kind = 'permit'), 'P-2', now() + interval '8 hours');
select public.task_cancel((select v from ids where k = 't2'), 'not_needed');
select is((select count(*)::int from public.reservations where task_id = (select v from ids where k = 't2')), 0, 'cancelling releases the reservations');

select tests.act_as(owner_u, co) from ctx;
insert into ids select 't3', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '3 hours', 10, null,
  (select id from public.roles where company_id = (select co from ctx) and key = 'worker'));
select tests.act_as(w2, co) from ctx;
select throws_ok($$ select public.task_start((select v from ids where k = 't3')) $$, '23514', 'assignee_not_qualified', 'an unqualified worker cannot pick up a group task');

select * from finish();
rollback;
