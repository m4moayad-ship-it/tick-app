-- سجل التدقيق (البرومبت §6): يسجّل كل تغيير، سلسلة بصمات سليمة، ولا يُعدّل ولا يُحذف.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create temp table ctx as
select c.company_id as co, c.site_id as site, tests.create_user('المالك', '+966500000021') as owner_u
from tests.create_company('شركة التدقيق') c;
grant select on ctx to authenticated;
select tests.add_member(owner_u, co, site, 'owner') from ctx;

select tests.act_as(owner_u, co) from ctx;
update public.sites set radius_m = 321 where company_id = (select co from ctx);

select is(
  (select diff -> 'radius_m' ->> 'to' from public.audit_log where entity = 'sites' and action = 'update' order by id desc limit 1),
  '321',
  'a site change is recorded with its new value'
);
select is(
  (select actor_id from public.audit_log where entity = 'sites' and action = 'update' order by id desc limit 1),
  (select owner_u from ctx),
  'the change is attributed to the signed-in user'
);
select ok(
  (select count(*) from public.audit_log where entity = 'roles' and action = 'insert') = 6,
  'creating a company records its six default roles'
);

select tests.act_as_admin();
select is(app.verify_audit_chain((select co from ctx)), null, 'the hash chain verifies');

-- لا تعديل ولا حذف — حتى من مدير قاعدة البيانات
select throws_ok(
  format($$ update public.audit_log set diff = '{}' where company_id = %L $$, (select co from ctx)),
  '42501', 'audit_log is append-only', 'nobody can edit the audit log'
);
select throws_ok(
  format($$ delete from public.audit_log where company_id = %L $$, (select co from ctx)),
  '42501', 'audit_log is append-only', 'nobody can delete from the audit log'
);

-- المستخدمون لا يكتبون فيه مباشرة
select tests.act_as(owner_u, co) from ctx;
select throws_ok(
  format($$ insert into public.audit_log (company_id, action, entity, hash) values (%L, 'custom', 'x', 'fake') $$, (select co from ctx)),
  '42501', null, 'users cannot insert audit entries directly'
);

-- كشف العبث: لو تغيّرت بصمة (محاكاة بتجاوز المشغّل) تكشفها الدالة
select tests.act_as_admin();
alter table public.audit_log disable trigger audit_log_no_update;
update public.audit_log set diff = '{"forged": true}'
where id = (select min(id) from public.audit_log where company_id = (select co from ctx));
alter table public.audit_log enable trigger audit_log_no_update;
select isnt(app.verify_audit_chain((select co from ctx)), null, 'tampering is detected by the chain check');

select * from finish();
rollback;
