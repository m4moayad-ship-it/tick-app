-- أمان دخول لوحة المنصة حتى لا يُقفل صاحبها لو ضاع جواله.
-- 1) أكثر من جهاز مصادقة (TOTP من Supabase نفسه): الإضافة من المتصفح بجلسة aal2، والحذف هنا (لا يُحذف الأخير).
-- 2) رموز احتياطية: 10 رموز تُعرض مرة واحدة، تُحفظ bcrypt لا نصاً، كل رمز لمرة واحدة، والتوليد الجديد يلغي القديم.
--    الرمز يُستخدم بعد الدخول بالإيميل (جلسة aal1) فلا يكفي وحده: يحذف أجهزة المصادقة فيربط الشخص جهازاً جديداً.
-- كل ذلك في platform_log (إضافة فقط).

create table app.platform_recovery_codes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  revoked_at timestamptz
);
create index platform_recovery_codes_user_idx on app.platform_recovery_codes (user_id)
  where used_at is null and revoked_at is null;

create table app.recovery_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  ok boolean not null,
  at timestamptz not null default now()
);
create index recovery_attempts_user_idx on app.recovery_attempts (user_id, at desc);

alter table app.platform_recovery_codes enable row level security;
alter table app.recovery_attempts enable row level security;
revoke all on app.platform_recovery_codes, app.recovery_attempts from public, anon, authenticated;

-- الرمز كما يكتبه الشخص: بلا مسافات ولا شرطات، وبالحروف الكبيرة
create function app.recovery_normalize(p_code text) returns text
language sql immutable set search_path = ''
as $$ select upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')) $$;

create function app.recovery_code_new() returns text
language plpgsql volatile set search_path = ''
as $$
declare
  -- حروف بلا التباس (لا O ولا I ولا 0 ولا 1): 32 حرفاً بالضبط
  v_abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(10);
  v_out text := '';
begin
  -- 256 يقبل القسمة على 32 ⇒ get_byte % 32 متساوي الاحتمال؛ 10 أحرف = 50 بت
  for i in 0..9 loop
    v_out := v_out || substr(v_abc, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_out;
end;
$$;

-- توليد 10 رموز جديدة (يلغي الباقي من القديم). تُعاد مرة واحدة ولا تُقرأ بعدها أبداً
create function public.platform_recovery_generate() returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_code text;
  v_codes text[] := '{}';
begin
  update app.platform_recovery_codes set revoked_at = now()
  where user_id = v_admin and used_at is null and revoked_at is null;
  for i in 1..10 loop
    v_code := app.recovery_code_new();
    insert into app.platform_recovery_codes (user_id, code_hash)
    values (v_admin, extensions.crypt(v_code, extensions.gen_salt('bf', 8)));
    v_codes := v_codes || (substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5));
  end loop;
  perform app.platform_note('security.recovery_generated', null, jsonb_build_object('count', 10));
  return v_codes;
end;
$$;

-- حالة الأمان لصفحة "الأمان" والنظرة العامة: الأجهزة والرموز المتبقية.
-- جهاز رُبط من المتصفح ولم يُسجَّل بعد يُسجَّل هنا (فلا يفوت السجلَّ جهازٌ أُضيف)
create function public.platform_security_status() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_f record;
begin
  for v_f in select f.id, f.friendly_name from auth.mfa_factors f
             where f.user_id = v_admin and f.factor_type = 'totp' and f.status = 'verified'
               and not exists (select 1 from public.platform_log l
                               where l.action = 'security.factor_added' and l.details ->> 'factor' = f.id::text) loop
    perform app.platform_note('security.factor_added', null,
      jsonb_build_object('factor', v_f.id, 'name', v_f.friendly_name));
  end loop;
  return jsonb_build_object(
    'factors', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.friendly_name, 'created_at', f.created_at) order by f.created_at)
      from auth.mfa_factors f
      where f.user_id = v_admin and f.factor_type = 'totp' and f.status = 'verified'), '[]'),
    'codes_left', (select count(*) from app.platform_recovery_codes
                   where user_id = v_admin and used_at is null and revoked_at is null),
    'codes_created_at', (select max(created_at) from app.platform_recovery_codes
                         where user_id = v_admin and revoked_at is null));
end;
$$;

-- حذف جهاز مصادقة (ضاع أو تغيّر). الأخير لا يُحذف: لوحة بلا خطوة ثانية لا تُفتح أصلاً
create function public.platform_factor_remove(p_factor uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := app.platform_guard();
  v_name text;
begin
  select friendly_name into v_name from auth.mfa_factors
  where id = p_factor and user_id = v_admin and factor_type = 'totp' and status = 'verified';
  if not found then
    raise exception 'factor_not_found' using errcode = 'P0002';
  end if;
  if (select count(*) from auth.mfa_factors
      where user_id = v_admin and factor_type = 'totp' and status = 'verified') < 2 then
    raise exception 'last_factor' using errcode = 'check_violation';
  end if;
  delete from auth.mfa_factors where id = p_factor and user_id = v_admin;
  perform app.platform_note('security.factor_removed', null, jsonb_build_object('factor', p_factor, 'name', v_name));
end;
$$;

-- استخدام رمز احتياطي: لمسؤول المنصة بعد الدخول بالإيميل (aal1). 5 محاولات خاطئة كل 15 دقيقة.
-- الصحيح يُستهلك ويحذف أجهزة المصادقة كلها، فتطلب اللوحة ربط جهاز جديد فوراً.
-- اسمها خارج platform_* عمداً: كل دوال platform_* تشترط aal2، وهذه لمن فقد الخطوة الثانية
create function public.mfa_recovery_use(p_code text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := app.recovery_normalize(p_code);
  v_hit bigint;
  v_r record;
  v_removed integer;
  v_left integer;
begin
  if v_uid is null or not app.is_platform_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  -- قفل لكل شخص: محاولتان متزامنتان لا تتجاوزان الحد ولا تستهلكان الرمز مرتين
  perform pg_advisory_xact_lock(hashtextextended('mfa_recovery:' || v_uid::text, 0));
  if (select count(*) from app.recovery_attempts
      where user_id = v_uid and not ok and at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  if length(v_code) = 10 then
    for v_r in select id, code_hash from app.platform_recovery_codes
               where user_id = v_uid and used_at is null and revoked_at is null loop
      if extensions.crypt(v_code, v_r.code_hash) = v_r.code_hash then
        v_hit := v_r.id;
        exit;
      end if;
    end loop;
  end if;
  insert into app.recovery_attempts (user_id, ok) values (v_uid, v_hit is not null);
  if v_hit is null then
    perform app.platform_note('security.recovery_failed', null);
    return jsonb_build_object('ok', false, 'error', 'wrong_code');
  end if;
  update app.platform_recovery_codes set used_at = now() where id = v_hit;
  delete from auth.mfa_factors where user_id = v_uid;
  get diagnostics v_removed = row_count;
  select count(*) into v_left from app.platform_recovery_codes
  where user_id = v_uid and used_at is null and revoked_at is null;
  perform app.platform_note('security.recovery_used', null,
    jsonb_build_object('codes_left', v_left, 'factors_removed', v_removed));
  return jsonb_build_object('ok', true, 'codes_left', v_left);
end;
$$;

revoke execute on function app.recovery_normalize, app.recovery_code_new from public, anon, authenticated;
revoke execute on function public.platform_recovery_generate, public.platform_security_status,
  public.platform_factor_remove, public.mfa_recovery_use from public, anon;
grant execute on function public.platform_recovery_generate, public.platform_security_status,
  public.platform_factor_remove, public.mfa_recovery_use to authenticated;
