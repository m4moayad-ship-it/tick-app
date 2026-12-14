-- التعليقات والإعلانات والتقرير اليومي.
-- 1) التعليقات على المهمة أو خطوتها: نص، صورة، إشارة @، وسبب تأخير جاهز — إضافة فقط.
-- 2) الرسائل الصوتية في المحادثة (حتى 60 ثانية)، تدخل الحذف التلقائي، وحماية القاعدة لوحدة المحادثات.
-- 3) الإعلانات بتأكيد القراءة: الموظف يضغط "قرأت"، والناشر يرى من قرأ ومن لا.
-- 4) التقرير اليومي التلقائي بعد نهاية الدوام، يصل لمن يملك عرض التقارير.
-- 5) بطاقة أدائي: الموظف يرى التزامه ومهامه وحضوره.
-- المرآة في packages/domain/src/comms.ts.

-- ═══════════════════════════════════════════════════════════════════════════
-- 0) الصلاحية وأنواع التنبيهات والتدقيق
-- ═══════════════════════════════════════════════════════════════════════════

insert into public.permissions (key, label) values
  ('announce.manage', '{"ar": "نشر الإعلانات", "en": "Post announcements"}')
on conflict do nothing;
insert into public.role_permissions (company_id, role_id, permission_key)
select r.company_id, r.id, 'announce.manage' from public.roles r
where r.key in ('owner', 'branch_manager', 'supervisor')
on conflict do nothing;

-- المالك ومدير الفرع يأخذان كل الصلاحيات عند التجهيز؛ المشرف يأخذ هذه هنا
create function app.roles_default_announce() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  if new.key = 'supervisor' and new.is_system then
    insert into public.role_permissions (company_id, role_id, permission_key)
    values (new.company_id, new.id, 'announce.manage') on conflict do nothing;
  end if;
  return null;
end;
$fn$;
create trigger roles_default_announce after insert on public.roles
for each row execute function app.roles_default_announce();

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'escalation', 'precheck', 'schedule_failed', 'nobody_on_shift',
  'attendance_review', 'attendance_request', 'attendance_decided', 'absent', 'join_request', 'role_changed',
  'break_over', 'point_empty', 'cover_request', 'cover_answered', 'handover', 'field_request', 'field_request_decided',
  'swap_request', 'return_confirm', 'return_decided',
  'mention', 'task_comment', 'task_delay', 'announcement', 'daily_report'));

alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('insert', 'update', 'delete', 'sign_in', 'override', 'custom', 'attendance_review', 'attendance_decide',
                    'account_deleted', 'platform_access', 'team', 'field', 'comms'));

-- سجل إضافة فقط: لا تعديل، ولا حذف إلا مع أصله (حذف المهمة أو الإعلان أو الشركة) أو تنظيف العرض
create function app.append_only_child() returns trigger
language plpgsql set search_path = ''
as $fn$
begin
  if tg_op = 'DELETE' then
    if tg_table_name = 'task_comments' then
      if not exists (select 1 from public.tasks where id = old.task_id) then
        return old;
      end if;
    elsif not exists (select 1 from public.announcements where id = old.announcement_id) then
      return old;
    end if;
  end if;
  raise exception 'append_only' using errcode = 'insufficient_privilege';
end;
$fn$;

-- من يرى المهام في الشركة (صلاحية task.view بدوره)
create function app.user_can(p_user uuid, p_company uuid, p_perm text) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select exists (
    select 1 from public.memberships m
    join public.role_permissions rp on rp.role_id = m.role_id
    where m.user_id = p_user and m.company_id = p_company and m.active and rp.permission_key = p_perm)
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) التعليقات
-- ═══════════════════════════════════════════════════════════════════════════

create table public.task_comments (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  task_id uuid not null,
  -- رقم الخطوة إن كان التعليق على خطوة معيّنة
  step_position integer check (step_position is null or step_position >= 0),
  author_id uuid references public.profiles on delete set null,
  body text check (body is null or length(body) between 1 and 1000),
  photo_path text check (photo_path is null or length(photo_path) between 10 and 300),
  delay_reason text check (delay_reason is null or delay_reason in (
    'materials', 'equipment', 'previous_stage', 'staff', 'site_not_ready', 'other')),
  mentions uuid[] not null default '{}',
  client_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  check (body is not null or photo_path is not null or delay_reason is not null),
  -- "أخرى" تحتاج كلمة توضح السبب
  check (delay_reason is distinct from 'other' or body is not null),
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade
);
create index task_comments_task_idx on public.task_comments (task_id, id);
create index task_comments_company_idx on public.task_comments (company_id, created_at) where delay_reason is not null;
create unique index task_comments_client_once on public.task_comments (author_id, client_id) where client_id is not null;
create trigger task_comments_append_only before update or delete on public.task_comments
for each row when (current_setting('app.allow_message_cleanup', true) is distinct from 'on')
execute function app.append_only_child();

alter table public.task_comments enable row level security;
create policy task_comments_select on public.task_comments for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('task.view'));
revoke insert, update, delete, truncate on public.task_comments from authenticated;

-- صور التعليقات في مخزن صور المهام: {company}/{task}/comments/{file}؛ يرفعها من يرى المهام
create policy task_comment_photos_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'task-photos'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and (storage.foldername(name))[3] = 'comments'
    and app.has_permission('task.view'));

create function public.task_comment_add(
  p_task uuid, p_body text default null, p_step integer default null, p_photo_path text default null,
  p_delay_reason text default null, p_mentions uuid[] default '{}', p_client_id uuid default null
) returns bigint
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_task public.tasks;
  v_body text := nullif(btrim(p_body), '');
  v_mentions uuid[];
  v_id bigint;
  v_data jsonb;
begin
  if v_company is null or not app.has_permission('task.view') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into v_task from public.tasks where id = p_task and company_id = v_company;
  if v_task.id is null then
    raise exception 'task_not_found' using errcode = 'no_data_found';
  end if;
  -- نفس التعليق من نفس الجهاز مرة واحدة (إعادة الإرسال بعد انقطاع)
  if p_client_id is not null then
    select id into v_id from public.task_comments where author_id = auth.uid() and client_id = p_client_id;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  if v_body is null and p_photo_path is null and p_delay_reason is null then
    raise exception 'comment_empty' using errcode = 'check_violation';
  end if;
  if p_delay_reason = 'other' and v_body is null then
    raise exception 'reason_note_required' using errcode = 'check_violation';
  end if;
  if p_delay_reason is not null and v_task.status in ('completed', 'cancelled') then
    raise exception 'task_closed' using errcode = 'check_violation';
  end if;
  if p_step is not null and not exists (select 1 from public.task_steps where task_id = p_task and position = p_step) then
    raise exception 'step_not_found' using errcode = 'no_data_found';
  end if;
  if p_photo_path is not null and (split_part(p_photo_path, '/', 1) <> v_company::text
     or split_part(p_photo_path, '/', 2) <> p_task::text or split_part(p_photo_path, '/', 3) <> 'comments'
     or p_photo_path like '%..%') then
    raise exception 'invalid_path' using errcode = 'check_violation';
  end if;
  -- الإشارة فقط لمن يرى المهام في الشركة
  select coalesce(array_agg(distinct m), '{}') into v_mentions
  from unnest(coalesce(p_mentions, '{}')) m
  where m <> auth.uid() and app.user_can(m, v_company, 'task.view');

  insert into public.task_comments (company_id, task_id, step_position, author_id, body, photo_path, delay_reason, mentions, client_id)
  values (v_company, p_task, p_step, auth.uid(), v_body, p_photo_path, p_delay_reason, v_mentions, p_client_id)
  returning id into v_id;

  v_data := jsonb_strip_nulls(jsonb_build_object(
    'code', v_task.code, 'title', v_task.title, 'comment', v_id, 'step', p_step, 'reason', p_delay_reason,
    'body', left(coalesce(v_body, ''), 140), 'photo', p_photo_path is not null,
    'name', (select p.full_name from public.profiles p where p.id = auth.uid())));
  -- المذكور
  insert into public.notifications (company_id, user_id, site_id, kind, task_id, data)
  select v_company, u, v_task.site_id, 'mention', p_task, v_data from unnest(v_mentions) u;
  -- منفذ المهمة يعرف بتعليق غيره عليها
  if v_task.assignee_id is not null and v_task.assignee_id <> auth.uid() and not (v_task.assignee_id = any (v_mentions))
     and app.user_can(v_task.assignee_id, v_company, 'task.view') then
    insert into public.notifications (company_id, user_id, site_id, kind, task_id, data)
    values (v_company, v_task.assignee_id, v_task.site_id,
            case when p_delay_reason is not null then 'task_delay' else 'task_comment' end, p_task, v_data);
  end if;
  -- سبب التأخير يصل من يعتمد مهام الموقع (والمالك)
  if p_delay_reason is not null then
    insert into public.notifications (company_id, user_id, site_id, kind, task_id, data)
    select distinct v_company, m.user_id, v_task.site_id, 'task_delay', p_task, v_data
    from public.memberships m join public.roles r on r.id = m.role_id
    where m.company_id = v_company and m.active and m.user_id <> auth.uid()
      and m.user_id is distinct from v_task.assignee_id and not (m.user_id = any (v_mentions))
      and (r.key = 'owner' or (m.site_id = v_task.site_id and exists (
        select 1 from public.role_permissions rp where rp.role_id = m.role_id and rp.permission_key = 'task.approve')));
  end if;
  return v_id;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) الرسائل الصوتية وحماية وحدة المحادثات
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'photo', 'system', 'voice'));
alter table public.messages
  add column voice_path text check (voice_path is null or length(voice_path) between 10 and 300),
  add column voice_seconds smallint check (voice_seconds is null or voice_seconds between 1 and 60),
  add column voice_purged_at timestamptz,
  add constraint messages_voice_check
    check (kind <> 'voice' or (voice_seconds is not null and (voice_path is not null or voice_purged_at is not null)));

-- مخزن خاص للصوت: مجلد لكل شركة ثم محادثة؛ حد 1MB (60 ثانية مضغوطة ≈ 180KB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-voice', 'chat-voice', false, 1048576, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/mpeg'])
on conflict (id) do nothing;

create policy chat_voice_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-voice'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and app.module_enabled(app.current_company_id(), 'chat')
    and app.can_access_conversation(((storage.foldername(name))[2])::uuid, auth.uid()));
create policy chat_voice_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-voice'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and app.can_access_conversation(((storage.foldername(name))[2])::uuid, auth.uid()));

-- الإرسال يرفض والمحادثات مطفأة (كانت الواجهة وحدها تخفيها)
alter function public.chat_send(uuid, text, text, uuid[], boolean, uuid) set schema app;
alter function app.chat_send(uuid, text, text, uuid[], boolean, uuid) rename to chat_send_base;
revoke execute on function app.chat_send_base(uuid, text, text, uuid[], boolean, uuid) from public, anon, authenticated;

create function public.chat_send(
  p_conversation uuid, p_body text default null, p_photo_path text default null,
  p_mentions uuid[] default '{}', p_urgent boolean default false, p_client_id uuid default null
) returns bigint
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.module_guard('chat');
  return app.chat_send_base(p_conversation, p_body, p_photo_path, p_mentions, p_urgent, p_client_id);
end;
$fn$;

create function public.chat_send_voice(
  p_conversation uuid, p_voice_path text, p_seconds numeric, p_client_id uuid default null
) returns bigint
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_conv public.conversations;
  v_seconds smallint;
  v_id bigint;
  v_author jsonb;
  u uuid;
begin
  perform app.module_guard('chat');
  select * into v_conv from public.conversations where id = p_conversation and company_id = v_company;
  if v_conv.id is null or not app.can_access_conversation(v_conv.id, auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is not null then
    select id into v_id from public.messages where author_id = auth.uid() and client_id = p_client_id;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  -- حتى 60 ثانية (نصف ثانية سماح لتقريب المسجّل)
  if p_seconds is null or p_seconds <= 0 or p_seconds > 60.5 then
    raise exception 'voice_too_long' using errcode = 'check_violation';
  end if;
  v_seconds := least(60, greatest(1, ceil(p_seconds)))::smallint;
  if p_voice_path is null or split_part(p_voice_path, '/', 1) <> v_company::text
     or split_part(p_voice_path, '/', 2) <> v_conv.id::text or p_voice_path like '%..%' then
    raise exception 'invalid_path' using errcode = 'check_violation';
  end if;

  insert into public.messages (company_id, conversation_id, author_id, kind, voice_path, voice_seconds, client_id)
  values (v_company, v_conv.id, auth.uid(), 'voice', p_voice_path, v_seconds, p_client_id)
  returning id into v_id;
  update public.conversations set last_message_at = now() where id = v_conv.id;
  insert into public.conversation_members (company_id, conversation_id, user_id, last_read_at, last_delivered_at)
  values (v_company, v_conv.id, auth.uid(), now(), now())
  on conflict (conversation_id, user_id) do update set last_read_at = now(), last_delivered_at = now();

  -- الإشعار كالرسالة النصية: المباشرة، والمهمة لمنفذها ومن كتب فيها، والمجموعات لمن فعّلها؛ إلا من كتمها
  select jsonb_build_object('name', p.full_name) into v_author from public.profiles p where p.id = auth.uid();
  for u in select a from app.conversation_audience(v_conv.id) a where a <> auth.uid() loop
    perform app.queue_push(v_company, u,
      case when v_conv.kind = 'direct' then 'direct' when v_conv.kind = 'task' then 'tasks' else 'groups' end,
      'message',
      v_author || jsonb_build_object('body', '', 'voice', v_seconds, 'conversation', v_conv.id, 'message', v_id, 'kind', v_conv.kind),
      '/m/chat/' || v_conv.id, 'chat:' || v_conv.id, false)
    where not exists (
             select 1 from public.conversation_members cm where cm.conversation_id = v_conv.id and cm.user_id = u and cm.muted_until > now())
      and (v_conv.kind <> 'task'
           or exists (select 1 from public.tasks t where t.id = v_conv.task_id and t.assignee_id = u)
           or exists (select 1 from public.messages x where x.conversation_id = v_conv.id and x.author_id = u));
  end loop;
  return v_id;
end;
$fn$;

-- الصوت يدخل الحذف التلقائي (30 يوماً افتراضياً)، وتبقى الرسالة بلا ملف
insert into app.retention_buckets values ('chat-voice', 'voice') on conflict do nothing;

create or replace function public.retention_mark_purged(p_bucket text, p_names text[]) returns integer
language plpgsql security definer set search_path = ''
as $fn$
begin
  if not exists (select 1 from app.retention_buckets where bucket = p_bucket) then
    raise exception 'invalid_bucket' using errcode = '22023';
  end if;
  if p_bucket = 'attendance-photos' then
    update public.attendance set selfie_path = null, selfie_purged_at = now()
    where selfie_path = any (p_names);
  elsif p_bucket = 'chat-voice' then
    perform set_config('app.allow_message_cleanup', 'on', true);
    update public.messages set voice_path = null, voice_purged_at = now()
    where kind = 'voice' and voice_path = any (p_names);
    perform set_config('app.allow_message_cleanup', 'off', true);
  end if;
  insert into app.retention_runs (bucket, company_id, files)
  select p_bucket, c.id, count(*)
  from unnest(p_names) n
  join public.companies c on c.id::text = split_part(n, '/', 1)
  group by c.id;
  return coalesce(cardinality(p_names), 0);
end;
$fn$;
revoke execute on function public.retention_mark_purged from public, anon, authenticated;
grant execute on function public.retention_mark_purged to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) الإعلانات بتأكيد القراءة
-- ═══════════════════════════════════════════════════════════════════════════

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  -- null = كل الشركة
  site_id uuid,
  title text not null check (length(btrim(title)) between 1 and 120),
  body text not null check (length(btrim(body)) between 1 and 2000),
  urgent boolean not null default false,
  author_id uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  last_reminded_at timestamptz,
  unique (company_id, id),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade
);
create index announcements_company_idx on public.announcements (company_id, created_at desc);

create table public.announcement_reads (
  company_id uuid not null,
  announcement_id uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id, user_id),
  foreign key (company_id, announcement_id) references public.announcements (company_id, id) on delete cascade
);
create index announcement_reads_user_idx on public.announcement_reads (user_id);
create trigger announcement_reads_append_only before update or delete on public.announcement_reads
for each row when (current_setting('app.allow_message_cleanup', true) is distinct from 'on')
execute function app.append_only_child();

-- الجمهور: الأعضاء النشطون في الشركة، أو في الموقع إن حُدد (والناشر ليس منهم)
create function app.announcement_audience(p_id uuid) returns setof uuid
language sql stable security definer set search_path = ''
as $fn$
  select distinct m.user_id
  from public.announcements a
  join public.memberships m on m.company_id = a.company_id and m.active
  where a.id = p_id and (a.site_id is null or m.site_id = a.site_id)
    and m.user_id is distinct from a.author_id
    -- حساب إدارة المنصة ليس من فريق الشركة
    and not exists (select 1 from public.platform_admins pa where pa.user_id = m.user_id)
$fn$;

-- من يدير الإعلان: المالك لكل الإعلانات، وصاحب الصلاحية لإعلانات موقعه
create function app.can_manage_announcement(p_company uuid, p_site uuid) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select app.has_permission('announce.manage') and (
    app.is_owner(auth.uid(), p_company)
    or (p_site is not null and app.has_permission('announce.manage', p_site)))
$fn$;

alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
create policy announcements_select on public.announcements for select to authenticated
  using (company_id = app.current_company_id() and (
    site_id is null
    or exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = announcements.company_id
               and m.active and m.site_id = announcements.site_id)
    or app.has_permission('announce.manage')));
create policy announcement_reads_select on public.announcement_reads for select to authenticated
  using (company_id = app.current_company_id() and (user_id = auth.uid() or app.has_permission('announce.manage')));
revoke insert, update, delete, truncate on public.announcements, public.announcement_reads from authenticated;

create function public.announcement_post(p_title text, p_body text, p_site uuid default null, p_urgent boolean default false)
returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_site uuid := p_site;
  v_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
begin
  if v_company is null or not app.has_permission('announce.manage') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  -- غير المالك ينشر لموقعه فقط
  if v_site is null and not app.is_owner(auth.uid(), v_company) then
    select m.site_id into v_site from public.memberships m
    where m.user_id = auth.uid() and m.company_id = v_company and m.active;
  end if;
  if v_site is not null and not exists (select 1 from public.sites where id = v_site and company_id = v_company) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not app.can_manage_announcement(v_company, v_site) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if length(v_title) not between 1 and 120 or length(v_body) not between 1 and 2000 then
    raise exception 'invalid_announcement' using errcode = 'check_violation';
  end if;
  insert into public.announcements (company_id, site_id, title, body, urgent, author_id)
  values (v_company, v_site, v_title, v_body, coalesce(p_urgent, false), auth.uid())
  returning id into v_id;

  insert into public.notifications (company_id, user_id, site_id, kind, data)
  select v_company, u, v_site, 'announcement',
         jsonb_build_object('id', v_id, 'title', left(v_title, 120), 'urgent', coalesce(p_urgent, false),
                            'name', (select p.full_name from public.profiles p where p.id = auth.uid()))
  from app.announcement_audience(v_id) u;
  perform app.append_audit(v_company, auth.uid(), 'comms', 'announcements', v_id::text,
    '{"ar": "نشر إعلاناً", "en": "Posted an announcement"}'::jsonb,
    jsonb_build_object('title', v_title, 'site', v_site, 'urgent', coalesce(p_urgent, false)));
  return v_id;
end;
$fn$;

-- "قرأت": مرة واحدة لكل شخص، لمن هو من جمهور الإعلان
create function public.announcement_ack(p_id uuid) returns timestamptz
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_at timestamptz;
begin
  if not exists (select 1 from public.announcements a where a.id = p_id and a.company_id = v_company)
     or not exists (select 1 from app.announcement_audience(p_id) u where u = auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  insert into public.announcement_reads (company_id, announcement_id, user_id)
  values (v_company, p_id, auth.uid())
  on conflict (announcement_id, user_id) do nothing;
  select read_at into v_at from public.announcement_reads where announcement_id = p_id and user_id = auth.uid();
  -- إشعاره يُعلَّم مقروءاً
  update public.notifications set read_at = coalesce(read_at, now())
  where user_id = auth.uid() and company_id = v_company and kind = 'announcement' and data ->> 'id' = p_id::text;
  return v_at;
end;
$fn$;

create function public.announcement_archive(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.announcements;
begin
  select * into v from public.announcements where id = p_id and company_id = app.current_company_id();
  if v.id is null or not app.can_manage_announcement(v.company_id, v.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  update public.announcements set archived_at = coalesce(archived_at, now()) where id = p_id;
  perform app.append_audit(v.company_id, auth.uid(), 'comms', 'announcements', p_id::text,
    '{"ar": "أرشف إعلاناً", "en": "Archived an announcement"}'::jsonb, jsonb_build_object('title', v.title));
end;
$fn$;

-- تذكير من لم يقرأ: مرة كل ساعة
create function public.announcement_remind(p_id uuid) returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  v public.announcements;
  n integer;
begin
  select * into v from public.announcements where id = p_id and company_id = app.current_company_id() for update;
  if v.id is null or not app.can_manage_announcement(v.company_id, v.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.archived_at is not null then
    raise exception 'announcement_archived' using errcode = 'check_violation';
  end if;
  if v.last_reminded_at > now() - interval '1 hour' then
    raise exception 'remind_too_soon' using errcode = 'check_violation';
  end if;
  insert into public.notifications (company_id, user_id, site_id, kind, data)
  select v.company_id, u, v.site_id, 'announcement',
         jsonb_build_object('id', v.id, 'title', left(v.title, 120), 'urgent', v.urgent, 'reminder', true,
                            'name', (select p.full_name from public.profiles p where p.id = auth.uid()))
  from app.announcement_audience(v.id) u
  where not exists (select 1 from public.announcement_reads r where r.announcement_id = v.id and r.user_id = u);
  get diagnostics n = row_count;
  update public.announcements set last_reminded_at = now() where id = v.id;
  return n;
end;
$fn$;

-- إعلاناتي: غير المؤرشفة في آخر 60 يوماً، وهل قرأتها
create function public.announcements_feed()
returns table (id uuid, site_id uuid, title text, body text, urgent boolean, author_id uuid, created_at timestamptz,
               read_at timestamptz)
language sql stable security definer set search_path = ''
as $fn$
  select a.id, a.site_id, a.title, a.body, a.urgent, a.author_id, a.created_at, r.read_at
  from public.announcements a
  left join public.announcement_reads r on r.announcement_id = a.id and r.user_id = auth.uid()
  where a.company_id = app.current_company_id() and a.archived_at is null
    and a.created_at > now() - interval '60 days'
    and exists (select 1 from app.announcement_audience(a.id) u where u = auth.uid())
  order by (r.read_at is null) desc, a.urgent desc, a.created_at desc
$fn$;

-- للناشر: كل إعلان يديره مع "قرأ س من ص"
create function public.announcements_admin(p_archived boolean default false)
returns table (id uuid, site_id uuid, title text, body text, urgent boolean, author_id uuid, created_at timestamptz,
               archived_at timestamptz, last_reminded_at timestamptz, audience integer, reads integer)
language sql stable security definer set search_path = ''
as $fn$
  select a.id, a.site_id, a.title, a.body, a.urgent, a.author_id, a.created_at, a.archived_at, a.last_reminded_at,
    (select count(*)::integer from app.announcement_audience(a.id)),
    (select count(*)::integer from public.announcement_reads r
     where r.announcement_id = a.id and r.user_id in (select app.announcement_audience(a.id)))
  from public.announcements a
  where a.company_id = app.current_company_id()
    and (a.archived_at is not null) = coalesce(p_archived, false)
    and app.can_manage_announcement(a.company_id, a.site_id)
  order by a.created_at desc
  limit 200
$fn$;

-- من قرأ ومتى، ومن لم يقرأ
create function public.announcement_status(p_id uuid)
returns table (user_id uuid, full_name public.i18n_text, site_id uuid, role_key text, read_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v public.announcements;
begin
  select * into v from public.announcements where id = p_id and company_id = app.current_company_id();
  if v.id is null or not app.can_manage_announcement(v.company_id, v.site_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  -- صف واحد لكل شخص ولو كان في أكثر من موقع (عضوية موقع الإعلان أولاً)
  return query
    select x.u, x.full_name, x.site_id, x.key, x.read_at from (
      select distinct on (u) u, p.full_name, m.site_id, r.key, rd.read_at
      from app.announcement_audience(p_id) u
      join public.profiles p on p.id = u
      join public.memberships m on m.user_id = u and m.company_id = v.company_id and m.active
      left join public.roles r on r.id = m.role_id
      left join public.announcement_reads rd on rd.announcement_id = p_id and rd.user_id = u
      order by u, (m.site_id is not distinct from v.site_id) desc, m.created_at, m.id
    ) x
    order by x.read_at nulls first, x.full_name ->> 'ar';
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4) التقرير اليومي التلقائي
-- ═══════════════════════════════════════════════════════════════════════════

create table public.daily_reports (
  company_id uuid not null references public.companies on delete cascade,
  day date not null,
  summary jsonb not null check (jsonb_typeof(summary) = 'object'),
  created_at timestamptz not null default now(),
  primary key (company_id, day)
);
alter table public.daily_reports enable row level security;
create policy daily_reports_select on public.daily_reports for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('reports.view'));
revoke insert, update, delete, truncate on public.daily_reports from authenticated;

-- ملخص يوم شركة (بتوقيتها). مرآة summarizeDay في packages/domain/src/comms.ts
create function app.daily_report_compute(p_company uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_tz text := app.company_tz(p_company);
  v_from timestamptz := p_day::timestamp at time zone v_tz;
  v_to timestamptz := (p_day + 1)::timestamp at time zone v_tz;
  v_att boolean := app.module_enabled(p_company, 'attendance');
begin
  return (
    with t as (
      select t.id, t.code, t.title, t.site_id, t.status, t.due_at, t.started_at, t.completed_at, t.expected_minutes,
             greatest(0, round(extract(epoch from (coalesce(t.started_at, least(now(), v_to)) - t.due_at)) / 60))::integer as late_min
      from public.tasks t
      where t.company_id = p_company and t.due_at >= v_from and t.due_at < v_to
    ), live as (
      select * from t where status <> 'cancelled'
    ), reasons as (
      select c.delay_reason, count(*)::integer as n
      from public.task_comments c join t on t.id = c.task_id
      where c.delay_reason is not null
      group by c.delay_reason
    ), blocks as (
      select k.value #>> '{}' as kind, count(distinct e.task_id)::integer as n
      from public.task_events e join t on t.id = e.task_id
      cross join lateral jsonb_array_elements(coalesce(e.data -> 'missing', '[]')) k
      where e.kind = 'transition' and e.to_status = 'blocked'
      group by 1
    ), att as (
      select a.user_id, max(a.late_minutes) as late_minutes
      from public.attendance a
      where v_att and a.company_id = p_company and a.review <> 'rejected'
        and a.check_in_at >= v_from and a.check_in_at < v_to
      group by a.user_id
    ), absent as (
      select distinct n.data ->> 'user' as user_id from public.notifications n
      where v_att and n.company_id = p_company and n.kind = 'absent'
        and n.created_at >= v_from and n.created_at < v_to
    ), ann as (
      select a.id, a.title,
             (select count(*)::integer from app.announcement_audience(a.id)) as audience,
             (select count(*)::integer from public.announcement_reads r
              where r.announcement_id = a.id and r.user_id in (select app.announcement_audience(a.id))) as reads
      from public.announcements a
      where a.company_id = p_company and a.archived_at is null and a.created_at < v_to
        and a.created_at >= v_from - interval '7 days'
    )
    select jsonb_build_object(
      'day', p_day,
      'tasks', jsonb_build_object(
        'due', (select count(*) from live),
        'completed', (select count(*) from live where status = 'completed'),
        'on_time', (select count(*) from live where app.on_time(started_at, due_at)),
        'late', (select count(*) from live where started_at is not null and not app.on_time(started_at, due_at)),
        'not_started', (select count(*) from live where started_at is null and status in ('new', 'checking', 'blocked', 'ready')),
        'blocked', (select count(*) from live where status = 'blocked'),
        'in_progress', (select count(*) from live where status in ('in_progress', 'pending_approval')),
        'cancelled', (select count(*) from t where status = 'cancelled')),
      'delay_reasons', coalesce((select jsonb_agg(jsonb_build_object('reason', delay_reason, 'count', n) order by n desc, delay_reason) from reasons), '[]'),
      'block_reasons', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'count', n) order by n desc, kind) from blocks), '[]'),
      'attendance', case when v_att then jsonb_build_object(
        'present', (select count(*) from att),
        'late', (select count(*) from att where late_minutes > 0),
        'absent', (select count(*) from absent where user_id not in (select user_id::text from att))) end,
      'announcements', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'audience', audience, 'reads', reads)
                                                  order by (audience - reads) desc) from ann where reads < audience), '[]'),
      'sites', coalesce((select jsonb_agg(x order by x.due desc) from (
          select s.id as site_id, s.name,
                 count(*)::integer as due,
                 count(*) filter (where l.status = 'completed')::integer as completed,
                 count(*) filter (where app.on_time(l.started_at, l.due_at))::integer as on_time,
                 count(*) filter (where l.started_at is not null and not app.on_time(l.started_at, l.due_at))::integer as late,
                 count(*) filter (where l.status = 'blocked')::integer as blocked
          from live l join public.sites s on s.id = l.site_id
          group by s.id, s.name) x), '[]'),
      'late_tasks', coalesce((select jsonb_agg(x order by x.late_min desc) from (
          select l.id, l.code, l.title, l.site_id, l.status, l.due_at, l.started_at, l.late_min,
                 (select c.delay_reason from public.task_comments c
                  where c.task_id = l.id and c.delay_reason is not null order by c.id desc limit 1) as reason
          from live l
          where l.status <> 'completed' and l.late_min > 5 or (l.started_at is not null and not app.on_time(l.started_at, l.due_at))
          order by l.late_min desc limit 10) x), '[]'))
  );
end;
$fn$;

-- اليوم المستحق تقريره الآن (بعد نهاية الدوام بتوقيت الشركة)، وإلا null. مرآة dailyReportDue
create function app.daily_report_due_day(p_work_hours jsonb, p_local timestamp) returns date
language plpgsql immutable set search_path = ''
as $fn$
declare
  v_start time := (p_work_hours ->> 'start')::time;
  v_end time := (p_work_hours ->> 'end')::time;
  d date;
  v_due timestamp;
begin
  -- اليوم وأمسه: الدوام الليلي (النهاية قبل البداية) ينتهي في اليوم التالي
  foreach d in array array[p_local::date, p_local::date - 1] loop
    if (p_work_hours -> 'days') @> to_jsonb(extract(dow from d)::integer) then
      v_due := d + v_end + case when v_end <= v_start then interval '1 day' else interval '0' end;
      if p_local >= v_due and p_local < v_due + interval '1 day' then
        return d;
      end if;
    end if;
  end loop;
  return null;
end;
$fn$;

-- كل 5 دقائق: يحفظ تقرير اليوم مرة لكل شركة بعد نهاية دوامها، ويرسل "التقرير جاهز"
create function app.daily_reports_tick() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  c record;
  v_day date;
  v_summary jsonb;
  n integer := 0;
begin
  for c in
    select co.id, s.work_hours, co.timezone from public.companies co
    join public.company_settings s on s.company_id = co.id
    where co.status = 'active'
  loop
    v_day := app.daily_report_due_day(c.work_hours, (now() at time zone c.timezone));
    continue when v_day is null or exists (select 1 from public.daily_reports r where r.company_id = c.id and r.day = v_day);
    v_summary := app.daily_report_compute(c.id, v_day);
    insert into public.daily_reports (company_id, day, summary) values (c.id, v_day, v_summary)
    on conflict do nothing;
    continue when not found;
    insert into public.notifications (company_id, user_id, kind, data)
    select distinct c.id, m.user_id, 'daily_report',
           jsonb_build_object('day', v_day, 'due', v_summary #> '{tasks,due}', 'completed', v_summary #> '{tasks,completed}',
                              'on_time', v_summary #> '{tasks,on_time}')
    from public.memberships m join public.roles r on r.id = m.role_id
    where m.company_id = c.id and m.active and (r.key = 'owner' or exists (
      select 1 from public.role_permissions rp where rp.role_id = m.role_id and rp.permission_key = 'reports.view'));
    n := n + 1;
  end loop;
  -- يُحفظ سنة
  delete from public.daily_reports where day < current_date - 400;
  return n;
end;
$fn$;
select cron.schedule('daily-reports', '*/5 * * * *', 'select app.daily_reports_tick()');

-- تقرير يوم: المحفوظ، وإلا "حتى الآن" محسوب لحظياً
create function public.daily_report(p_day date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.report_company(null, p_day, p_day);
  v jsonb;
begin
  if p_day > (now() at time zone app.company_tz(v_co))::date then
    raise exception 'invalid_time' using errcode = 'check_violation';
  end if;
  select r.summary || jsonb_build_object('generated_at', r.created_at, 'live', false) into v
  from public.daily_reports r where r.company_id = v_co and r.day = p_day;
  return coalesce(v, app.daily_report_compute(v_co, p_day) || jsonb_build_object('generated_at', now(), 'live', true));
end;
$fn$;

-- الأيام المحفوظة (الأحدث أولاً) بأرقامها الأساسية
create function public.daily_report_days(p_limit integer default 60) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.current_company_id();
begin
  if v_co is null or not app.has_permission('reports.view') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((select jsonb_agg(x order by x.day desc) from (
    select r.day, r.summary #> '{tasks,due}' as due, r.summary #> '{tasks,completed}' as completed,
           r.summary #> '{tasks,on_time}' as on_time
    from public.daily_reports r where r.company_id = v_co
    order by r.day desc limit least(greatest(coalesce(p_limit, 60), 1), 400)) x), '[]');
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5) بطاقة أدائي: بيانات الشخص نفسه فقط. مرآة summarizePerformance
-- ═══════════════════════════════════════════════════════════════════════════

create function public.my_performance(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v_co uuid := app.current_company_id();
  v_me uuid := auth.uid();
  v_tz text;
  v_today date;
  v_from timestamptz;
  v_to timestamptz;
  v_att boolean;
begin
  if v_co is null or v_me is null or not exists (
    select 1 from public.memberships m where m.user_id = v_me and m.company_id = v_co and m.active) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_days not in (7, 30) then
    raise exception 'invalid_time' using errcode = 'check_violation';
  end if;
  v_tz := app.company_tz(v_co);
  v_today := (now() at time zone v_tz)::date;
  v_from := (v_today - (p_days - 1))::timestamp at time zone v_tz;
  v_to := (v_today + 1)::timestamp at time zone v_tz;
  v_att := app.module_enabled(v_co, 'attendance');
  return (
    with t as (
      select t.id, (t.due_at at time zone v_tz)::date as d, t.status, t.due_at, t.started_at, t.completed_at, t.expected_minutes
      from public.tasks t
      where t.company_id = v_co and t.assignee_id = v_me and t.status <> 'cancelled'
        and t.due_at >= v_from and t.due_at < v_to and t.due_at <= now()
    ), a as (
      select (a.check_in_at at time zone v_tz)::date as d, max(a.late_minutes) as late_minutes
      from public.attendance a
      where v_att and a.company_id = v_co and a.user_id = v_me and a.review <> 'rejected'
        and a.check_in_at >= v_from and a.check_in_at < v_to
      group by 1
    ), days as (
      select g::date as d from generate_series(v_today - (p_days - 1), v_today, interval '1 day') g
    )
    select jsonb_build_object(
      'days_window', p_days,
      'due', (select count(*) from t),
      'completed', (select count(*) from t where status = 'completed'),
      'on_time', (select count(*) from t where app.on_time(started_at, due_at)),
      'completed_on_time', (select count(*) from t where status = 'completed'
                            and completed_at <= due_at + make_interval(mins => expected_minutes + 5)),
      'returned', (select count(distinct e.task_id) from public.task_events e join t on t.id = e.task_id where e.kind = 'rejected'),
      'attendance', case when v_att then jsonb_build_object(
        'days', (select count(*) from a),
        'late_days', (select count(*) from a where late_minutes > 0),
        'late_minutes', (select coalesce(sum(late_minutes), 0) from a)) end,
      'days', (select jsonb_agg(jsonb_build_object(
          'day', days.d,
          'due', (select count(*) from t where t.d = days.d),
          'completed', (select count(*) from t where t.d = days.d and t.status = 'completed'),
          'on_time', (select count(*) from t where t.d = days.d and app.on_time(t.started_at, t.due_at))) order by days.d) from days))
  );
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6) الإشعارات على الجوال: الفئة والصفحة
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function app.notification_to_push() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_self boolean := coalesce((new.data ->> 'self')::boolean, false);
begin
  perform app.queue_push(new.company_id, new.user_id,
    case new.kind when 'escalation' then 'escalation' when 'precheck' then 'precheck'
                  when 'attendance_review' then 'attendance' when 'attendance_request' then 'attendance'
                  when 'attendance_decided' then 'attendance' when 'absent' then 'attendance'
                  when 'break_over' then 'attendance' when 'point_empty' then 'attendance'
                  when 'cover_request' then 'attendance' when 'cover_answered' then 'attendance'
                  when 'handover' then 'attendance' when 'field_request' then 'attendance'
                  when 'field_request_decided' then 'attendance' when 'swap_request' then 'attendance'
                  when 'return_confirm' then 'attendance' when 'return_decided' then 'attendance'
                  when 'mention' then 'mentions' when 'task_comment' then 'tasks' when 'task_delay' then 'tasks'
                  when 'announcement' then 'announcements' when 'daily_report' then 'reports'
                  else 'schedule' end,
    new.kind, new.data,
    case when new.kind = 'precheck' then '/m/requests'
         when new.kind in ('attendance_review', 'attendance_request', 'absent') then '/console/attendance'
         when new.kind = 'attendance_decided' then '/m/attendance'
         when new.kind in ('cover_request', 'handover', 'field_request_decided', 'swap_request', 'return_decided')
              or (new.kind = 'break_over' and v_self)
              or (new.kind = 'return_confirm' and new.data ->> 'mode' = 'peer') then '/m/shift'
         when new.kind in ('point_empty', 'cover_answered', 'field_request', 'break_over', 'return_confirm') then '/m/field'
         when new.kind = 'announcement' then '/m/announcements'
         when new.kind = 'daily_report' then '/console/reports/daily?day=' || (new.data ->> 'day')
         when new.task_id is not null then '/m/tasks/' || new.task_id
         else '/m' end,
    new.kind || ':' || coalesce(new.task_id::text, new.data ->> 'id', new.id::text),
    new.kind in ('escalation', 'nobody_on_shift') or (new.kind = 'announcement' and coalesce((new.data ->> 'urgent')::boolean, false)));
  return null;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7) الصلاحيات على الدوال والبث المباشر
-- ═══════════════════════════════════════════════════════════════════════════

revoke execute on function app.roles_default_announce, app.append_only_child, app.daily_report_compute,
  app.daily_reports_tick, app.announcement_audience
  from public, anon, authenticated;
revoke execute on function app.user_can, app.can_manage_announcement, app.daily_report_due_day from public, anon;
grant execute on function app.user_can, app.can_manage_announcement, app.daily_report_due_day to authenticated, service_role;

revoke execute on function public.task_comment_add, public.chat_send, public.chat_send_voice, public.announcement_post,
  public.announcement_ack, public.announcement_archive, public.announcement_remind, public.announcements_feed,
  public.announcements_admin, public.announcement_status, public.daily_report, public.daily_report_days,
  public.my_performance
  from public, anon;
grant execute on function public.task_comment_add, public.chat_send, public.chat_send_voice, public.announcement_post,
  public.announcement_ack, public.announcement_archive, public.announcement_remind, public.announcements_feed,
  public.announcements_admin, public.announcement_status, public.daily_report, public.daily_report_days,
  public.my_performance
  to authenticated;

alter publication supabase_realtime add table public.task_comments, public.announcements, public.announcement_reads;
