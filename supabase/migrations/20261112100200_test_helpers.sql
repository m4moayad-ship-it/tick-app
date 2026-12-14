-- ═══════════════════════════════════════════════════════════════════════════
-- أدوات اختبار قاعدة البيانات (pgTAP). في مخطط tests المعزول، غير معروض عبر الواجهة،
-- ولا يملك أي مستخدم عادي صلاحية عليه.
-- ═══════════════════════════════════════════════════════════════════════════
create schema if not exists tests;
revoke all on schema tests from public, anon, authenticated;

-- ينشئ مستخدماً في auth وملفاً شخصياً
create function tests.create_user(p_name text, p_phone text) returns uuid
language plpgsql
as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          v_id || '@test.tick', '', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}');
  insert into public.profiles (id, full_name, phone) values (v_id, jsonb_build_object('ar', p_name, 'en', p_name), p_phone);
  return v_id;
end;
$$;

-- ينشئ شركة بموقع، ويرجع معرّفهما
create function tests.create_company(p_name text, out company_id uuid, out site_id uuid)
language plpgsql
as $$
begin
  insert into public.companies (name) values (jsonb_build_object('ar', p_name, 'en', p_name)) returning id into company_id;
  insert into public.sites (company_id, name) values (company_id, jsonb_build_object('ar', p_name || ' 1', 'en', p_name || ' 1')) returning id into site_id;
end;
$$;

create function tests.add_member(p_user uuid, p_company uuid, p_site uuid, p_role text) returns uuid
language sql
as $$
  insert into public.memberships (company_id, user_id, site_id, role_id)
  select p_company, p_user, p_site, r.id from public.roles r where r.company_id = p_company and r.key = p_role
  returning id
$$;

-- يتصرف كمستخدم مسجّل في شركة محددة (كما يصنع خطاف الجلسة)
create function tests.act_as(p_user uuid, p_company uuid) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'company_id', p_company)::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

create function tests.act_as_admin() returns void
language plpgsql
as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- كل الجداول في public التي فيها عمود company_id
create function tests.company_tables() returns setof text
language sql stable
as $$
  select c.table_name::text
  from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
  where c.table_schema = 'public' and c.column_name = 'company_id' and t.table_type = 'BASE TABLE'
  order by 1
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;
