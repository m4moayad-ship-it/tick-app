-- ═══════════════════════════════════════════════════════════════════════════
-- بيانات البداية المحلية
-- 1) شركات العرض الثلاث الخيالية (is_demo = true): الدخول فيها بضغطة من شاشة "ادخل كـ…"
-- 2) شركة تجربة عادية (is_demo = false): الدخول فيها برمز الإيميل فقط، لاختبار المسار الحقيقي
-- الإيميلات تصل محلياً إلى Mailpit: http://127.0.0.1:54324
-- ═══════════════════════════════════════════════════════════════════════════

-- ينشئ مستخدماً جاهزاً للدخول بالرمز (أعمدة الرموز الفارغة مطلوبة لخدمة المصادقة)
create function pg_temp.seed_user(p_id uuid, p_email text, p_phone text, p_name jsonb, p_locale text, p_demo_person text)
returns void language plpgsql as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email, '', now(),
    jsonb_strip_nulls(jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'demo_person', p_demo_person)),
    '{}', now(), now(), '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text, 'email', jsonb_build_object('sub', p_id::text, 'email', p_email), now(), now(), now());
  insert into public.profiles (id, full_name, phone, locale) values (p_id, p_name, p_phone, p_locale);
end;
$$;

create function pg_temp.member(p_user uuid, p_company uuid, p_site uuid, p_role text, p_title jsonb)
returns void language sql as $$
  insert into public.memberships (company_id, user_id, site_id, role_id, title)
  select p_company, p_user, p_site, r.id, p_title from public.roles r where r.company_id = p_company and r.key = p_role
$$;

-- ── شركة العرض 1: مطابخ الضيافة المركزية ───────────────────────────────────────
insert into public.companies (id, name, pack, is_demo) values
  ('11111111-0000-4000-8000-000000000001', '{"ar": "مطابخ الضيافة المركزية", "en": "Diyafa Central Kitchens"}', 'catering', true);

insert into public.sites (id, company_id, name, kind, lat, lng, radius_m, active_from, active_to) values
  ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', '{"ar": "المطبخ المركزي — مكة", "en": "Central kitchen — Makkah"}', 'kitchen', 21.3891, 39.8579, 150, null, null),
  ('22222222-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', '{"ar": "مخيم منى 12", "en": "Mina Camp 12"}', 'camp', 21.4133, 39.8933, 120, current_date - 3, current_date + 9),
  ('22222222-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', '{"ar": "مخيم منى 27", "en": "Mina Camp 27"}', 'camp', 21.4166, 39.8875, 120, current_date - 3, current_date + 9);

insert into public.departments (company_id, site_id, name) values
  ('11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', '{"ar": "المطبخ الحار", "en": "Hot kitchen"}'),
  ('11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', '{"ar": "التحضير", "en": "Prep"}'),
  ('11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', '{"ar": "التغليف والتوزيع", "en": "Packing & distribution"}'),
  ('11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', '{"ar": "النظافة", "en": "Cleaning"}');

select pg_temp.seed_user('33333333-0000-4000-8000-000000000001', 'owner@diyafa.demo', '+966501000001', '{"ar": "عبدالله الحربي", "en": "Abdullah Al-Harbi"}', 'ar', 'p-owner');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000002', 'manager@diyafa.demo', '+966501000002', '{"ar": "سارة القحطاني", "en": "Sarah Al-Qahtani"}', 'ar', 'p-manager');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000003', 'supervisor@diyafa.demo', '+966501000003', '{"ar": "خالد العتيبي", "en": "Khalid Al-Otaibi"}', 'ar', 'p-super');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000004', 'rafiq@diyafa.demo', '+966501000004', '{"ar": "محمد رفيق", "en": "Muhammad Rafiq", "ur": "محمد رفیق"}', 'ur', 'p-rafiq');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000005', 'rahim@diyafa.demo', '+966501000005', '{"ar": "رحيم الدين", "en": "Rahim Uddin"}', 'bn', 'p-rahim');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000006', 'agus@diyafa.demo', '+966501000006', '{"ar": "أغوس سانتوسو", "en": "Agus Santoso"}', 'id', 'p-agus');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000007', 'warehouse@diyafa.demo', '+966501000007', '{"ar": "فيصل الزهراني", "en": "Faisal Al-Zahrani"}', 'ar', 'p-wh');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000008', 'auditor@diyafa.demo', '+966501000008', '{"ar": "نورة السبيعي", "en": "Noura Al-Subaie"}', 'ar', 'p-audit');

select pg_temp.member('33333333-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'owner', '{"ar": "المدير العام", "en": "General manager"}');
select pg_temp.member('33333333-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'branch_manager', '{"ar": "مديرة المطبخ المركزي", "en": "Central kitchen manager"}');
select pg_temp.member('33333333-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'supervisor', '{"ar": "مشرف المطبخ الحار", "en": "Hot kitchen supervisor"}');
select pg_temp.member('33333333-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'worker', '{"ar": "طبّاخ", "en": "Cook"}');
select pg_temp.member('33333333-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'worker', '{"ar": "مساعد طبّاخ", "en": "Kitchen assistant"}');
select pg_temp.member('33333333-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'worker', '{"ar": "عامل تغليف", "en": "Packer"}');
select pg_temp.member('33333333-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'warehouse_keeper', '{"ar": "أمين المستودع", "en": "Warehouse keeper"}');
select pg_temp.member('33333333-0000-4000-8000-000000000008', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'auditor', '{"ar": "مدققة الجودة", "en": "Quality auditor"}');
-- المشرف يعمل أيضاً في مخيم منى 12 بدور مختلف (البرومبت §4: أكثر من فرع بدور مختلف)
select pg_temp.member('33333333-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'branch_manager', '{"ar": "مسؤول مخيم منى 12", "en": "Mina Camp 12 lead"}');

insert into public.person_documents (company_id, user_id, type, expires_at) values
  ('11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000003', '{"ar": "شهادة صحية", "en": "Health certificate"}', current_date + 200),
  ('11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000004', '{"ar": "شهادة صحية", "en": "Health certificate"}', current_date + 24),
  ('11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000005', '{"ar": "شهادة صحية", "en": "Health certificate"}', current_date + 140),
  ('11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000006', '{"ar": "شهادة صحية", "en": "Health certificate"}', current_date + 300);

insert into public.custom_field_defs (company_id, entity, key, label, type, reportable, options) values
  ('11111111-0000-4000-8000-000000000001', 'item', 'halal_certificate', '{"ar": "شهادة حلال", "en": "Halal certificate"}', 'text', false, '[]'),
  ('11111111-0000-4000-8000-000000000001', 'item', 'allergens', '{"ar": "مسببات الحساسية", "en": "Allergens"}', 'select', true, '["القمح", "المكسرات", "الألبان", "البيض", "لا يوجد"]'),
  ('11111111-0000-4000-8000-000000000001', 'person', 'health_card_no', '{"ar": "رقم الشهادة الصحية", "en": "Health card no."}', 'text', false, '[]');

update public.company_settings set setup_done = '{site,items,template,team}' where company_id = '11111111-0000-4000-8000-000000000001';

-- ── شركة العرض 2: المسار للتشغيل والصيانة ─────────────────────────────────────
insert into public.companies (id, name, pack, is_demo) values
  ('11111111-0000-4000-8000-000000000002', '{"ar": "المسار للتشغيل والصيانة", "en": "Al-Masar Operations & Maintenance"}', 'field_ops', true);

insert into public.sites (id, company_id, name, kind, lat, lng, radius_m) values
  ('22222222-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000002', '{"ar": "محطة النخيل", "en": "Al-Nakheel station"}', 'station', 21.42, 39.82, 250),
  ('22222222-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000002', '{"ar": "مستودع قطع الغيار", "en": "Spare parts depot"}', 'depot', 21.40, 39.80, 200);

update public.company_settings
set terms = '{"task": {"ar": "أمر عمل", "en": "Work order"}, "warehouse": {"ar": "مخزن القطع", "en": "Parts store"}, "site": {"ar": "المحطة", "en": "Station"}}'
where company_id = '11111111-0000-4000-8000-000000000002';

select pg_temp.seed_user('33333333-0000-4000-8000-000000000011', 'owner@masar.demo', '+966501000011', '{"ar": "ماجد الشمري", "en": "Majed Al-Shammari"}', 'ar', 'f-owner');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000012', 'manager@masar.demo', '+966501000012', '{"ar": "ريم الدوسري", "en": "Reem Al-Dosari"}', 'ar', 'f-manager');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000013', 'supervisor@masar.demo', '+966501000013', '{"ar": "سلطان المالكي", "en": "Sultan Al-Malki"}', 'ar', 'f-super');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000014', 'hasan@masar.demo', '+966501000014', '{"ar": "حسن علي", "en": "Hasan Ali"}', 'ar', 'f-hasan');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000015', 'warehouse@masar.demo', '+966501000015', '{"ar": "بدر الغامدي", "en": "Badr Al-Ghamdi"}', 'ar', 'f-wh');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000016', 'omar@masar.demo', '+966501000016', '{"ar": "عمر بن سعيد", "en": "Omar bin Saeed"}', 'ar', 'f-omar');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000017', 'auditor@masar.demo', '+966501000017', '{"ar": "هند العنزي", "en": "Hind Al-Anazi"}', 'ar', 'f-audit');
select pg_temp.member('33333333-0000-4000-8000-000000000016', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000004', 'worker', '{"ar": "فني إشارات أول", "en": "Senior signalling technician"}');
select pg_temp.member('33333333-0000-4000-8000-000000000017', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000004', 'auditor', '{"ar": "مدققة السلامة", "en": "Safety auditor"}');

select pg_temp.member('33333333-0000-4000-8000-000000000011', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000004', 'owner', '{"ar": "المدير التنفيذي", "en": "CEO"}');
select pg_temp.member('33333333-0000-4000-8000-000000000012', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000004', 'branch_manager', '{"ar": "مديرة التشغيل", "en": "Operations manager"}');
select pg_temp.member('33333333-0000-4000-8000-000000000013', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000004', 'supervisor', '{"ar": "مشرف السلامة", "en": "Safety supervisor"}');
select pg_temp.member('33333333-0000-4000-8000-000000000014', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000004', 'worker', '{"ar": "فني إشارات", "en": "Signalling technician"}');
select pg_temp.member('33333333-0000-4000-8000-000000000015', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000005', 'warehouse_keeper', '{"ar": "أمين مستودع قطع الغيار", "en": "Spare parts keeper"}');

insert into public.person_documents (company_id, user_id, type, expires_at) values
  ('11111111-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000014', '{"ar": "تصريح دخول المسار", "en": "Track access permit"}', current_date - 1);

-- ── شركة العرض 3: رِفاد للخدمات العامة — مكتب ومستودع توزيع، بلا مخزون ولا قراءات ولا معدات ──
insert into public.companies (id, name, pack, is_demo) values
  ('11111111-0000-4000-8000-000000000003', '{"ar": "رِفاد للخدمات العامة", "en": "Rifad General Services"}', 'general', true);

insert into public.sites (id, company_id, name, kind, lat, lng, radius_m) values
  ('22222222-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000003', '{"ar": "المقر الرئيسي", "en": "Head office", "ur": "ہیڈ آفس", "bn": "প্রধান কার্যালয়", "id": "Kantor pusat"}', 'office', 21.54, 39.17, 120),
  ('22222222-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000003', '{"ar": "مستودع التوزيع", "en": "Distribution hub", "ur": "ڈسٹری بیوشن گودام", "bn": "বিতরণ গুদাম", "id": "Gudang distribusi"}', 'depot', 21.50, 39.24, 250);

insert into public.departments (company_id, site_id, name) values
  ('11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000007', '{"ar": "الاستلام والفرز", "en": "Receiving & sorting"}'),
  ('11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000007', '{"ar": "التوصيل", "en": "Delivery"}'),
  ('11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000006', '{"ar": "الإدارة", "en": "Administration"}');

update public.company_settings
set modules = modules || '{"inventory": false, "readings": false, "assets": false}', setup_done = '{site,template,team}'
where company_id = '11111111-0000-4000-8000-000000000003';

select pg_temp.seed_user('33333333-0000-4000-8000-000000000021', 'owner@rifad.demo', '+966501000021', '{"ar": "هشام الجهني", "en": "Hisham Al-Juhani"}', 'ar', 'g-owner');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000022', 'manager@rifad.demo', '+966501000022', '{"ar": "لمى الحربي", "en": "Lama Al-Harbi"}', 'ar', 'g-manager');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000023', 'supervisor@rifad.demo', '+966501000023', '{"ar": "أنس الرشيدي", "en": "Anas Al-Rashidi"}', 'ar', 'g-super');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000024', 'irfan@rifad.demo', '+966501000024', '{"ar": "عرفان أحمد", "en": "Irfan Ahmed", "ur": "عرفان احمد"}', 'ur', 'g-irfan');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000025', 'dewi@rifad.demo', '+966501000025', '{"ar": "ديوي ليستاري", "en": "Dewi Lestari"}', 'id', 'g-dewi');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000026', 'sami@rifad.demo', '+966501000026', '{"ar": "سامي العمري", "en": "Sami Al-Omari"}', 'ar', 'g-sami');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000027', 'auditor@rifad.demo', '+966501000027', '{"ar": "منيرة القرني", "en": "Munira Al-Qarni"}', 'ar', 'g-audit');

select pg_temp.member('33333333-0000-4000-8000-000000000021', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000006', 'owner', '{"ar": "المدير العام", "en": "General manager"}');
select pg_temp.member('33333333-0000-4000-8000-000000000022', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000007', 'branch_manager', '{"ar": "مديرة العمليات", "en": "Operations manager"}');
select pg_temp.member('33333333-0000-4000-8000-000000000023', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000007', 'supervisor', '{"ar": "مشرف المستودع", "en": "Hub supervisor"}');
select pg_temp.member('33333333-0000-4000-8000-000000000024', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000007', 'worker', '{"ar": "مسؤول الفرز", "en": "Sorting lead"}');
select pg_temp.member('33333333-0000-4000-8000-000000000025', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000007', 'worker', '{"ar": "منسقة التوصيل", "en": "Delivery coordinator"}');
select pg_temp.member('33333333-0000-4000-8000-000000000026', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000006', 'worker', '{"ar": "منسق إداري", "en": "Office coordinator"}');
select pg_temp.member('33333333-0000-4000-8000-000000000027', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000006', 'auditor', '{"ar": "مدققة الجودة", "en": "Quality auditor"}');

-- @local-only: ما بعد هذا السطر للتطوير المحلي فقط، ولا يرفعه pnpm deploy:db للسحابة.
-- ── شركة تجربة عادية (ليست عرضاً): الدخول برمز الإيميل فقط ─────────────────────
insert into public.companies (id, name, pack, is_demo) values
  ('11111111-0000-4000-8000-000000000099', '{"ar": "شركة التجربة", "en": "Sandbox Company"}', 'blank', false);
insert into public.sites (id, company_id, name, kind) values
  ('22222222-0000-4000-8000-000000000099', '11111111-0000-4000-8000-000000000099', '{"ar": "المقر الرئيسي", "en": "Head office"}', 'office');
select pg_temp.seed_user('33333333-0000-4000-8000-000000000099', 'owner@sandbox.test', '+966501000099', '{"ar": "مالك التجربة", "en": "Sandbox Owner"}', 'ar', null);
select pg_temp.member('33333333-0000-4000-8000-000000000099', '11111111-0000-4000-8000-000000000099', '22222222-0000-4000-8000-000000000099', 'owner', '{"ar": "المالك", "en": "Owner"}');
