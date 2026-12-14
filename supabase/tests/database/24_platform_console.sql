-- لوحة صاحب المنصة: التحقق بخطوتين، السجل، العقد والإيقاف التلقائي، الدعم، القوالب، الإعلان، التصدير
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

create temp table ctx as
select a.company_id as a_co, a.site_id as a_site, b.company_id as b_co, b.site_id as b_site,
       tests.create_user('مسؤول المنصة', null) as admin,
       tests.create_user('مدير أ', null) as a_owner,
       tests.create_user('موظف أ', null) as a_worker,
       tests.create_user('مدير ب', null) as b_owner
from tests.create_company('شركة أ') a, tests.create_company('شركة ب') b;
grant select on ctx to authenticated;
select tests.add_member(a_owner, a_co, a_site, 'owner') from ctx;
select tests.add_member(a_worker, a_co, a_site, 'worker') from ctx;
select tests.add_member(b_owner, b_co, b_site, 'owner') from ctx;
insert into public.platform_admins (user_id) select admin from ctx;
update auth.users set encrypted_password = extensions.crypt('admin-pass-15', extensions.gen_salt('bf')) where id = (select admin from ctx);
-- شركة أ تسمح بالوصول دائماً، وب بإذن فقط
update public.companies set data_access = 'always' where id = (select a_co from ctx);
select app.install_intro_template(a_co) from ctx;

create temp table calls (fn text, state text);
grant all on calls to authenticated;
create function pg_temp.try_platform_functions() returns void language plpgsql as $$
declare
  v_f record;
  v_state text;
begin
  delete from calls;
  for v_f in select p.oid::regprocedure::text as sig, p.proname, p.pronargs from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname like 'platform\_%' loop
    begin
      execute format('select public.%I(%s)', v_f.proname, (select string_agg('null', ', ') from generate_series(1, v_f.pronargs)));
      v_state := 'ok';
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
    end;
    insert into calls values (v_f.sig, v_state);
  end loop;
end $$;

-- ── كل دوال المنصة مغلقة على غير المسؤول، وعلى المسؤول بلا خطوة ثانية ─────────────
select tests.act_as(a_owner, a_co) from ctx;
select pg_temp.try_platform_functions();
select ok((select count(*) from calls) >= 25, 'the check covers every platform function (>= 25)');
select is((select array_agg(fn) from calls where state <> '42501'), null, 'every platform function is denied to a company owner');
select tests.act_as(admin, null) from ctx;
select pg_temp.try_platform_functions();
select is((select array_agg(fn) from calls where state <> '42501'), null, 'every platform function is denied without the second factor');
select throws_ok($$ select * from public.platform_companies() $$, '42501', 'mfa_required', 'the error says the second factor is required');
select tests.act_as_mfa(admin, null) from ctx;
select lives_ok($$ select * from public.platform_companies() $$, 'with the second factor the company list opens');

-- زيارة بلا aal2 لا تعطي صلاحيات
select tests.act_as_admin();
insert into public.platform_visits (user_id, company_id, emergency, expires_at) select admin, b_co, true, now() + interval '1 hour' from ctx;
select tests.act_as(admin, (select b_co from ctx)) from ctx;
select ok(not app.has_permission('people.manage'), 'a visit without the second factor has no permissions');
select tests.act_as_mfa(admin, (select b_co from ctx)) from ctx;
select ok(app.has_permission('people.manage'), 'the same visit with the second factor has them');
select tests.act_as_admin();
delete from public.platform_visits;

-- ── العقد والإيقاف التلقائي ─────────────────────────────────────────────────────
select tests.act_as_mfa(admin, null) from ctx;
select lives_ok(format($$ select public.platform_contract_save(%L, current_date - 40, current_date - 3, 20, 'نورة', '+966 50 111 2233',
  'Noura@Example.com', 1500, 'تجديد سنوي', true, 1) $$, (select b_co from ctx)), 'the admin saves the contract');
select is((select contact_email || ' ' || contact_phone from public.company_contracts where company_id = (select b_co from ctx)),
  'noura@example.com +966501112233', 'contact email and phone are normalized');
select is((select seat_limit from public.platform_companies() where id = (select b_co from ctx)), 20, 'the contract seats set the seat limit');
select is((select contract_ends from public.platform_companies() where id = (select b_co from ctx)), current_date - 3,
  'the company list shows the contract end');
select tests.act_as(b_owner, (select b_co from ctx)) from ctx;
select is((select count(*) from public.company_contracts), 0::bigint, 'the company cannot read its contract record');
select throws_ok(format($$ insert into public.company_contracts (company_id) values (%L) $$, (select b_co from ctx)), '42501', null,
  'nobody writes a contract directly');
select tests.act_as_admin();
select is(app.platform_contracts_daily(), 1, 'the daily job suspends the company past end plus grace');
select is((select status from public.companies where id = (select b_co from ctx)), 'suspended', 'the company is suspended');
select is((select count(*) from public.audit_log where company_id = (select b_co from ctx) and summary ->> 'ar' = 'أُوقفت الشركة تلقائياً بانتهاء العقد'),
  1::bigint, 'the auto-suspension is in the company audit log');
select is(app.platform_contracts_daily(), 0, 'running again does nothing');
update public.companies set status = 'active' where id = (select b_co from ctx);

-- ── سجل المنصة: إضافة فقط، ولا يراه غير المسؤول ─────────────────────────────────
select tests.act_as_mfa(admin, null) from ctx;
select ok((select count(*) from public.platform_log_list() where action = 'contract.save') = 1, 'the contract save is in the platform log');
select ok((select count(*) from public.platform_log where action = 'contract.auto_suspend' and actor_id is null) = 1,
  'the automatic suspension is logged as a system action');
select tests.act_as(admin, null) from ctx;
select is((select count(*) from public.platform_log), 0::bigint, 'without the second factor the log is hidden');
select tests.act_as(a_owner, (select a_co from ctx)) from ctx;
select is((select count(*) from public.platform_log), 0::bigint, 'a company owner sees nothing of the platform log');
select tests.act_as_admin();
select throws_ok($$ update public.platform_log set action = 'x.y' $$, '42501', null, 'nobody edits the platform log');
select throws_ok($$ delete from public.platform_log $$, '42501', null, 'nobody deletes from the platform log');

-- ── تأكيد كلمة السر للطوارئ ─────────────────────────────────────────────────────
select tests.act_as_mfa(admin, null) from ctx;
select throws_ok(format($$ select public.platform_enter_company(%L, 'العميل لا يستطيع الدخول', true) $$, (select b_co from ctx)),
  '42501', 'reauth_required', 'emergency entry asks for the password');
select is(public.platform_reauth('wrong') ->> 'error', 'wrong_password', 'a wrong password is refused');
select lives_ok(format($$ select public.platform_reauth('admin-pass-15'), public.platform_enter_company(%L, 'العميل لا يستطيع الدخول', true) $$,
  (select b_co from ctx)), 'after the password the emergency entry works');
select throws_ok(format($$ select public.platform_enter_company(%L, 'مرة ثانية بنفس التأكيد', true) $$, (select b_co from ctx)),
  '42501', 'reauth_required', 'one confirmation allows one emergency entry');
select public.platform_reauth('wrong') from generate_series(1, 4);
select is(public.platform_reauth('admin-pass-15') ->> 'error', 'too_many', 'five wrong passwords lock it for 15 minutes');
select lives_ok($$ select public.platform_leave() $$, 'the admin leaves');

-- ── طلبات الدعم ─────────────────────────────────────────────────────────────────
select tests.act_as(a_worker, (select a_co from ctx)) from ctx;
select throws_ok($$ select public.support_open('مشكلة', 'الجداول لا تعمل') $$, '42501', null, 'a worker cannot open a support request');
select tests.act_as(b_owner, (select b_co from ctx)) from ctx;
create temp table req as select public.support_open('الجداول متوقفة', 'المهام لم تتولد صباح اليوم', 24) as id;
grant select on req to authenticated;
select is((select kind from public.company_access_grants where company_id = (select b_co from ctx) and revoked_at is null and expires_at > now()),
  'support', 'opening the request with access grants a support window');
select tests.act_as(a_owner, (select a_co from ctx)) from ctx;
select is((select count(*) from public.support_requests), 0::bigint, 'another company does not see the request');
select is((select count(*) from public.support_messages), 0::bigint, 'nor its messages');
select tests.act_as_mfa(admin, null) from ctx;
select is((select status from public.platform_support_list() where id = (select id from req)), 'open', 'the request is in the admin inbox');
select lives_ok(format($$ select public.platform_support_reply(%L, 'أبشر، أشوفها الآن') $$, (select id from req)), 'the admin replies');
select is((select status from public.support_requests where id = (select id from req)), 'in_progress', 'a reply moves it to in progress');
select lives_ok(format($$ select public.platform_support_status(%L, 'closed') $$, (select id from req)), 'the admin closes it');
select tests.act_as(b_owner, (select b_co from ctx)) from ctx;
select is(jsonb_array_length(public.support_thread((select id from req)) -> 'messages'), 2, 'the manager sees the whole thread');
select lives_ok(format($$ select public.support_reply(%L, 'رجعت المشكلة') $$, (select id from req)), 'the manager replies');
select is((select status from public.support_requests where id = (select id from req)), 'open', 'a manager reply reopens a closed request');
select isnt(public.support_grant((select id from req), 4), null, 'the manager grants access from the request with one click');

-- ── مكتبة القوالب ونسخ التجهيز ──────────────────────────────────────────────────
select tests.act_as_mfa(admin, null) from ctx;
create temp table lib as
select public.platform_template_capture((select a_co from ctx), (select id from public.platform_company_templates((select a_co from ctx)) limit 1)) as id;
grant select on lib to authenticated;
select is((select jsonb_array_length(def -> 'steps') from public.platform_templates where id = (select id from lib)), 3, 'the template is saved with its steps');
select isnt(public.platform_template_install((select id from lib), (select b_co from ctx)), null, 'it installs into a company with access');
select throws_ok(format($$ select public.platform_template_install(%L, %L) $$, (select id from lib), (select b_co from ctx)), '23505', null,
  'installing the same template twice is refused');
select tests.act_as_admin();
update public.company_access_grants set revoked_at = now() where company_id = (select b_co from ctx);
select tests.act_as_mfa(admin, null) from ctx;
select throws_ok(format($$ select public.platform_copy_setup(%L, %L) $$, (select a_co from ctx), (select b_co from ctx)), '42501', null,
  'copying setup needs access to both companies');
select throws_ok(format($$ select public.platform_export_company(%L) $$, (select b_co from ctx)), '42501', null,
  'exporting needs access to the company');
select tests.act_as_admin();
update public.companies set data_access = 'always' where id = (select b_co from ctx);
insert into public.roles (company_id, key, name) select a_co, 'custom_cook', '{"ar": "طباخ"}' from ctx;
insert into public.role_permissions (company_id, role_id, permission_key)
select a_co, (select id from public.roles where key = 'custom_cook'), 'task.execute' from ctx;
select tests.act_as_mfa(admin, null) from ctx;
select is(public.platform_copy_setup((select a_co from ctx), (select b_co from ctx)) ->> 'roles', '1', 'the custom role is copied with the setup');
select tests.act_as_admin();
select is((select count(*) from public.role_permissions rp join public.roles r on r.id = rp.role_id
           where r.company_id = (select b_co from ctx) and r.key = 'custom_cook'), 1::bigint, 'with its permissions');
select tests.act_as_mfa(admin, null) from ctx;
select ok(jsonb_array_length(public.platform_export_company((select b_co from ctx)) -> 'people') = 1, 'the export has the company people');
select tests.act_as(b_owner, (select b_co from ctx)) from ctx;
select is((select count(*) from public.audit_log where summary ->> 'ar' = 'صدّر مسؤول المنصة بيانات الشركة'), 1::bigint,
  'the export is in the company audit log');

-- ── الإعلان ─────────────────────────────────────────────────────────────────────
select tests.act_as_mfa(admin, null) from ctx;
select throws_ok($$ select public.platform_announcement_save('صيانة', 'info', now(), now() - interval '1 hour') $$, '22023', null,
  'the end must be after the start');
create temp table ann as select public.platform_announcement_save('صيانة الليلة 11 مساءً', 'warning', now(), now() + interval '1 day') as id;
grant select on ann to authenticated;
select tests.act_as(a_owner, (select a_co from ctx)) from ctx;
select is(public.current_announcement() -> 'body' ->> 'ar', 'صيانة الليلة 11 مساءً', 'company managers see the banner');
select tests.act_as(a_worker, (select a_co from ctx)) from ctx;
select is(public.current_announcement(), null, 'workers do not');
select tests.act_as_mfa(admin, null) from ctx;
select public.platform_announcement_cancel((select id from ann));
select tests.act_as(a_owner, (select a_co from ctx)) from ctx;
select is(public.current_announcement(), null, 'a cancelled announcement disappears');

-- ── النظرة العامة والصحة وصفحة الشركة ───────────────────────────────────────────
select tests.act_as_mfa(admin, null) from ctx;
select ok((public.platform_overview() ->> 'active')::int >= 2, 'the overview counts active companies');
select ok((public.platform_health() ->> 'db_limit')::bigint = 524288000, 'health compares the database to 500MB');
select is(jsonb_array_length(public.platform_company((select a_co from ctx)) -> 'days'), 14, 'the company page has 14 days of activity');

select * from finish();
rollback;
