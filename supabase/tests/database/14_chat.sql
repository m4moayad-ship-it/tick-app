-- المحادثات والإشعارات: الوصول، الإرسال، غير المقروء والتسليم، الكتم والتفضيلات وساعات الهدوء،
-- المباشرة، رسائل النظام، وصندوق الجوال الصادر.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

create temp table ctx as
select c.company_id as co, c.site_id as site,
       tests.create_user('مالك', '+966500000141') as owner_u,
       tests.create_user('مشرف', '+966500000142') as super_u,
       tests.create_user('عامل 1', '+966500000143') as w1,
       tests.create_user('عامل 2', '+966500000144') as w2,
       tests.create_user('عامل موقع آخر', '+966500000145') as w3
from tests.create_company('شركة المحادثات') c;
grant select on ctx to authenticated;
insert into public.sites (company_id, name) select co, '{"ar": "الموقع الثاني"}' from ctx;
alter table ctx add column site2 uuid;
update ctx set site2 = (select id from public.sites where name ->> 'ar' = 'الموقع الثاني' and company_id = ctx.co);
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(super_u, co, site, 'supervisor') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(w2, co, site, 'worker') from ctx;
select tests.add_member(w3, co, site2, 'worker') from ctx;
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
insert into ids select 'site_conv', id from public.conversations where site_id = (select site from ctx) and kind = 'site';
insert into ids select 'site2_conv', id from public.conversations where site_id = (select site2 from ctx) and kind = 'site';
-- أجهزة مشتركة (الإشعار لا يُوضع في الصادر لمن لا جهاز له)
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
select u, 'https://push.example/' || u, repeat('B', 87), repeat('a', 22) from ctx, unnest(array[w1, w2, super_u, owner_u]) u;

-- ── المحادثات تُنشأ تلقائياً، والوصول بالموقع ───────────────────────────────────
select isnt((select v from ids where k = 'site2_conv'), null, 'a new site gets its conversation automatically');
select tests.act_as(w1, co) from ctx;
select ok(exists (select 1 from public.conversations where id = (select v from ids where k = 'site_conv')), 'a site member sees the site conversation');
select ok(not exists (select 1 from public.conversations where id = (select v from ids where k = 'site2_conv')), 'but not another site''s conversation');
select throws_ok($$ select public.chat_send((select v from ids where k = 'site2_conv'), 'مرحبا') $$, '42501', null, 'and cannot write in it');
select tests.act_as(owner_u, co) from ctx;
select ok(exists (select 1 from public.conversations where id = (select v from ids where k = 'site2_conv')), 'the owner sees every site');

-- ── الإرسال ─────────────────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.chat_send((select v from ids where k = 'site_conv'), '   ') $$, '23514', 'message_empty', 'an empty message is refused');
create temp table msg (k text primary key, id bigint);
grant all on msg to authenticated;
insert into msg select 'm1', public.chat_send((select v from ids where k = 'site_conv'), 'وصل الرز؟ @عامل', null,
  array[(select w2 from ctx), (select w3 from ctx)], false, '00000000-0000-4000-8000-0000000000a1');
select is(public.chat_send((select v from ids where k = 'site_conv'), 'وصل الرز؟ @عامل', null, '{}', false, '00000000-0000-4000-8000-0000000000a1'),
  (select id from msg where k = 'm1'), 'resending with the same client id returns the same message');
select is((select mentions from public.messages where id = (select id from msg where k = 'm1')), array[(select w2 from ctx)],
  'only people who can see the conversation can be mentioned');
select throws_ok($$ select public.chat_send((select v from ids where k = 'site_conv'), null, 'other-company/x.jpg') $$, '23514', 'invalid_path', 'a photo path outside the company is refused');
select throws_ok($$ update public.messages set body = 'x' where id = (select id from msg where k = 'm1') $$, '42501', null, 'messages cannot be edited from the app');

-- الصادر: المذكور يصله إشعار، والمجموعات مطفأة افتراضياً للباقين
select tests.act_as_admin();
select is((select kind from public.push_outbox where user_id = (select w2 from ctx)), 'mention', 'the mentioned colleague gets a push');
select is((select count(*)::int from public.push_outbox where user_id = (select super_u from ctx)), 0, 'site group messages do not push by default');

-- ── غير المقروء والتسليم ─────────────────────────────────────────────────────
select tests.act_as(w2, co) from ctx;
select is((select unread from public.chat_inbox() where conversation_id = (select v from ids where k = 'site_conv')), 1, 'the colleague has one unread message');
select is(public.chat_mark_delivered(), 1, 'opening the app marks it delivered');
select tests.act_as(w1, co) from ctx;
select ok((select last_delivered_at is not null and last_read_at is null from public.chat_receipts((select v from ids where k = 'site_conv')) where user_id = (select w2 from ctx)),
  'the sender sees it delivered but not read');
select tests.act_as(w2, co) from ctx;
select public.chat_mark_read((select v from ids where k = 'site_conv'));
select is((select unread from public.chat_inbox() where conversation_id = (select v from ids where k = 'site_conv')), 0, 'reading clears unread');
select tests.act_as(w1, co) from ctx;
select ok((select last_read_at is not null from public.chat_receipts((select v from ids where k = 'site_conv')) where user_id = (select w2 from ctx)),
  'and the sender sees it read');

-- ── المباشرة ────────────────────────────────────────────────────────────────
insert into ids select 'dm', public.chat_direct((select w2 from ctx));
select is(public.chat_direct((select w2 from ctx)), (select v from ids where k = 'dm'), 'one direct conversation per pair');
select tests.act_as(w2, co) from ctx;
select is(public.chat_direct((select w1 from ctx)), (select v from ids where k = 'dm'), 'from either side');
select tests.act_as(super_u, co) from ctx;
select ok(not exists (select 1 from public.conversations where id = (select v from ids where k = 'dm')), 'a third person cannot see a direct conversation');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.chat_direct((select w1 from ctx)) $$, '42501', null, 'no direct conversation with yourself');

-- ── الكتم والتفضيلات وساعات الهدوء ───────────────────────────────────────────
select tests.act_as(w2, co) from ctx;
select public.chat_mute((select v from ids where k = 'dm'), now() + interval '8 hours');
select tests.act_as(w1, co) from ctx;
select public.chat_send((select v from ids where k = 'dm'), 'رسالة مكتومة');
select tests.act_as_admin();
select is((select count(*)::int from public.push_outbox where user_id = (select w2 from ctx) and kind = 'message'), 0, 'a muted conversation does not push');
select tests.act_as(w2, co) from ctx;
select public.chat_mute((select v from ids where k = 'dm'), null);
insert into public.user_preferences (user_id, notify)
select w2, '{"direct": true, "quiet_from": "00:00", "quiet_to": "23:59"}' from ctx;
select tests.act_as(w1, co) from ctx;
select public.chat_send((select v from ids where k = 'dm'), 'في ساعات الهدوء');
select public.chat_send((select v from ids where k = 'dm'), 'عاجل!', null, '{}', true);
select tests.act_as_admin();
select is((select string_agg(urgent::text, ',') from public.push_outbox where user_id = (select w2 from ctx) and kind = 'message'), 'true',
  'quiet hours hold normal pushes, but urgent ones go through');
update public.user_preferences set notify = '{"direct": false}' where user_id = (select w2 from ctx);
select tests.act_as(w1, co) from ctx;
select public.chat_send((select v from ids where k = 'dm'), 'بعد إطفاء المباشرة');
select tests.act_as_admin();
select is((select count(*)::int from public.push_outbox where user_id = (select w2 from ctx) and kind = 'message'), 1, 'turning direct messages off stops their pushes');

-- ── رسائل النظام ومحادثة المهمة ──────────────────────────────────────────────
select tests.act_as(owner_u, co) from ctx;
insert into ids select 'tpl', public.tpl_create('{"ar": "مهمة"}');
insert into ids select 'ver', id from public.template_versions where template_id = (select v from ids where k = 'tpl');
update public.template_versions set needs_final_photo = false where id = (select v from ids where k = 'ver');
insert into public.template_steps (company_id, version_id, position, title) select co, (select v from ids where k = 'ver'), 0, '{"ar": "خطوة"}' from ctx;
insert into public.template_requirements (company_id, version_id, kind, label, position) select co, (select v from ids where k = 'ver'), 'site_check', '{"ar": "فحص"}', 0 from ctx;
select public.tpl_publish((select v from ids where k = 'ver'));
insert into ids select 'task', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 hour', 1, (select w1 from ctx));
insert into ids select 'task_conv', public.chat_task_conversation((select v from ids where k = 'task'));
select is(public.chat_task_conversation((select v from ids where k = 'task')), (select v from ids where k = 'task_conv'), 'a task has one conversation');
select public.task_cancel((select v from ids where k = 'task'), 'other', 'اختبار');
select tests.act_as(w1, co) from ctx;
select is((select event from public.messages where conversation_id = (select v from ids where k = 'task_conv') and kind = 'system' order by id desc limit 1),
  'task_cancelled', 'task events appear in its conversation as system messages');
select tests.act_as(w3, co) from ctx;
select ok(not exists (select 1 from public.messages where conversation_id = (select v from ids where k = 'task_conv')), 'staff of another site cannot read it');
select throws_ok($$ select public.chat_task_conversation((select v from ids where k = 'task')) $$, '42501', null, 'or open it');

-- ── الصادر للخادم فقط ───────────────────────────────────────────────────────
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select * from public.push_claim(10) $$, '42501', null, 'only the server can claim pushes');
select throws_ok($$ select * from public.push_outbox $$, '42501', null, 'nobody reads the outbox from the app');
select is((select count(*)::int from public.push_subscriptions), 1, 'a person sees only their own devices');

-- التصعيد يصل الجوال عاجلاً
select tests.act_as_admin();
select app.notify_role((select co from ctx), (select site from ctx), 'supervisor', 'escalation', null, '{"level": 1}');
select ok((select urgent from public.push_outbox where user_id = (select super_u from ctx) and kind = 'escalation'), 'an escalation is queued as an urgent push');

select * from finish();
rollback;
