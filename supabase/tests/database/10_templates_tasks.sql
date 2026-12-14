-- القوالب والمهام: الإصدارات، النسخ للمهمة، الجاهزية، الخطوات والنماذج، الصور، سلسلة الاعتماد، الرفض، العزل.
begin;
create extension if not exists pgtap with schema extensions;
select plan(54);

create temp table ctx as
select a.company_id as co, a.site_id as site, b.company_id as co_b, b.site_id as site_b,
       tests.create_user('مالك', '+966500000101') as owner_u,
       tests.create_user('مدير', '+966500000102') as manager_u,
       tests.create_user('مشرف', '+966500000103') as super_u,
       tests.create_user('موظف1', '+966500000104') as w1,
       tests.create_user('موظف2', '+966500000105') as w2,
       tests.create_user('مالك ب', '+966500000106') as owner_b
from tests.create_company('شركة المهام') a, tests.create_company('شركة أخرى') b;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(manager_u, co, site, 'branch_manager') from ctx;
select tests.add_member(super_u, co, site, 'supervisor') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(w2, co, site, 'worker') from ctx;
select tests.add_member(owner_b, co_b, site_b, 'owner') from ctx;

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- مخزون: رز 10 كغ في مخزن يغذّي الجاهزية
select tests.act_as(owner_u, co) from ctx;
insert into public.warehouses (company_id, site_id, name) select co, site, '{"ar": "مخزن"}' from ctx;
insert into ids select 'wh', id from public.warehouses where company_id = (select co from ctx);
insert into ids select 'kg', id from public.units where company_id = (select co from ctx) and code = 'kg';
insert into ids select 'g', id from public.units where company_id = (select co from ctx) and code = 'g';
insert into public.items (company_id, name, unit_id) select co, '{"ar": "رز"}', (select v from ids where k = 'kg') from ctx;
insert into ids select 'rice', id from public.items where company_id = (select co from ctx);
select public.inv_receive((select v from ids where k = 'rice'), (select v from ids where k = 'wh'), 10);
insert into ids select 'super_role', id from public.roles where company_id = (select co from ctx) and key = 'supervisor';
insert into ids select 'manager_role', id from public.roles where company_id = (select co from ctx) and key = 'branch_manager';
insert into ids select 'worker_role', id from public.roles where company_id = (select co from ctx) and key = 'worker';

-- ── القوالب والإصدارات ─────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.tpl_create('{"ar": "س"}') $$, '42501', null, 'a worker cannot create templates');

select tests.act_as(manager_u, co) from ctx;
insert into ids select 'tpl', public.tpl_create('{"ar": "كبسة", "en": "Kabsa"}');
insert into ids select 'v1', id from public.template_versions where template_id = (select v from ids where k = 'tpl');
update public.template_versions set size_unit = '{"ar": "شخص", "en": "person"}', default_size = 100,
  approval_chain = array[(select v from ids where k = 'super_role'), (select v from ids where k = 'manager_role')]
where id = (select v from ids where k = 'v1');
select throws_ok(
  $$ select public.tpl_publish((select v from ids where k = 'v1')) $$,
  '23514', 'no_steps', 'a template without steps cannot be published'
);
select throws_ok(
  $$ insert into public.template_steps (company_id, version_id, position, title, form)
     select co, (select v from ids where k = 'v1'), 0, '{"ar": "خطوة"}', '[{"id": "temp", "type": "number"}]' from ctx $$,
  '23514', null, 'a form field without a label is rejected'
);
insert into public.template_steps (company_id, version_id, position, title, needs_photo, form)
select co, (select v from ids where k = 'v1'), 0, '{"ar": "قِس الحرارة"}', true,
  '[{"id": "temp", "type": "number", "label": {"ar": "الحرارة"}, "unit": "°C", "min": 0, "max": 5},
    {"id": "shift", "type": "select", "label": {"ar": "المناوبة"}, "options": [{"id": "am", "label": {"ar": "صباحية"}}]}]'
from ctx;
insert into public.template_steps (company_id, version_id, position, title, form)
select co, (select v from ids where k = 'v1'), 1, '{"ar": "قائمة الإغلاق"}',
  '[{"id": "list", "type": "checklist", "label": {"ar": "تحقق"}, "items": [{"id": "gas", "label": {"ar": "الغاز"}}, {"id": "door", "label": {"ar": "الباب"}}]}]'
from ctx;
-- 50 غ رز لكل شخص ← 100 شخص = 5 كغ
insert into public.template_requirements (company_id, version_id, kind, item_id, qty_per_size, unit_id)
select co, (select v from ids where k = 'v1'), 'material', (select v from ids where k = 'rice'), 50, (select v from ids where k = 'g') from ctx;
insert into public.template_requirements (company_id, version_id, kind, label, position)
select co, (select v from ids where k = 'v1'), 'site_check', '{"ar": "الشفاط يعمل"}', 1 from ctx;
insert into public.template_requirements (company_id, version_id, kind, label, position)
select co, (select v from ids where k = 'v1'), 'condition_photo', '{"ar": "القدر نظيف"}', 2 from ctx;
select lives_ok($$ select public.tpl_publish((select v from ids where k = 'v1')) $$, 'a manager publishes a draft');
select throws_ok(
  $$ update public.template_steps set title = '{"ar": "تعديل"}' where version_id = (select v from ids where k = 'v1') $$,
  '42501', 'version_locked', 'a published version cannot be edited'
);
insert into ids select 'v2', public.tpl_new_draft((select v from ids where k = 'tpl'));
select is((select count(*)::int from public.template_steps where version_id = (select v from ids where k = 'v2')), 2, 'a new draft copies the published steps');
select is((select version from public.template_versions where id = (select v from ids where k = 'v2')), 2, 'and gets the next version number');
select lives_ok(
  format($q$ select public.tpl_save_draft(%L, '{"ar": "كبسة 2"}', '{"default_size": 50, "approval_chain": []}',
    '[{"title": {"ar": "خطوة وحيدة"}, "needs_photo": false, "form": []}]', '[]') $q$, (select v from ids where k = 'v2')),
  'a draft is saved in one operation'
);
select throws_ok(
  format($q$ select public.tpl_save_draft(%L, '{"ar": "س"}', '{}', '[]', '[]') $q$, (select v from ids where k = 'v1')),
  '42501', 'version_locked', 'a published version cannot be overwritten'
);

-- ── إنشاء المهمة: نسخ الإصدار والحجم والجاهزية ──────────────────────────────
select tests.act_as(super_u, co) from ctx;
select throws_ok(
  $$ select public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '2 hours', null, (select w1 from ctx)) $$,
  '42501', null, 'a supervisor cannot create tasks'
);
select tests.act_as(owner_u, co) from ctx;
insert into ids select 't1', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '2 hours', null, (select w1 from ctx));
select is((select code from public.tasks where id = (select v from ids where k = 't1')), 'T-0001', 'tasks get a readable company code');
select is((select qty from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'material'), 5.000::numeric, '50 g per person × 100 people = 5 kg');
select is((select status from public.tasks where id = (select v from ids where k = 't1')), 'checking', 'with stock but pending checks the task is checking');
select is((select count(*)::int from public.task_steps where task_id = (select v from ids where k = 't1')), 2, 'the steps are copied into the task');
insert into ids select 't_big', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '3 hours', 300, (select w1 from ctx));
select is((select status from public.tasks where id = (select v from ids where k = 't_big')), 'blocked', 'a size needing 15 kg with 10 in stock is blocked');
select is((select shortage from public.task_requirements where task_id = (select v from ids where k = 't_big') and kind = 'material'), 5.000::numeric, 'and records the 5 kg shortage');

-- ── الجاهزية: فحص الموقع وصورة النظافة ─────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok(
  $$ select public.task_start((select v from ids where k = 't1')) $$,
  '23514', 'not_ready', 'a task cannot start before it is ready'
);
select throws_ok(
  $$ select public.task_confirm_requirement((select id from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'site_check')) $$,
  '42501', null, 'a worker cannot confirm a site check'
);
select lives_ok(
  format($$ select public.task_register_photo(%L, 'condition', %L, %L, 'ffffffffffffffff', now()) $$,
    (select v from ids where k = 't1'), (select co from ctx) || '/' || (select v from ids where k = 't1') || '/c1.jpg', repeat('a', 64)),
  'the worker registers a cleanliness photo'
);
select throws_ok(
  format($$ select public.task_register_photo(%L, 'step', %L, %L, '0000000000000000', now()) $$,
    (select v from ids where k = 't1'), (select co_b from ctx) || '/x/evil.jpg', repeat('b', 64)),
  '23514', 'invalid_path', 'a photo path outside this task is refused'
);
select is(
  public.task_confirm_requirement(
    (select id from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'condition_photo'),
    (select id from public.task_photos where task_id = (select v from ids where k = 't1') and purpose = 'condition')),
  'checking', 'the photo is linked, the site check is still pending'
);
select tests.act_as(super_u, co) from ctx;
select is(
  public.task_confirm_requirement((select id from public.task_requirements where task_id = (select v from ids where k = 't1') and kind = 'site_check')),
  'ready', 'the supervisor confirms the site check and the task becomes ready'
);

-- ── التنفيذ: المنفذ فقط، بالترتيب، والنموذج ─────────────────────────────────
select tests.act_as(w2, co) from ctx;
select throws_ok($$ select public.task_start((select v from ids where k = 't1')) $$, '42501', 'not_assignee', 'another worker cannot start my task');
select tests.act_as(w1, co) from ctx;
select lives_ok($$ select public.task_start((select v from ids where k = 't1')) $$, 'the assignee starts with the hold button');
select is((select status from public.tasks where id = (select v from ids where k = 't1')), 'in_progress', 'the task is in progress');
select throws_ok(
  $$ select public.task_complete_step((select v from ids where k = 't1'), 1, '{"list": ["gas", "door"]}') $$,
  '23514', 'step_out_of_order', 'steps are done in order'
);
select public.task_register_photo((select v from ids where k = 't1'), 'step', (select co from ctx) || '/' || (select v from ids where k = 't1') || '/s0.jpg', repeat('c', 64), '0f0f0f0f0f0f0f0f', now(), 0);
select throws_ok(
  format($$ select public.task_complete_step(%L, 0, '{"temp": 3, "shift": "night"}', %L) $$,
    (select v from ids where k = 't1'), (select id from public.task_photos where path like '%s0.jpg')),
  '23514', 'invalid_form', 'a choice outside the list is rejected'
);
select is(
  public.task_complete_step((select v from ids where k = 't1'), 0, '{"temp": 9, "shift": "am"}', (select id from public.task_photos where path like '%s0.jpg')) -> 'out_of_range',
  '["temp"]'::jsonb, 'a temperature above the allowed range is accepted but flagged'
);
select is((select flagged from public.tasks where id = (select v from ids where k = 't1')), true, 'and stops the task for the supervisor');
select throws_ok(
  $$ select public.task_complete_step((select v from ids where k = 't1'), 1, '{"list": ["gas", "door"]}') $$,
  '23514', 'task_flagged', 'no further steps until the supervisor reviews it'
);
select tests.act_as(super_u, co) from ctx;
select lives_ok($$ select public.task_clear_flag((select v from ids where k = 't1'), 'أعيد التبريد وقيست 4') $$, 'the supervisor reviews and clears it with a note');
select tests.act_as(w1, co) from ctx;
select throws_ok(
  $$ select public.task_complete_step((select v from ids where k = 't1'), 1, '{"list": ["gas"]}') $$,
  '23514', 'invalid_form', 'a required checklist needs every item'
);
select lives_ok($$ select public.task_complete_step((select v from ids where k = 't1'), 1, '{"list": ["gas", "door"]}') $$, 'the checklist step completes');
select throws_ok($$ select public.task_submit((select v from ids where k = 't1')) $$, '23514', 'photo_required', 'submitting needs the final photo');
select public.task_register_photo((select v from ids where k = 't1'), 'final', (select co from ctx) || '/' || (select v from ids where k = 't1') || '/final.jpg', repeat('d', 64), 'f0f0f0f0f0f0f0f0', now());
select lives_ok(
  format($$ select public.task_submit(%L, %L) $$, (select v from ids where k = 't1'), (select id from public.task_photos where path like '%final.jpg')),
  'the worker submits for approval'
);

-- ── كشف تكرار الصور ────────────────────────────────────────────────────────
select isnt(
  public.task_register_photo((select v from ids where k = 't1'), 'field', (select co from ctx) || '/' || (select v from ids where k = 't1') || '/again.jpg', repeat('d', 64), '0000000000000000', now()) ->> 'duplicate_of',
  null, 'the same image uploaded again is detected as a duplicate'
);
select isnt(
  public.task_register_photo((select v from ids where k = 't1'), 'field', (select co from ctx) || '/' || (select v from ids where k = 't1') || '/near.jpg', repeat('e', 64), 'f0f0f0f0f0f0f0f1', now()) ->> 'duplicate_of',
  null, 'a near-identical image (1 bit apart) is detected as a duplicate'
);

-- ── سلسلة الاعتماد: المشرف ثم مدير الفرع ───────────────────────────────────
select throws_ok($$ select public.task_approve((select v from ids where k = 't1')) $$, '42501', null, 'a worker cannot approve');
select tests.act_as(manager_u, co) from ctx;
select throws_ok($$ select public.task_approve((select v from ids where k = 't1')) $$, '42501', null, 'level 1 belongs to the supervisor, not the manager');
select tests.act_as(super_u, co) from ctx;
select is(public.task_approve((select v from ids where k = 't1')), 'next_level', 'the supervisor approves level 1');
select throws_ok($$ select public.task_approve((select v from ids where k = 't1')) $$, '42501', null, 'the supervisor cannot also approve level 2');
select tests.act_as(manager_u, co) from ctx;
select is(public.task_approve((select v from ids where k = 't1')), 'completed', 'the manager approves the last level and the task completes');

-- ── الرفض يرجع لخطوة يحددها المعتمد ────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
insert into ids select 't2', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '4 hours', 10, null, (select v from ids where k = 'worker_role'));
select is((select assignee_id from public.tasks where id = (select v from ids where k = 't2')), null, 'a group task has no single assignee yet');
-- تجهيز سريع للمهمة الثانية حتى الإرسال (كمدير قاعدة)
select tests.act_as_admin();
update public.task_requirements set confirmed_at = now(), photo_id = (select id from public.task_photos limit 1) where task_id = (select v from ids where k = 't2');
select tests.act_as(w2, co) from ctx;
select lives_ok($$ select public.task_start((select v from ids where k = 't2')) $$, 'any worker of the role picks up a group task');
select is((select assignee_id from public.tasks where id = (select v from ids where k = 't2')), (select w2 from ctx), 'and becomes its assignee');
select public.task_register_photo((select v from ids where k = 't2'), 'step', (select co from ctx) || '/' || (select v from ids where k = 't2') || '/a.jpg', repeat('1', 64), '1234123412341234', now(), 0);
select public.task_complete_step((select v from ids where k = 't2'), 0, '{"temp": 3, "shift": "am"}', (select id from public.task_photos where path like '%' || (select v from ids where k = 't2') || '/a.jpg'));
select public.task_complete_step((select v from ids where k = 't2'), 1, '{"list": ["gas", "door"]}');
select public.task_register_photo((select v from ids where k = 't2'), 'final', (select co from ctx) || '/' || (select v from ids where k = 't2') || '/f.jpg', repeat('2', 64), '9876987698769876', now());
select public.task_submit((select v from ids where k = 't2'), (select id from public.task_photos where path like '%' || (select v from ids where k = 't2') || '/f.jpg'));
select tests.act_as(super_u, co) from ctx;
select throws_ok($$ select public.task_reject((select v from ids where k = 't2'), '', 1) $$, '23514', 'reason_required', 'rejecting needs a reason');
select lives_ok($$ select public.task_reject((select v from ids where k = 't2'), 'photo_unclear', 1, 'صوّر القائمة كاملة') $$, 'the supervisor rejects back to step 2');
select is(
  (select array_agg(status order by position) from public.task_steps where task_id = (select v from ids where k = 't2')),
  array['done', 'pending'], 'only the chosen step and the ones after it are reopened'
);

-- ── إعادة الإسناد ──────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.task_reassign((select v from ids where k = 't_big'), (select w2 from ctx)) $$, '42501', null, 'a worker cannot reassign tasks');
select tests.act_as(super_u, co) from ctx;
select public.task_reassign((select v from ids where k = 't_big'), (select w2 from ctx), null, 'رفيق في إجازة');
select is((select assignee_id from public.tasks where id = (select v from ids where k = 't_big')), (select w2 from ctx), 'the supervisor reassigns a task and it is logged');

-- ── الأحداث إضافة فقط، والعزل ──────────────────────────────────────────────
select tests.act_as_admin();
select throws_ok(
  $$ delete from public.task_events where task_id = (select v from ids where k = 't1') $$,
  '42501', 'task_events is append-only', 'task history cannot be deleted'
);
select is((select count(*)::int from public.task_transitions), 16, 'the transition table has the 16 transitions of the domain model');
select tests.act_as(owner_b, co_b) from ctx;
select is((select count(*)::int from public.tasks where company_id = (select co from ctx)), 0, 'another company sees none of the tasks');
select throws_ok($$ select public.task_start((select v from ids where k = 't2')) $$, 'P0002', 'task_not_found', 'and cannot act on them');

select * from finish();
rollback;
