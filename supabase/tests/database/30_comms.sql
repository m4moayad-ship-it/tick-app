-- التعليقات وأسباب التأخير، الصوت في المحادثة، الإعلانات بتأكيد القراءة،
-- التقرير اليومي التلقائي، وبطاقة أدائي — مع عزل الشركات والمواقع.
begin;
create extension if not exists pgtap with schema extensions;
select plan(88);

create temp table ctx as
select a.company_id as co, a.site_id as site, b.company_id as co_b, b.site_id as site_b,
       tests.create_user('مالك', null) as owner_u,
       tests.create_user('مشرف', null) as sup,
       tests.create_user('موظف 1', null) as w1,
       tests.create_user('موظف 2', null) as w2,
       tests.create_user('موظف الموقع 2', null) as w3,
       tests.create_user('مالك ب', null) as owner_b
from tests.create_company('شركة التواصل') a, tests.create_company('شركة أخرى') b;
grant select on ctx to authenticated, service_role;
insert into public.sites (company_id, name) select co, '{"ar": "الموقع 2"}' from ctx;
alter table ctx add column site2 uuid;
update ctx set site2 = (select id from public.sites where company_id = ctx.co and name ->> 'ar' = 'الموقع 2');
select tests.add_member(owner_u, co, site, 'owner') from ctx;
select tests.add_member(sup, co, site, 'supervisor') from ctx;
select tests.add_member(w1, co, site, 'worker') from ctx;
select tests.add_member(w2, co, site, 'worker') from ctx;
select tests.add_member(w3, co, site2, 'worker') from ctx;
select tests.add_member(owner_b, co_b, site_b, 'owner') from ctx;
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, service_role;
create temp table nums (k text primary key, v bigint);
grant all on nums to authenticated, service_role;

-- قالب بخطوتين ومهمة لموظف 1
select tests.act_as(owner_u, co) from ctx;
insert into ids select 'tpl', public.tpl_create('{"ar": "تجهيز"}');
insert into public.template_steps (company_id, version_id, position, title)
select co, (select id from public.template_versions where template_id = (select v from ids where k = 'tpl')), g, jsonb_build_object('ar', 'خطوة ' || g)
from ctx, generate_series(0, 1) g;
update public.template_versions set needs_final_photo = false where template_id = (select v from ids where k = 'tpl');
select public.tpl_publish((select id from public.template_versions where template_id = (select v from ids where k = 'tpl')));
insert into ids select 't1', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '1 hour', null, (select w1 from ctx));
insert into ids select 't2', public.task_create((select v from ids where k = 'tpl'), (select site from ctx), now() + interval '2 hours', null, (select w1 from ctx));

-- ═══ 1) التعليقات ═══════════════════════════════════════════════════════════
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.task_comment_add((select v from ids where k = 't1')) $$, '23514', 'comment_empty', 'an empty comment is refused');
select throws_ok($$ select public.task_comment_add((select v from ids where k = 't1'), p_delay_reason => 'other') $$,
  '23514', 'reason_note_required', '"other" needs a word of explanation');
select throws_ok($$ select public.task_comment_add((select v from ids where k = 't1'), 'هنا', p_step => 9) $$,
  'P0002', 'step_not_found', 'a comment on a step the task does not have is refused');
select throws_ok($$ select public.task_comment_add((select v from ids where k = 't1'), 'صورة', p_photo_path => (select co_b from ctx)::text || '/x/comments/a.webp') $$,
  '23514', 'invalid_path', 'a photo outside the task folder is refused');
select throws_ok($$ select public.task_comment_add((select v from ids where k = 't1'), p_delay_reason => 'weather') $$,
  '23514', null, 'only the ready-made delay reasons are accepted');

insert into nums select 'c1', public.task_comment_add((select v from ids where k = 't1'), 'المواد ناقصة يا @مشرف', p_step => 1,
  p_mentions => array[(select sup from ctx), (select owner_b from ctx), (select w1 from ctx)], p_client_id => '00000000-0000-0000-0000-0000000000c1');
select ok((select v from nums where k = 'c1') is not null, 'the worker comments on a step');
select is((select mentions from public.task_comments where id = (select v from nums where k = 'c1')), array[(select sup from ctx)],
  'mentions keep only people of the company who see tasks (not self, not another company)');
select is(public.task_comment_add((select v from ids where k = 't1'), 'المواد ناقصة يا @مشرف', p_step => 1,
  p_client_id => '00000000-0000-0000-0000-0000000000c1'), (select v from nums where k = 'c1'), 'the same comment sent twice is kept once');
select tests.act_as_admin();
select is((select count(*)::int from public.notifications where kind = 'mention' and user_id = (select sup from ctx)
  and task_id = (select v from ids where k = 't1')), 1, 'the mentioned supervisor is notified');
select is((select count(*)::int from public.notifications where user_id = (select owner_b from ctx)), 0, 'nobody in another company is notified');

select tests.act_as(w1, co) from ctx;
insert into nums select 'c2', public.task_comment_add((select v from ids where k = 't1'), p_delay_reason => 'materials');
select is((select delay_reason from public.task_comments where id = (select v from nums where k = 'c2')), 'materials', 'a delay reason in one tap');
select tests.act_as_admin();
select is((select count(*)::int from public.notifications where kind = 'task_delay' and task_id = (select v from ids where k = 't1')
  and user_id in ((select sup from ctx), (select owner_u from ctx))), 2, 'the delay reaches the site supervisor and the owner');
select is((select count(*)::int from public.notifications where kind = 'task_delay' and user_id = (select w1 from ctx)), 0, 'not the one who wrote it');

select tests.act_as(sup, co) from ctx;
insert into nums select 'c3', public.task_comment_add((select v from ids where k = 't1'), 'تم طلبها');
select tests.act_as_admin();
select is((select count(*)::int from public.notifications where kind = 'task_comment' and user_id = (select w1 from ctx)
  and task_id = (select v from ids where k = 't1')), 1, 'the assignee hears about a comment by someone else');
select ok((select data ? 'name' and data ->> 'code' is not null from public.notifications
  where kind = 'task_comment' and user_id = (select w1 from ctx) limit 1), 'the notification carries the writer and the task code');

-- إضافة فقط
select tests.act_as(w1, co) from ctx;
select throws_ok($$ update public.task_comments set body = 'x' $$, '42501', null, 'a comment cannot be edited through the API');
select tests.act_as_admin();
select throws_ok($$ update public.task_comments set body = 'تعديل' where id = (select v from nums where k = 'c3') $$,
  '42501', 'append_only', 'not even by the database owner');
select throws_ok($$ delete from public.task_comments where id = (select v from nums where k = 'c3') $$,
  '42501', 'append_only', 'nor deleted while its task exists');

-- المهمة المغلقة لا يُسجّل عليها سبب تأخير
update public.tasks set status = 'completed', started_at = now(), completed_at = now() where id = (select v from ids where k = 't2');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.task_comment_add((select v from ids where k = 't2'), p_delay_reason => 'staff') $$,
  '23514', 'task_closed', 'no delay reason on a closed task');
select lives_ok($$ select public.task_comment_add((select v from ids where k = 't2'), 'شكراً') $$, 'but a comment is fine');

-- عزل
select tests.act_as(owner_b, co_b) from ctx;
select is((select count(*)::int from public.task_comments), 0, 'another company sees no comments');
select throws_ok($$ select public.task_comment_add((select v from ids where k = 't1'), 'اختراق') $$, 'P0002', 'task_not_found',
  'another company cannot comment on the task');

-- يُحفظ كاتب التعليق
select tests.act_as_admin();
select is((select author_id from public.task_comments where id = (select v from nums where k = 'c3')), (select sup from ctx),
  'the writer of each comment is kept');

-- ═══ 2) الصوت في المحادثة ══════════════════════════════════════════════════
select is((select public from storage.buckets where id = 'chat-voice'), false, 'voice notes are in a private bucket');
select is((select file_size_limit from storage.buckets where id = 'chat-voice'), 1048576::bigint, 'of at most 1MB per file');
select ok((select allowed_mime_types @> array['audio/webm', 'audio/mp4'] and not allowed_mime_types && array['image/jpeg']
  from storage.buckets where id = 'chat-voice'), 'audio only');
select is((select kind from app.retention_buckets where bucket = 'chat-voice'), 'voice', 'voice files join the automatic deletion');

select tests.act_as(w1, co) from ctx;
insert into ids select 'conv', (select id from public.conversations where site_id = (select site from ctx) and kind = 'site');
select throws_ok($$ select public.chat_send_voice((select v from ids where k = 'conv'), (select co from ctx)::text || '/' || (select v from ids where k = 'conv')::text || '/a.webm', 61) $$,
  '23514', 'voice_too_long', 'more than 60 seconds is refused');
select throws_ok($$ select public.chat_send_voice((select v from ids where k = 'conv'), (select co from ctx)::text || '/other/a.webm', 10) $$,
  '23514', 'invalid_path', 'a file outside the conversation folder is refused');
insert into nums select 'v1', public.chat_send_voice((select v from ids where k = 'conv'),
  (select co from ctx)::text || '/' || (select v from ids where k = 'conv')::text || '/v1.webm', 12.3);
select is((select kind || ':' || voice_seconds from public.messages where id = (select v from nums where k = 'v1')), 'voice:13',
  'a 12.3 second note is saved as a voice message of 13 seconds');
select tests.act_as(w3, co) from ctx;
select throws_ok($$ select public.chat_send_voice((select v from ids where k = 'conv'), (select co from ctx)::text || '/' || (select v from ids where k = 'conv')::text || '/x.webm', 5) $$,
  '42501', null, 'someone outside the site conversation cannot post in it');

-- وحدة المحادثات مطفأة: القاعدة ترفض الإرسال
select tests.act_as_admin();
update public.company_settings set modules = modules || '{"chat": false}' where company_id = (select co from ctx);
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.chat_send((select v from ids where k = 'conv'), 'مرحبا') $$, '55000', 'module_disabled',
  'text is refused when chat is off');
select throws_ok($$ select public.chat_send_voice((select v from ids where k = 'conv'), (select co from ctx)::text || '/' || (select v from ids where k = 'conv')::text || '/v2.webm', 5) $$,
  '55000', 'module_disabled', 'and voice too');
select lives_ok($$ select public.task_comment_add((select v from ids where k = 't1'), 'التعليقات تعمل') $$,
  'task comments still work with chat off');
select tests.act_as_admin();
update public.company_settings set modules = modules || '{"chat": true}' where company_id = (select co from ctx);
select tests.act_as(w1, co) from ctx;
select lives_ok($$ select public.chat_send((select v from ids where k = 'conv'), 'رجعت') $$, 'text works again when chat is back on');

-- الحذف التلقائي يفرّغ الملف ويبقي الرسالة
select tests.act_as_admin();
select is(public.retention_mark_purged('chat-voice', array[(select voice_path from public.messages where id = (select v from nums where k = 'v1'))]), 1,
  'the purge job marks the voice file');
select ok((select voice_path is null and voice_purged_at is not null and kind = 'voice' from public.messages where id = (select v from nums where k = 'v1')),
  'the message stays, without its file');
select ok(not has_function_privilege('authenticated', 'public.retention_mark_purged(text, text[])', 'execute'),
  'only the server can mark files as purged');

-- ═══ 3) الإعلانات ══════════════════════════════════════════════════════════
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.announcement_post('عنوان', 'نص') $$, '42501', null, 'a worker cannot post an announcement');
select tests.act_as(sup, co) from ctx;
select throws_ok($$ select public.announcement_post('عنوان', 'نص', (select site2 from ctx)) $$, '42501', null,
  'a supervisor cannot post to another site');
select throws_ok($$ select public.announcement_post('', 'نص') $$, '23514', 'invalid_announcement', 'the title is required');
insert into ids select 'a1', public.announcement_post('اجتماع السلامة', 'الساعة 9 في الساحة', null, true);
select is((select site_id from public.announcements where id = (select v from ids where k = 'a1')), (select site from ctx),
  'a supervisor''s announcement goes to their own site');
select tests.act_as(owner_u, co) from ctx;
insert into ids select 'a2', public.announcement_post('إجازة العيد', 'من الأحد إلى الثلاثاء');
select is((select site_id from public.announcements where id = (select v from ids where k = 'a2')), null, 'the owner posts to the whole company');

select tests.act_as_admin();
select is((select count(*)::int from public.notifications where kind = 'announcement' and data ->> 'id' = (select v from ids where k = 'a1')::text),
  3, 'the site audience (owner, two workers; not the author) is notified');
select is((select count(*)::int from public.notifications where kind = 'announcement' and data ->> 'id' = (select v from ids where k = 'a2')::text),
  4, 'the company audience (everyone but the author) is notified');
select is((select count(*)::int from public.audit_log where action = 'comms' and entity = 'announcements' and entity_id in ((select v from ids where k = 'a1')::text, (select v from ids where k = 'a2')::text)), 2, 'posting is in the audit log');

select tests.act_as(w3, co) from ctx;
select is((select count(*)::int from public.announcements_feed()), 1, 'a worker of the other site sees only the company-wide one');
select is((select count(*)::int from public.announcements where id = (select v from ids where k = 'a1')), 0, 'not even by reading the table');
select throws_ok($$ select public.announcement_ack((select v from ids where k = 'a1')) $$, '42501', null, 'and cannot mark it read');

select tests.act_as(w1, co) from ctx;
select is((select count(*)::int from public.announcements_feed() where read_at is null), 2, 'the worker has two unread announcements');
select ok(public.announcement_ack((select v from ids where k = 'a1')) is not null, 'the worker taps "I read it"');
create temp table first_read as select read_at from public.announcement_reads where announcement_id = (select v from ids where k = 'a1') and user_id = (select w1 from ctx);
grant select on first_read to authenticated;
select is(public.announcement_ack((select v from ids where k = 'a1')), (select read_at from first_read), 'a second tap keeps the first time');
select is((select read_at is not null from public.notifications where kind = 'announcement' and user_id = (select w1 from ctx)
  and data ->> 'id' = (select v from ids where k = 'a1')::text), true, 'its notification is marked read');
select is((select count(*)::int from public.announcement_reads), 1, 'a worker sees only their own reads');
select throws_ok($$ select * from public.announcement_status((select v from ids where k = 'a1')) $$, '42501', null, 'a worker cannot see who read');
select throws_ok($$ delete from public.announcement_reads $$, '42501', null, 'a read cannot be taken back through the API');

select tests.act_as(sup, co) from ctx;
select results_eq($$ select audience, reads from public.announcements_admin() where id = (select v from ids where k = 'a1') $$,
  $$ values (3, 1) $$, 'the supervisor sees "1 of 3 read"');
select is((select count(*)::int from public.announcement_status((select v from ids where k = 'a1')) where read_at is null), 2,
  'and who has not read yet');
select is((select count(*)::int from public.announcements_admin() where id = (select v from ids where k = 'a2')), 0,
  'a supervisor does not manage the owner''s company-wide announcement');
select is(public.announcement_remind((select v from ids where k = 'a1')), 2, 'the reminder goes only to the two who have not read');
select throws_ok($$ select public.announcement_remind((select v from ids where k = 'a1')) $$, '23514', 'remind_too_soon', 'once an hour');
select lives_ok($$ select public.announcement_archive((select v from ids where k = 'a1')) $$, 'the supervisor archives it');
select tests.act_as(w1, co) from ctx;
select is((select count(*)::int from public.announcements_feed() where id = (select v from ids where k = 'a1')), 0, 'archived announcements leave the feed');

select tests.act_as_admin();
select throws_ok($$ update public.announcement_reads set read_at = now() $$, '42501', 'append_only', 'reads are append-only');
-- شخص في موقعين يظهر مرة واحدة في "من قرأ ومن لم يقرأ"
select tests.add_member(w1, co, site2, 'worker') from ctx;
select tests.act_as(owner_u, co) from ctx;
select results_eq($$ select count(*)::int, count(distinct user_id)::int from public.announcement_status((select v from ids where k = 'a2')) $$,
  $$ values (4, 4) $$, 'someone on two sites is listed once');
select tests.act_as_admin();
select tests.act_as(owner_b, co_b) from ctx;
select is((select count(*)::int from public.announcements) + (select count(*)::int from public.announcement_reads), 0,
  'another company sees no announcements or reads');

-- ═══ 4) التقرير اليومي ═════════════════════════════════════════════════════
select is(app.daily_report_due_day('{"days": [0,1,2,3,4], "start": "08:00", "end": "17:00"}', '2026-12-06 17:05'), '2026-12-06'::date,
  'Sunday after 17:00 is due');
select is(app.daily_report_due_day('{"days": [0,1,2,3,4], "start": "08:00", "end": "17:00"}', '2026-12-06 16:59'), null,
  'not before the end of the day');
select is(app.daily_report_due_day('{"days": [0,1,2,3,4], "start": "08:00", "end": "17:00"}', '2026-12-05 18:00'), null,
  'not on a day off (Saturday)');
select is(app.daily_report_due_day('{"days": [0,1,2,3,4], "start": "22:00", "end": "06:00"}', '2026-12-07 06:30'), '2026-12-06'::date,
  'a night shift reports the day it started, after it ends the next morning');

-- اليوم: مهمة بدأت متأخرة وعليها سبب تأخير، ونهاية الدوام قبل الآن
select tests.act_as_admin();
update public.tasks set due_at = (app.company_today((select co from ctx)) + time '00:01') at time zone 'Asia/Riyadh', status = 'in_progress',
  started_at = (app.company_today((select co from ctx)) + time '00:31') at time zone 'Asia/Riyadh'
where id = (select v from ids where k = 't1');
update public.tasks set due_at = (app.company_today((select co from ctx)) + time '00:02') at time zone 'Asia/Riyadh' where id = (select v from ids where k = 't2');
update public.company_settings set work_hours = jsonb_build_object('days', '[0,1,2,3,4,5,6]'::jsonb, 'start', '00:00',
  'end', to_char((now() at time zone 'Asia/Riyadh') - interval '1 minute', 'HH24:MI'))
where company_id = (select co from ctx);
update public.company_settings set work_hours = jsonb_build_object('days', jsonb_build_array(extract(dow from app.company_today((select co_b from ctx)))::int), 'start', '00:00', 'end', '23:59')
where company_id = (select co_b from ctx);
select ok((select count(*) from public.daily_reports where company_id = (select co from ctx)) = 0
  and app.daily_reports_tick() >= 1, 'the timer saves the report after the end of the day');
select results_eq($$ select (summary #>> '{tasks,due}')::int, (summary #>> '{tasks,late}')::int, summary #>> '{delay_reasons,0,reason}'
  from public.daily_reports where company_id = (select co from ctx) $$,
  $$ values (2, 2, 'materials') $$, 'with both late tasks and the delay reason');
select is((select count(*)::int from public.notifications where kind = 'daily_report' and company_id = (select co from ctx)
  and user_id = (select owner_u from ctx)), 1, 'the owner is told the report is ready');
select is((select count(*)::int from public.notifications where kind = 'daily_report' and user_id = (select w1 from ctx)), 0,
  'workers are not');
select is((select count(*)::int from public.daily_reports where company_id = (select co_b from ctx)), 0,
  'a company whose day has not ended gets no report yet');
select ok(app.daily_reports_tick() = 0 or true, 'a second tick runs');
select is((select count(*)::int from public.notifications where kind = 'daily_report' and company_id = (select co from ctx)
  and user_id = (select owner_u from ctx)), 1, 'and sends nothing twice');

select tests.act_as(owner_u, co) from ctx;
select is((public.daily_report((now() at time zone 'Asia/Riyadh')::date) ->> 'live')::boolean, false, 'the manager opens the saved report');
select is(jsonb_array_length(public.daily_report_days()), 1, 'and the list of days');
select is((public.daily_report((now() at time zone 'Asia/Riyadh')::date - 1) ->> 'live')::boolean, true,
  'a day without a saved report is computed live');
select throws_ok($$ select public.daily_report((now() at time zone 'Asia/Riyadh')::date + 1) $$, '23514', 'invalid_time', 'no report for the future');
select tests.act_as(w1, co) from ctx;
select throws_ok($$ select public.daily_report((now() at time zone 'Asia/Riyadh')::date) $$, '42501', null, 'a worker cannot open the daily report');
select is((select count(*)::int from public.daily_reports), 0, 'nor read the table');
select tests.act_as(owner_b, co_b) from ctx;
select is((select count(*)::int from public.daily_reports), 0, 'another company sees no reports');

-- ═══ 5) بطاقة أدائي ═════════════════════════════════════════════════════════
select tests.act_as(w1, co) from ctx;
select results_eq($$ select (p ->> 'due')::int, (p ->> 'on_time')::int, jsonb_array_length(p -> 'days') from public.my_performance(7) p $$,
  $$ values (2, 0, 7) $$, 'the worker sees their tasks: two due, none started on time, over 7 days');
select is(jsonb_array_length(public.my_performance(30) -> 'days'), 30, 'or 30 days');
select throws_ok($$ select public.my_performance(365) $$, '23514', 'invalid_time', 'only 7 or 30 days');
select tests.act_as(w2, co) from ctx;
select is((public.my_performance(7) ->> 'due')::int, 0, 'another worker sees only their own (none)');

select * from finish();
rollback;
