-- عزل الشركات (البرومبت §6): يثبت استحالة الوصول لبيانات شركة أخرى، على كل جدول فيه company_id.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- ── التجهيز (كمدير قاعدة بيانات) ─────────────────────────────────────────────
create temp table ctx as
select a.company_id as a_co, a.site_id as a_site, b.company_id as b_co, b.site_id as b_site,
       tests.create_user('مالك أ', '+966500000001') as a_owner,
       tests.create_user('مالك ب', '+966500000002') as b_owner
from tests.create_company('شركة أ') a, tests.create_company('شركة ب') b;
grant select on ctx to authenticated;

select tests.add_member(a_owner, a_co, a_site, 'owner') from ctx;
select tests.add_member(b_owner, b_co, b_site, 'owner') from ctx;
insert into public.departments (company_id, name) select b_co, '{"ar": "قسم ب"}' from ctx;
insert into public.custom_field_defs (company_id, entity, key, label, type) select b_co, 'item', 'secret', '{"ar": "سري"}', 'text' from ctx;
insert into public.person_documents (company_id, user_id, type) select b_co, b_owner, '{"ar": "وثيقة ب"}' from ctx;

-- ── كل جدول فيه company_id محمي بـ RLS ────────────────────────────────────────
select is(
  (select array_agg(t) from tests.company_tables() t
   where not exists (select 1 from pg_tables p where p.schemaname = 'public' and p.tablename = t and p.rowsecurity)),
  null,
  'every table with company_id has row level security enabled'
);

select ok((select count(*) from tests.company_tables()) >= 10, 'isolation test covers all company tables (>= 10)');

-- ── مالك الشركة أ لا يرى أي صف من الشركة ب في أي جدول ─────────────────────────
select tests.act_as(a_owner, a_co) from ctx;

create temp table leaks (tbl text, n bigint);
grant all on leaks to authenticated;
do $$
declare t text; v_b uuid := (select b_co from ctx); n bigint;
begin
  for t in select * from tests.company_tables() loop
    execute format('select count(*) from public.%I where company_id = $1', t) into n using v_b;
    if n > 0 then insert into leaks values (t, n); end if;
  end loop;
end $$;
select is((select count(*) from leaks), 0::bigint, 'company A sees zero rows of company B across all tables');

select is((select count(*) from public.companies where id = (select b_co from ctx)), 0::bigint, 'company B itself is invisible');
select is((select count(*) from public.profiles where id = (select b_owner from ctx)), 0::bigint, 'people of company B are invisible');

-- ── ولا يكتب فيها ─────────────────────────────────────────────────────────────
select throws_ok(
  format('insert into public.sites (company_id, name) values (%L, %L)', (select b_co from ctx), '{"ar": "اختراق"}'),
  '42501', null, 'cannot insert a site into company B'
);

select is_empty(
  format('update public.sites set radius_m = 999 where company_id = %L returning id', (select b_co from ctx)),
  'cannot update company B sites'
);

select is_empty(
  format('delete from public.departments where company_id = %L returning id', (select b_co from ctx)),
  'cannot delete company B departments'
);

-- ── تزوير الشركة في الرمز بدون عضوية لا يعطي صلاحيات ──────────────────────────
select tests.act_as(a_owner, b_co) from ctx;
select throws_ok(
  format('insert into public.sites (company_id, name) values (%L, %L)', (select b_co from ctx), '{"ar": "تزوير"}'),
  '42501', null, 'a forged company claim without membership grants no write permission'
);

select * from finish();
rollback;
