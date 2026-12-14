-- ═══════════════════════════════════════════════════════════════════════════
-- الأدوار المخصصة والحقول المخصصة (المستوى 2)
-- ═══════════════════════════════════════════════════════════════════════════

-- (1) لا تصعيد للصلاحيات: من يدير الموظفين يمنح فقط صلاحية يملكها هو نفسه.
--     بدون هذا، أي دور أُعطي people.manage يستطيع أن يمنح نفسه settings.manage أو audit.view.
drop policy role_permissions_insert on public.role_permissions;
create policy role_permissions_insert on public.role_permissions for insert to authenticated
  with check (
    company_id = app.current_company_id()
    and app.has_permission('people.manage')
    and app.has_permission(permission_key)
    and not app.is_owner_role(role_id)
  );

-- (2) خيارات حقل "اختيار": مصفوفة نصوص غير فارغة (NOT VALID: تُفرض على الجديد ولا تُفشل الترحيل على بيانات قديمة)
alter table public.custom_field_defs
  add constraint custom_field_options_shape check (
    jsonb_typeof(options) = 'array'
    and (type <> 'select' or jsonb_array_length(options) > 0)
  ) not valid;

-- (3) التحقق من قيم الحقول المخصصة مقابل تعريفاتها. القيمة null مسموحة (الحقل غير مُعبّأ).
--     مرآته في packages/domain/src/custom-fields.ts
create function app.custom_value_ok(p_type text, p_options jsonb, p_value jsonb) returns boolean
language sql immutable set search_path = ''
as $fn$
  select jsonb_typeof(p_value) = 'null' or case p_type
    when 'text' then jsonb_typeof(p_value) = 'string' and length(jsonb_build_array(p_value) ->> 0) <= 500
    when 'number' then jsonb_typeof(p_value) = 'number'
    when 'date' then jsonb_typeof(p_value) = 'string'
                     and (jsonb_build_array(p_value) ->> 0) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}\Z'
                     and pg_input_is_valid(jsonb_build_array(p_value) ->> 0, 'date')
    when 'select' then jsonb_typeof(p_value) = 'string' and p_options @> jsonb_build_array(p_value)
    else false
  end
$fn$;

-- يعيد مفاتيح الحقول غير الصالحة (غير المعرّفة أو المخالفة لنوعها)؛ مصفوفة فارغة = سليمة
create function app.custom_values_errors(p_company uuid, p_entity text, p_values jsonb) returns text[]
language sql stable security definer set search_path = ''
as $fn$
  select case
    when p_values is null then '{}'::text[]
    when jsonb_typeof(p_values) <> 'object' then array['*']
    else coalesce((
      select array_agg(e.key order by e.key)
      from jsonb_each(p_values) e
      left join public.custom_field_defs d
        on d.company_id = p_company and d.entity = p_entity and d.key = e.key
      where d.id is null or not app.custom_value_ok(d.type, d.options, e.value)
    ), '{}'::text[])
  end
$fn$;

-- (4) قيم مخصصة للأشخاص (على العضوية: الحقل يخص الشركة لا الملف العالمي) وللمواقع
alter table public.memberships add column custom jsonb not null default '{}';
alter table public.sites add column custom jsonb not null default '{}';

create function app.check_custom_values() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_entity text := case tg_table_name when 'memberships' then 'person' when 'sites' then 'site' end;
  v_errors text[];
begin
  if tg_op = 'UPDATE' and new.custom is not distinct from old.custom then
    return new;
  end if;
  v_errors := app.custom_values_errors(new.company_id, v_entity, new.custom);
  if cardinality(v_errors) > 0 then
    raise exception 'invalid custom fields: %', array_to_string(v_errors, ', ')
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger memberships_custom_check before insert or update of custom on public.memberships
for each row execute function app.check_custom_values();
create trigger sites_custom_check before insert or update of custom on public.sites
for each row execute function app.check_custom_values();
