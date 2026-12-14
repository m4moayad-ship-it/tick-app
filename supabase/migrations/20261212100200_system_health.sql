-- صحة النظام في لوحة المنصة — آخر تشغيل لكل مهمة مجدولة واستهلاك الباقة المجانية.
-- مهام القاعدة من سجل pg_cron، ومهام الخادم (حذف الملفات، إشعارات الجوال) والنسخة الاحتياطية تسجّل نبضة.
-- مرآتها packages/domain/src/health.ts.

-- ── نبضات المهام التي تعمل خارج القاعدة ────────────────────────────────────────
create table app.job_beats (
  job text primary key check (job in ('storage-retention', 'push-dispatch', 'backup')),
  last_ok_at timestamptz,
  last_error_at timestamptz,
  last_error text
);
alter table app.job_beats enable row level security;
revoke all on app.job_beats from public, anon, authenticated;

-- مفتاح الخدمة فقط (مؤقت Cloudflare) أو صاحب القاعدة (مهمة النسخة الاحتياطية برابط القاعدة)
create function public.health_beat(p_job text, p_ok boolean, p_error text default null) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_job not in ('storage-retention', 'push-dispatch', 'backup') then
    raise exception 'unknown_job' using errcode = '22023';
  end if;
  insert into app.job_beats as b (job, last_ok_at, last_error_at, last_error)
  values (p_job, case when p_ok then now() end, case when not p_ok then now() end,
          case when not p_ok then left(coalesce(p_error, 'failed'), 200) end)
  on conflict (job) do update set
    last_ok_at = case when p_ok then now() else b.last_ok_at end,
    last_error_at = case when not p_ok then now() else b.last_error_at end,
    last_error = case when not p_ok then left(coalesce(p_error, 'failed'), 200) else b.last_error end;
end;
$$;
revoke execute on function public.health_beat from public, anon, authenticated;
grant execute on function public.health_beat to service_role;

-- سجل pg_cron يكبر بلا حد (مهمة كل 10 ثوانٍ ≈ 8600 صف يومياً) ويأكل سعة الباقة: يُحفظ 7 أيام فقط
select cron.schedule('cron-history-cleanup', '41 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);

-- ── الحالة (مرآتها jobStatus؛ مستوى الاستهلاك capacityLevel في الواجهة كالنظرة العامة) ─────────────────────────────────────
create function app.health_job_status(
  p_exists boolean, p_last_ok timestamptz, p_last_failed timestamptz, p_late_minutes integer
) returns text
language sql stable set search_path = ''
as $$
  select case
    when not p_exists then 'missing'
    when p_last_failed is not null and (p_last_ok is null or p_last_failed > p_last_ok) then 'failed'
    when p_last_ok is null then 'never'
    when now() - p_last_ok > make_interval(mins => p_late_minutes) then 'late'
    else 'ok' end
$$;

create function public.platform_system_health() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_db bigint := pg_database_size(current_database());
  v_db_limit bigint := 500::bigint * 1024 * 1024;
  v_files bigint;
  v_files_limit bigint := 1024::bigint * 1024 * 1024;
  v_jobs jsonb;
begin
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0) into v_files from storage.objects o;

  with defs (key, source, name, late) as (values
    ('daily_reports', 'cron', 'daily-reports', 20),
    ('storage_retention', 'beat', 'storage-retention', 180),
    ('field_alerts', 'cron', 'field-sweep', 10),
    ('contracts', 'cron', 'platform-contracts-daily', 26 * 60),
    ('inventory_alerts', 'cron', 'inventory-alerts-daily', 26 * 60),
    ('document_alerts', 'cron', 'document-alerts-daily', 26 * 60),
    ('scheduler', 'cron', 'scheduler-tick', 10),
    ('readiness', 'cron', 'readiness-jobs', 5),
    ('push', 'beat', 'push-dispatch', 10),
    ('backup', 'beat', 'backup', 26 * 60)
  ), cron_state as (
    select d.key, (j.jobid is not null and j.active) as exists_,
           (select max(r.end_time) from cron.job_run_details r where r.jobid = j.jobid and r.status = 'succeeded') as last_ok,
           (select max(r.end_time) from cron.job_run_details r where r.jobid = j.jobid and r.status = 'failed') as last_failed,
           (select left(r.return_message, 200) from cron.job_run_details r
            where r.jobid = j.jobid and r.status = 'failed' order by r.end_time desc limit 1) as error
    from defs d left join cron.job j on j.jobname = d.name
    where d.source = 'cron'
  ), beat_state as (
    select d.key, true as exists_, b.last_ok_at as last_ok, b.last_error_at as last_failed, b.last_error as error
    from defs d left join app.job_beats b on b.job = d.name
    where d.source = 'beat'
  ), s as (
    select * from cron_state union all select * from beat_state
  )
  select jsonb_agg(jsonb_build_object(
    'key', d.key, 'source', d.source, 'late_minutes', d.late,
    'status', app.health_job_status(s.exists_, s.last_ok, s.last_failed, d.late),
    'last_ok_at', s.last_ok, 'last_failed_at', s.last_failed,
    'error', case when s.last_failed is not null and (s.last_ok is null or s.last_failed > s.last_ok) then s.error end
  ) order by array_position(array['daily_reports', 'storage_retention', 'field_alerts', 'contracts', 'inventory_alerts',
                                   'document_alerts', 'scheduler', 'readiness', 'push', 'backup'], d.key))
  into v_jobs
  from defs d join s on s.key = d.key;

  return jsonb_build_object(
    'checked_at', now(),
    'jobs', v_jobs,
    'usage', jsonb_build_object(
      'db_bytes', v_db, 'db_limit', v_db_limit,
      'files_bytes', v_files, 'files_limit', v_files_limit));
end;
$$;

revoke execute on function app.health_job_status from public, anon, authenticated;
revoke execute on function public.platform_system_health from public, anon;
grant execute on function public.platform_system_health to authenticated;
