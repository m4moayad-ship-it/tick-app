-- ═══════════════════════════════════════════════════════════════════════════
-- المحادثات والإشعارات
-- محادثات الموقع والقسم والمهمة والمباشرة، رسائل النظام من أحداث المهام، الإشارة @، الكتم، غير المقروء،
-- علامات التسليم والقراءة، تفضيلات الإشعارات، وصندوق صادر لإشعارات الجوال (Web Push) يرسلها خادم التطبيق.
-- ═══════════════════════════════════════════════════════════════════════════

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  kind text not null check (kind in ('site', 'department', 'task', 'direct')),
  site_id uuid,
  department_id uuid,
  task_id uuid,
  -- المباشرة: المعرّفان مرتبان، فلكل زوج محادثة واحدة
  direct_key text,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  check (kind <> 'site' or site_id is not null),
  check (kind <> 'department' or department_id is not null),
  check (kind <> 'task' or task_id is not null),
  check ((kind = 'direct') = (direct_key is not null)),
  foreign key (company_id, site_id) references public.sites (company_id, id) on delete cascade,
  foreign key (company_id, department_id) references public.departments (company_id, id) on delete cascade,
  foreign key (company_id, task_id) references public.tasks (company_id, id) on delete cascade
);
create unique index conversations_site_one on public.conversations (site_id) where kind = 'site';
create unique index conversations_department_one on public.conversations (department_id) where kind = 'department';
create unique index conversations_task_one on public.conversations (task_id) where kind = 'task';
create unique index conversations_direct_one on public.conversations (company_id, direct_key) where kind = 'direct';

-- حالة الشخص في المحادثة: آخر تسليم وقراءة، والكتم. تُنشأ عند أول قراءة أو كتم (وللمباشرة عند الإنشاء)
create table public.conversation_members (
  company_id uuid not null,
  conversation_id uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  last_delivered_at timestamptz,
  last_read_at timestamptz,
  muted_until timestamptz,
  created_at timestamptz not null default now(),
  primary key (conversation_id, user_id),
  foreign key (company_id, conversation_id) references public.conversations (company_id, id) on delete cascade
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create table public.messages (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  conversation_id uuid not null,
  -- null = رسالة نظام
  author_id uuid references public.profiles on delete set null,
  kind text not null check (kind in ('text', 'photo', 'system')),
  body text check (body is null or length(body) between 1 and 4000),
  photo_path text,
  -- رسالة النظام: الحدث والبيانات، والنص يُبنى في الواجهة بلغة القارئ
  event text,
  data jsonb,
  mentions uuid[] not null default '{}',
  urgent boolean not null default false,
  client_id uuid,
  created_at timestamptz not null default now(),
  check (kind <> 'text' or body is not null),
  check (kind <> 'photo' or photo_path is not null),
  check ((kind = 'system') = (event is not null and author_id is null)),
  foreign key (company_id, conversation_id) references public.conversations (company_id, id) on delete cascade
);
create index messages_conversation_idx on public.messages (conversation_id, id desc);
create unique index messages_client_once on public.messages (author_id, client_id) where client_id is not null;

-- الرسائل لا تُعدّل ولا تُحذف (سجل تشغيلي)
create function app.messages_append_only() returns trigger
language plpgsql set search_path = ''
as $fn$
begin
  raise exception 'append_only' using errcode = 'insufficient_privilege';
end;
$fn$;
create trigger messages_no_update before update or delete on public.messages
for each row when (current_setting('app.allow_message_cleanup', true) is distinct from 'on')
execute function app.messages_append_only();

-- ── تفضيلات الإشعارات ────────────────────────────────────────────────────────
alter table public.user_preferences
  add column notify jsonb not null default
    '{"direct": true, "mentions": true, "tasks": true, "groups": false, "escalation": true, "precheck": true, "schedule": true, "quiet_from": null, "quiet_to": null}'
    check (jsonb_typeof(notify) = 'object');

-- اشتراكات الجوال (Web Push) لكل جهاز
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 60 and 120),
  auth text not null check (length(auth) between 16 and 40),
  user_agent text check (user_agent is null or length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- الصندوق الصادر: كل إشعار جوال ينتظر هنا حتى يرسله خادم التطبيق (كل دقيقة، وفوراً بعد الإرسال)
create table public.push_outbox (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null,
  data jsonb not null default '{}',
  url text not null,
  tag text,
  urgent boolean not null default false,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  attempts smallint not null default 0,
  error text
);
create index push_outbox_pending on public.push_outbox (created_at) where sent_at is null;

-- ═══════════════════════════════════════════════════════════════════════════
-- الوصول
-- ═══════════════════════════════════════════════════════════════════════════

create function app.is_owner(p_user uuid, p_company uuid) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select exists (select 1 from public.memberships m join public.roles r on r.id = m.role_id
                 where m.user_id = p_user and m.company_id = p_company and m.active and r.key = 'owner')
$fn$;

-- من يرى المحادثة: أعضاء الموقع؛ أعضاء القسم ومدير موقعه؛ من في موقع المهمة؛ طرفا المباشرة. والمالك يرى الجماعية
create function app.can_access_conversation(p_conv uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select coalesce((
    select case c.kind
      when 'site' then app.is_owner(p_user, c.company_id) or exists (
        select 1 from public.memberships m where m.user_id = p_user and m.site_id = c.site_id and m.active)
      when 'department' then app.is_owner(p_user, c.company_id) or exists (
        select 1 from public.memberships m join public.roles r on r.id = m.role_id
        join public.departments d on d.id = c.department_id
        where m.user_id = p_user and m.company_id = c.company_id and m.active
          and (m.department_id = c.department_id or (r.key = 'branch_manager' and (d.site_id is null or m.site_id = d.site_id))))
      when 'task' then app.is_owner(p_user, c.company_id) or exists (
        select 1 from public.tasks t join public.memberships m on m.company_id = t.company_id and m.site_id = t.site_id
        where t.id = c.task_id and m.user_id = p_user and m.active)
      else exists (select 1 from public.conversation_members cm where cm.conversation_id = c.id and cm.user_id = p_user)
    end
    from public.conversations c where c.id = p_conv
  ), false)
$fn$;

-- كل من يصله ما يُكتب في المحادثة (للإشعارات)
create function app.conversation_audience(p_conv uuid) returns setof uuid
language sql stable security definer set search_path = ''
as $fn$
  select distinct m.user_id
  from public.conversations c
  join public.memberships m on m.company_id = c.company_id and m.active
  where c.id = p_conv and c.kind <> 'direct' and app.can_access_conversation(c.id, m.user_id)
  union
  select cm.user_id from public.conversation_members cm join public.conversations c on c.id = cm.conversation_id
  where cm.conversation_id = p_conv and c.kind = 'direct'
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- إنشاء المحادثات: الموقع والقسم تلقائياً، والمهمة عند أول حاجة، والمباشرة عند الطلب
-- ═══════════════════════════════════════════════════════════════════════════

create function app.ensure_site_conversation() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  if tg_table_name = 'sites' then
    insert into public.conversations (company_id, kind, site_id) values (new.company_id, 'site', new.id) on conflict do nothing;
  else
    insert into public.conversations (company_id, kind, department_id) values (new.company_id, 'department', new.id) on conflict do nothing;
  end if;
  return new;
end;
$fn$;
create trigger sites_conversation after insert on public.sites for each row execute function app.ensure_site_conversation();
create trigger departments_conversation after insert on public.departments for each row execute function app.ensure_site_conversation();
insert into public.conversations (company_id, kind, site_id) select company_id, 'site', id from public.sites on conflict do nothing;
insert into public.conversations (company_id, kind, department_id) select company_id, 'department', id from public.departments on conflict do nothing;

create function app.task_conversation(p_task uuid) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v uuid;
begin
  select id into v from public.conversations where task_id = p_task and kind = 'task';
  if v is null then
    insert into public.conversations (company_id, kind, task_id)
    select company_id, 'task', id from public.tasks where id = p_task
    on conflict do nothing
    returning id into v;
    if v is null then
      select id into v from public.conversations where task_id = p_task and kind = 'task';
    end if;
  end if;
  return v;
end;
$fn$;

create function public.chat_task_conversation(p_task uuid) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v uuid;
begin
  if not exists (select 1 from public.tasks where id = p_task and company_id = app.current_company_id()) then
    raise exception 'task_not_found' using errcode = 'no_data_found';
  end if;
  v := app.task_conversation(p_task);
  if not app.can_access_conversation(v, auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return v;
end;
$fn$;

create function public.chat_direct(p_user uuid) returns uuid
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_key text;
  v uuid;
begin
  if v_company is null or p_user is null or p_user = auth.uid() or not exists (
    select 1 from public.memberships m where m.user_id = p_user and m.company_id = v_company and m.active) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  v_key := least(auth.uid()::text, p_user::text) || ':' || greatest(auth.uid()::text, p_user::text);
  select id into v from public.conversations where company_id = v_company and kind = 'direct' and direct_key = v_key;
  if v is null then
    insert into public.conversations (company_id, kind, direct_key) values (v_company, 'direct', v_key)
    on conflict do nothing returning id into v;
    if v is null then
      select id into v from public.conversations where company_id = v_company and kind = 'direct' and direct_key = v_key;
    end if;
    insert into public.conversation_members (company_id, conversation_id, user_id)
    values (v_company, v, auth.uid()), (v_company, v, p_user) on conflict do nothing;
  end if;
  return v;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- الإرسال والقراءة والكتم
-- ═══════════════════════════════════════════════════════════════════════════

-- هل الآن ضمن ساعات الهدوء للشخص؟
create function app.in_quiet_hours(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select coalesce((
    select case
      when p.notify ->> 'quiet_from' is null or p.notify ->> 'quiet_to' is null then false
      when (p.notify ->> 'quiet_from')::time <= (p.notify ->> 'quiet_to')::time
        then (now() at time zone 'Asia/Riyadh')::time between (p.notify ->> 'quiet_from')::time and (p.notify ->> 'quiet_to')::time
      else (now() at time zone 'Asia/Riyadh')::time >= (p.notify ->> 'quiet_from')::time
        or (now() at time zone 'Asia/Riyadh')::time < (p.notify ->> 'quiet_to')::time
    end
    from public.user_preferences p where p.user_id = p_user), false)
$fn$;

-- يضع إشعار جوال في الصندوق إن سمحت تفضيلات الشخص (الفئة) وساعات الهدوء (العاجل يتجاوزها) ولديه جهاز مشترك
create function app.queue_push(p_company uuid, p_user uuid, p_category text, p_kind text, p_data jsonb, p_url text, p_tag text, p_urgent boolean)
returns void
language sql security definer set search_path = ''
as $fn$
  insert into public.push_outbox (company_id, user_id, kind, data, url, tag, urgent)
  select p_company, p_user, p_kind, coalesce(p_data, '{}'), p_url, p_tag, coalesce(p_urgent, false)
  where exists (select 1 from public.push_subscriptions s where s.user_id = p_user)
    and coalesce((select (p.notify ->> p_category)::boolean from public.user_preferences p where p.user_id = p_user),
                  p_category <> 'groups')
    and (coalesce(p_urgent, false) or not app.in_quiet_hours(p_user))
$fn$;

create function public.chat_send(
  p_conversation uuid, p_body text default null, p_photo_path text default null,
  p_mentions uuid[] default '{}', p_urgent boolean default false, p_client_id uuid default null
) returns bigint
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  v_conv public.conversations;
  v_id bigint;
  v_body text := nullif(btrim(p_body), '');
  v_mentions uuid[];
  v_author jsonb;
  u uuid;
begin
  select * into v_conv from public.conversations where id = p_conversation and company_id = v_company;
  if v_conv.id is null or not app.can_access_conversation(v_conv.id, auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v_body is null and p_photo_path is null then
    raise exception 'message_empty' using errcode = 'check_violation';
  end if;
  if p_photo_path is not null and split_part(p_photo_path, '/', 1) <> v_company::text then
    raise exception 'invalid_path' using errcode = 'check_violation';
  end if;
  -- نفس الرسالة من نفس الجهاز مرة واحدة (إعادة الإرسال بعد انقطاع)
  if p_client_id is not null then
    select id into v_id from public.messages where author_id = auth.uid() and client_id = p_client_id;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  -- الإشارة فقط لمن يرى المحادثة
  select coalesce(array_agg(distinct m), '{}') into v_mentions
  from unnest(coalesce(p_mentions, '{}')) m
  where m <> auth.uid() and app.can_access_conversation(v_conv.id, m);

  insert into public.messages (company_id, conversation_id, author_id, kind, body, photo_path, mentions, urgent, client_id)
  values (v_company, v_conv.id, auth.uid(), case when p_photo_path is not null then 'photo' else 'text' end,
          v_body, p_photo_path, v_mentions, coalesce(p_urgent, false), p_client_id)
  returning id into v_id;
  update public.conversations set last_message_at = now() where id = v_conv.id;
  insert into public.conversation_members (company_id, conversation_id, user_id, last_read_at, last_delivered_at)
  values (v_company, v_conv.id, auth.uid(), now(), now())
  on conflict (conversation_id, user_id) do update set last_read_at = now(), last_delivered_at = now();

  -- إشعار الجوال: المذكور دائماً، والمباشرة، والمهمة لمنفذها ومن كتب فيها، والمجموعات لمن فعّلها؛ إلا من كتمها
  select jsonb_build_object('name', p.full_name) into v_author from public.profiles p where p.id = auth.uid();
  for u in select a from app.conversation_audience(v_conv.id) a where a <> auth.uid() loop
    -- المكتومة لا تُشعر، إلا الإشارة
    perform app.queue_push(v_company, u,
      case when u = any (v_mentions) then 'mentions'
           when v_conv.kind = 'direct' then 'direct'
           when v_conv.kind = 'task' then 'tasks'
           else 'groups' end,
      case when u = any (v_mentions) then 'mention' else 'message' end,
      v_author || jsonb_build_object('body', left(coalesce(v_body, ''), 140), 'photo', p_photo_path is not null,
        'conversation', v_conv.id, 'message', v_id, 'kind', v_conv.kind),
      '/m/chat/' || v_conv.id, 'chat:' || v_conv.id, coalesce(p_urgent, false))
    where (u = any (v_mentions) or not exists (
             select 1 from public.conversation_members cm where cm.conversation_id = v_conv.id and cm.user_id = u and cm.muted_until > now()))
      and (v_conv.kind <> 'task' or u = any (v_mentions)
           or exists (select 1 from public.tasks t where t.id = v_conv.task_id and t.assignee_id = u)
           or exists (select 1 from public.messages x where x.conversation_id = v_conv.id and x.author_id = u));
  end loop;
  return v_id;
end;
$fn$;

-- يصل الجهاز: كل محادثاتي التي فيها جديد تُعلَّم "وصلت"
create function public.chat_mark_delivered() returns integer
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
  n integer;
begin
  insert into public.conversation_members (company_id, conversation_id, user_id, last_delivered_at)
  select c.company_id, c.id, auth.uid(), now()
  from public.conversations c
  where c.company_id = v_company and c.last_message_at is not null and app.can_access_conversation(c.id, auth.uid())
  on conflict (conversation_id, user_id) do update set last_delivered_at = now()
  where public.conversation_members.last_delivered_at is null
     or public.conversation_members.last_delivered_at < (select last_message_at from public.conversations where id = excluded.conversation_id);
  get diagnostics n = row_count;
  return n;
end;
$fn$;

create function public.chat_mark_read(p_conversation uuid) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
begin
  if not app.can_access_conversation(p_conversation, auth.uid())
     or not exists (select 1 from public.conversations where id = p_conversation and company_id = v_company) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  insert into public.conversation_members (company_id, conversation_id, user_id, last_read_at, last_delivered_at)
  values (v_company, p_conversation, auth.uid(), now(), now())
  on conflict (conversation_id, user_id) do update set last_read_at = now(), last_delivered_at = now();
end;
$fn$;

-- الكتم حتى وقت، أو دائماً (null = إلغاء)
create function public.chat_mute(p_conversation uuid, p_until timestamptz) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_company uuid := app.current_company_id();
begin
  if not app.can_access_conversation(p_conversation, auth.uid())
     or not exists (select 1 from public.conversations where id = p_conversation and company_id = v_company) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  insert into public.conversation_members (company_id, conversation_id, user_id, muted_until)
  values (v_company, p_conversation, auth.uid(), p_until)
  on conflict (conversation_id, user_id) do update set muted_until = excluded.muted_until;
end;
$fn$;

-- صندوق المحادثات: ما أراه، آخر رسالة، غير المقروء، الكتم
create function public.chat_inbox()
returns table (
  conversation_id uuid, kind text, site_id uuid, department_id uuid, task_id uuid, other_user uuid,
  last_message_at timestamptz, unread integer, muted_until timestamptz, last_message jsonb
)
language sql stable security definer set search_path = ''
as $fn$
  select c.id, c.kind, c.site_id, c.department_id, c.task_id,
    case when c.kind = 'direct' then (select cm2.user_id from public.conversation_members cm2
                                      where cm2.conversation_id = c.id and cm2.user_id <> auth.uid() limit 1) end,
    c.last_message_at,
    (select count(*)::integer from public.messages m
     where m.conversation_id = c.id and m.created_at > coalesce(me.last_read_at, '-infinity')
       and m.author_id is distinct from auth.uid() and m.kind <> 'system'),
    me.muted_until,
    (select to_jsonb(x) from (select m.id, m.author_id, m.kind, m.body, m.event, m.data, m.created_at
                              from public.messages m where m.conversation_id = c.id order by m.id desc limit 1) x)
  from public.conversations c
  left join public.conversation_members me on me.conversation_id = c.id and me.user_id = auth.uid()
  where c.company_id = app.current_company_id()
    and (c.kind in ('site', 'department', 'direct') or c.last_message_at is not null)
    and app.can_access_conversation(c.id, auth.uid())
$fn$;

-- حالة رسائلي: كم من الآخرين استلم وقرأ (لعلامات التسليم)
create function public.chat_receipts(p_conversation uuid)
returns table (user_id uuid, last_delivered_at timestamptz, last_read_at timestamptz)
language sql stable security definer set search_path = ''
as $fn$
  select cm.user_id, cm.last_delivered_at, cm.last_read_at from public.conversation_members cm
  where cm.conversation_id = p_conversation and cm.user_id <> auth.uid()
    and app.can_access_conversation(p_conversation, auth.uid())
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- رسائل النظام: أحداث المهمة تظهر في محادثتها (النص في الواجهة)
-- ═══════════════════════════════════════════════════════════════════════════

create function app.post_task_event() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_event text;
  v_conv uuid;
  v_task public.tasks;
begin
  v_event := case
    when new.kind = 'transition' and new.to_status = 'blocked' then 'task_blocked'
    when new.kind = 'transition' and new.to_status = 'ready' and coalesce((new.data ->> 'override')::boolean, false) then 'task_override'
    when new.kind = 'transition' and new.to_status = 'ready' then 'task_ready'
    when new.kind = 'transition' and new.to_status = 'in_progress' then 'task_started'
    when new.kind = 'transition' and new.to_status = 'pending_approval' then 'task_submitted'
    when new.kind = 'transition' and new.to_status = 'completed' then 'task_completed'
    when new.kind = 'transition' and new.to_status = 'cancelled' then 'task_cancelled'
    when new.kind = 'approved' then 'task_approved'
    when new.kind = 'rejected' then 'task_rejected'
    when new.kind = 'escalated' then 'task_escalated'
    when new.kind = 'assigned' then 'task_assigned'
    when new.kind = 'flag' then 'task_flagged'
  end;
  if v_event is null then
    return null;
  end if;
  -- "جاهزة" بعد "متوقفة" فقط؛ جاهزة من أول فحص لا تستحق رسالة
  if v_event = 'task_ready' and not exists (
    select 1 from public.task_events e where e.task_id = new.task_id and e.kind = 'transition' and e.to_status = 'blocked' and e.id < new.id) then
    return null;
  end if;
  select * into v_task from public.tasks where id = new.task_id;
  v_conv := app.task_conversation(new.task_id);
  insert into public.messages (company_id, conversation_id, kind, event, data)
  values (new.company_id, v_conv, 'system', v_event,
    jsonb_strip_nulls(jsonb_build_object('code', v_task.code, 'actor', new.actor_id, 'reason', new.reason, 'level', new.data -> 'level',
                                         'assignee', coalesce(new.data ->> 'assignee', v_task.assignee_id::text))));
  update public.conversations set last_message_at = now() where id = v_conv;
  -- رفض المهمة يصل منفذها على الجوال
  if v_event = 'task_rejected' and v_task.assignee_id is not null then
    perform app.queue_push(v_task.company_id, v_task.assignee_id, 'tasks', 'task_rejected',
      jsonb_build_object('code', v_task.code, 'title', v_task.title), '/m/tasks/' || v_task.id, 'task:' || v_task.id, false);
  end if;
  return null;
end;
$fn$;
create trigger task_events_to_chat after insert on public.task_events
for each row execute function app.post_task_event();

-- الإشعارات داخل التطبيق تصل الجوال أيضاً حسب الفئة؛ التصعيد وغياب المناوبة عاجلان
create function app.notification_to_push() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
begin
  perform app.queue_push(new.company_id, new.user_id,
    case new.kind when 'escalation' then 'escalation' when 'precheck' then 'precheck' else 'schedule' end,
    new.kind, new.data,
    case when new.kind = 'precheck' then '/m/requests'
         when new.task_id is not null then '/m/tasks/' || new.task_id
         else '/m' end,
    new.kind || ':' || coalesce(new.task_id::text, new.id::text),
    new.kind in ('escalation', 'nobody_on_shift'));
  return null;
end;
$fn$;
create trigger notifications_to_push after insert on public.notifications
for each row execute function app.notification_to_push();

-- ═══════════════════════════════════════════════════════════════════════════
-- الصندوق الصادر: يُستلم ويُغلق بمفتاح الخدمة فقط (خادم التطبيق)
-- ═══════════════════════════════════════════════════════════════════════════

create function public.push_claim(p_limit integer default 100)
returns table (id bigint, user_id uuid, kind text, data jsonb, url text, tag text, urgent boolean, locale text,
               subscriptions jsonb)
language sql security definer set search_path = ''
as $fn$
  with picked as (
    update public.push_outbox o set claimed_at = now(), attempts = o.attempts + 1
    where o.id in (
      select x.id from public.push_outbox x
      where x.sent_at is null and x.attempts < 5
        and (x.claimed_at is null or x.claimed_at < now() - interval '2 minutes')
        and x.created_at > now() - interval '1 day'
      order by x.urgent desc, x.id
      limit p_limit
      for update skip locked)
    returning o.*
  )
  select p.id, p.user_id, p.kind, p.data, p.url, p.tag, p.urgent, coalesce(pr.locale, 'ar'),
    coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
              from public.push_subscriptions s where s.user_id = p.user_id), '[]')
  from picked p join public.profiles pr on pr.id = p.user_id
$fn$;

-- النتيجة: المرسلة تُغلق، والاشتراكات المنتهية (404/410) تُحذف
create function public.push_done(p_sent bigint[], p_failed jsonb default '[]', p_gone uuid[] default '{}') returns void
language plpgsql security definer set search_path = ''
as $fn$
begin
  update public.push_outbox set sent_at = now(), error = null where id = any (coalesce(p_sent, '{}'));
  update public.push_outbox o set error = left(f ->> 'error', 200), claimed_at = null
  from jsonb_array_elements(coalesce(p_failed, '[]')) f where o.id = (f ->> 'id')::bigint;
  delete from public.push_subscriptions where id = any (coalesce(p_gone, '{}'));
  update public.push_subscriptions set last_used_at = now()
  where user_id in (select user_id from public.push_outbox where id = any (coalesce(p_sent, '{}')));
end;
$fn$;
revoke execute on function public.push_claim(integer), public.push_done(bigint[], jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.push_claim(integer), public.push_done(bigint[], jsonb, uuid[]) to service_role;

-- تنظيف الصادر القديم (لا قيمة له بعد يوم)
select cron.schedule('push-outbox-cleanup', '17 3 * * *', $$delete from public.push_outbox where created_at < now() - interval '3 days'$$);

-- ═══════════════════════════════════════════════════════════════════════════
-- الأمان
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_outbox enable row level security;

create policy conversations_select on public.conversations for select to authenticated
  using (company_id = app.current_company_id() and app.can_access_conversation(id, auth.uid()));
create policy conversation_members_select on public.conversation_members for select to authenticated
  using (company_id = app.current_company_id() and app.can_access_conversation(conversation_id, auth.uid()));
create policy messages_select on public.messages for select to authenticated
  using (company_id = app.current_company_id() and app.can_access_conversation(conversation_id, auth.uid()));
revoke insert, update, delete, truncate on public.conversations, public.conversation_members, public.messages from authenticated;

-- اشتراكات الجوال: كل شخص أجهزته فقط
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.push_outbox from authenticated, anon;

-- صور المحادثات: مخزن خاص، مجلد لكل شركة ثم محادثة؛ يرفع ويقرأ من يرى المحادثة
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-photos', 'chat-photos', false, 5242880, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

create policy chat_photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-photos'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and app.can_access_conversation(((storage.foldername(name))[2])::uuid, auth.uid()));
create policy chat_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-photos'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and app.can_access_conversation(((storage.foldername(name))[2])::uuid, auth.uid()));

alter publication supabase_realtime add table public.messages, public.conversation_members;
