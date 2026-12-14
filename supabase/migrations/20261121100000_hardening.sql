-- التحصين (ASVS L2) والأداء.

-- ── الزائر بلا جلسة لا يستدعي أي دالة ─────────────────────────────────────────────
-- الدوال تتحقق من الجلسة في داخلها، لكن الأفضل ألا تُستدعى أصلاً. من يملك التنفيذ اليوم (المستخدم المسجّل
-- أو الخدمة) يبقى له بمنح صريح، ثم يُسحب من public و anon. دوال الامتدادات (PostGIS) خارج public أصلاً.
do $do$
declare
  r record;
begin
  for r in
    select p.oid, p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    if has_function_privilege('authenticated', r.oid, 'execute') then
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
    if has_function_privilege('service_role', r.oid, 'execute') then
      execute format('grant execute on function %s to service_role', r.sig);
    end if;
    execute format('revoke execute on function %s from public, anon', r.sig);
  end loop;
end $do$;

-- الدوال الجديدة مستقبلاً: لا تنفيذ افتراضي للجميع
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- ── فهارس التقارير والمؤشرات ──────────────────────────────────────────
create index if not exists tasks_company_due_idx on public.tasks (company_id, due_at);
create index if not exists tasks_override_idx on public.tasks (company_id, override_at) where override_at is not null;
create index if not exists task_events_company_kind_idx on public.task_events (company_id, kind, at);
create index if not exists task_events_blocked_idx on public.task_events (task_id, id) where kind = 'transition' and from_status = 'blocked';
create index if not exists stock_movements_company_at_idx on public.stock_movements (company_id, at);
create index if not exists attendance_company_idx on public.attendance (company_id, check_in_at);
create index if not exists notifications_company_kind_idx on public.notifications (company_id, kind, created_at);
create index if not exists shortage_requests_open_idx on public.shortage_requests (company_id, status) where status <> 'resolved';
create index if not exists task_steps_out_of_range_idx on public.task_steps (done_at) where cardinality(out_of_range) > 0;

-- ── حذف الحساب (PDPL و ASVS V8.3) ───────────────────────────────────────────
-- لا نحذف السجلات (الحضور، الأحداث، التدقيق للشركة) بل نُخفي هوية الشخص فيها: الاسم "مستخدم محذوف"،
-- بلا جوال ولا إيميل، وتُغلق كل أجهزته وجلساته ويُمنع الدخول. حسابات العرض لا تُحذف، وآخر مالك لشركة لا يُحذف.
alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('insert', 'update', 'delete', 'sign_in', 'override', 'custom', 'attendance_review', 'attendance_decide', 'account_deleted'));

create function public.account_delete(p_confirm text) returns void
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  r record;
begin
  if v_uid is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(p_confirm, '') <> 'delete' then
    raise exception 'reason_required' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.memberships m join public.companies c on c.id = m.company_id where m.user_id = v_uid and c.is_demo) then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if exists (
    select 1 from public.memberships m join public.roles ro on ro.id = m.role_id
    where m.user_id = v_uid and m.active and ro.key = 'owner'
      and not exists (select 1 from public.memberships m2 join public.roles r2 on r2.id = m2.role_id
                      where m2.company_id = m.company_id and m2.active and r2.key = 'owner' and m2.user_id <> v_uid)) then
    raise exception 'last_owner' using errcode = 'check_violation';
  end if;

  for r in select distinct company_id from public.memberships where user_id = v_uid loop
    perform app.append_audit(r.company_id, v_uid, 'account_deleted', 'profiles', v_uid::text, null, null);
  end loop;
  update public.profiles set full_name = '{"ar": "مستخدم محذوف", "en": "Deleted user"}', phone = null where id = v_uid;
  update public.memberships set active = false where user_id = v_uid;
  update public.devices set revoked_at = now() where user_id = v_uid and revoked_at is null;
  delete from public.push_subscriptions where user_id = v_uid;
  delete from public.user_preferences where user_id = v_uid;
  delete from auth.sessions where user_id = v_uid;
  update auth.users set email = 'deleted-' || v_uid || '@invalid.tick', phone = null, raw_user_meta_data = '{}',
    banned_until = 'infinity' where id = v_uid;
end;
$fn$;
grant execute on function public.account_delete to authenticated;
revoke execute on function public.account_delete from public, anon;
