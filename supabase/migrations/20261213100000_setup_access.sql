-- إذن الإعداد: مسؤول المنصة يدخل الشركة الجديدة بلا إذن منها طوال فترة التجهيز، ويقفله بنفسه عند التسليم.
-- • يُفتح عند إنشاء الشركة لمدة 30 يوماً (كان 7)، ويمدّده المسؤول 30 يوماً أخرى ما دام لم يُقفل.
-- • القفل نهائي: إذا أقفله المسؤول، أو ألغته الشركة أو استبدلته بإذن منها، لا يُفتح من المنصة مرة أخرى.
--   بعدها يبقى الدخول بإذن من الشركة أو دخول الطوارئ المسجّل.
-- • كل فتح وقفل يُسجّل في سجل المنصة، وتغيّر الأذونات يُسجّل في سجل تدقيق الشركة (خطاف audit_row الموجود).

alter table public.companies add column setup_closed_at timestamptz;

-- مدة إذن الإعداد في مكان واحد
create function app.setup_access_days() returns integer
language sql immutable as $$ select 30 $$;

-- إلغاء إذن الإعداد بأي طريق (المنصة أو الشركة) يقفله نهائياً
create function app.setup_grant_closed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.companies set setup_closed_at = coalesce(setup_closed_at, now()) where id = new.company_id;
  return new;
end;
$$;
create trigger company_access_grants_setup_closed after update of revoked_at on public.company_access_grants
for each row when (new.kind = 'setup' and old.revoked_at is null and new.revoked_at is not null)
execute function app.setup_grant_closed();

-- حالة إذن الإعداد لصفحة الشركة في لوحة المنصة
create function public.platform_setup_state(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  return (
    select jsonb_build_object(
      'open_until', (select max(g.expires_at) from public.company_access_grants g
        where g.company_id = c.id and g.kind = 'setup' and g.revoked_at is null and g.expires_at > now()),
      'closed_at', c.setup_closed_at,
      'days', app.setup_access_days())
    from public.companies c where c.id = p_company and not c.is_demo);
end;
$$;

-- فتح إذن الإعداد أو تمديده 30 يوماً من الآن، ما دام لم يُقفل
create function public.platform_setup_open(p_company uuid) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_closed timestamptz;
  v_until timestamptz := now() + make_interval(days => app.setup_access_days());
begin
  select setup_closed_at into v_closed from public.companies where id = p_company and not is_demo for update;
  if not found then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
  if v_closed is not null then
    raise exception 'setup_closed' using errcode = '42501';
  end if;
  update public.company_access_grants set expires_at = v_until
  where company_id = p_company and kind = 'setup' and revoked_at is null and expires_at > now();
  if not found then
    insert into public.company_access_grants (company_id, kind, granted_by, expires_at)
    values (p_company, 'setup', v_admin, v_until);
  end if;
  perform app.platform_note('company.setup_open', p_company, jsonb_build_object('until', v_until));
  return v_until;
end;
$$;

-- قفل إذن الإعداد عند التسليم (نهائي)، وإنهاء زيارة المسؤول إن لم يبق إذن آخر
create function public.platform_setup_close(p_company uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.platform_guard();
  if not exists (select 1 from public.companies where id = p_company and not is_demo) then
    raise exception 'company_not_found' using errcode = 'P0002';
  end if;
  update public.company_access_grants set revoked_at = now()
  where company_id = p_company and kind = 'setup' and revoked_at is null and expires_at > now();
  update public.companies set setup_closed_at = coalesce(setup_closed_at, now()) where id = p_company;
  if (select data_access from public.companies where id = p_company) = 'on_request' and not exists (
    select 1 from public.company_access_grants where company_id = p_company
      and revoked_at is null and expires_at > now()) then
    perform app.end_platform_visits(p_company);
  end if;
  perform app.platform_note('company.setup_close', p_company, '{}');
end;
$$;

-- الشركة الجديدة تبدأ بإذن إعداد 30 يوماً
create or replace function public.create_company(
  p_name text, p_business_type text, p_sites jsonb, p_work_hours jsonb,
  p_seat_limit integer default null, p_pack text default 'blank', p_welcome text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_name text := trim(coalesce(p_name, ''));
  v_company uuid;
  v_s jsonb;
begin
  if length(v_name) not between 2 and 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if jsonb_typeof(p_sites) <> 'array' or jsonb_array_length(p_sites) not between 1 and 20 then
    raise exception 'invalid_sites' using errcode = '22023';
  end if;
  if not app.work_hours_valid(p_work_hours) then
    raise exception 'invalid_hours' using errcode = '22023';
  end if;
  if p_pack not in ('catering', 'field_ops', 'facilities', 'offices', 'software', 'logistics', 'stations', 'blank') then
    raise exception 'invalid_pack' using errcode = '22023';
  end if;

  insert into public.companies (name, business_type, pack, created_by, seat_limit)
  values (jsonb_build_object('ar', v_name, 'en', v_name), p_business_type, p_pack, v_admin, p_seat_limit)
  returning id into v_company;

  update public.company_settings set
    work_hours = p_work_hours,
    welcome_note = case when nullif(trim(p_welcome), '') is not null
                        then jsonb_build_object('ar', left(trim(p_welcome), 1500), 'en', left(trim(p_welcome), 1500)) end
  where company_id = v_company;

  for v_s in select * from jsonb_array_elements(p_sites) loop
    if length(trim(coalesce(v_s ->> 'name', ''))) not between 1 and 80
       or coalesce(v_s ->> 'kind', 'other') not in ('kitchen', 'camp', 'station', 'depot', 'office', 'other') then
      raise exception 'invalid_sites' using errcode = '22023';
    end if;
    insert into public.sites (company_id, name, kind)
    values (v_company, jsonb_build_object('ar', trim(v_s ->> 'name'), 'en', trim(v_s ->> 'name')), coalesce(v_s ->> 'kind', 'other'));
  end loop;

  insert into public.company_access_grants (company_id, kind, granted_by, expires_at)
  values (v_company, 'setup', v_admin, now() + make_interval(days => app.setup_access_days()));
  perform app.install_intro_template(v_company);
  return v_company;
end;
$$;

revoke execute on function app.setup_grant_closed from public, anon, authenticated;
revoke execute on function public.platform_setup_state, public.platform_setup_open, public.platform_setup_close
  from public, anon;
grant execute on function public.platform_setup_state, public.platform_setup_open, public.platform_setup_close
  to authenticated;
