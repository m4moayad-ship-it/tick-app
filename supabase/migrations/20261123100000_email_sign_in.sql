-- الدخول بالإيميل + كلمة السر، أو رمز للإيميل، أو Google.

-- ── 1) جدول محاولات الرمز بالجوال لم يعد له استخدام ─────────────────────────────
-- الدخول صار من المتصفح مباشرة إلى Supabase Auth، فحدود المحاولات تُحسب لعنوان كل مستخدم
-- (لا لعنوان الخادم المشترك). القفل القديم برقم الجوال لم يكن يغطي من يتصل بالخدمة مباشرة.
drop table public.otp_attempts;

-- ── 2) تسجيل الجهاز: مرة واحدة لكل جلسة ────────────────────────────────────────
-- الدخول بـ Google يمر بمسار الرجوع، والدخول بالإيميل يستدعي الإجراء من المتصفح؛ لو تكرر الاستدعاء
-- لنفس الجلسة نعيد الجهاز الموجود بدل جهاز مكرر وسطر تدقيق مكرر.
create or replace function public.record_sign_in(p_label text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_device uuid;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if v_session is not null then
    select id into v_device from public.devices
    where user_id = v_user and session_id = v_session and revoked_at is null;
    if found then
      return v_device;
    end if;
  end if;
  insert into public.devices (user_id, session_id, label)
  values (v_user, v_session, left(coalesce(nullif(p_label, ''), 'unknown'), 120))
  returning id into v_device;

  if app.current_company_id() is not null then
    perform app.append_audit(app.current_company_id(), v_user, 'sign_in', 'devices', v_device::text,
      '{"ar": "تسجيل دخول", "en": "Signed in"}', jsonb_build_object('device', left(p_label, 120)));
  end if;
  return v_device;
end;
$$;

-- ── 3) هل للمستخدم كلمة سر؟ ─────────────────────────────────────────────────────
-- "حسابي" يعرض "ضع كلمة سر" لمن دخل بالرمز أو Google، و"غيّر كلمة السر" (بالحالية) لمن عنده.
-- يقرأ صف المستخدم نفسه فقط، ويعيد قيمة منطقية لا البصمة.
create function public.i_have_password() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(u.encrypted_password, '') <> ''
  from auth.users u where u.id = auth.uid();
$$;
revoke execute on function public.i_have_password from public, anon;
grant execute on function public.i_have_password to authenticated;

-- ── 4) إيجاد الحساب بالإيميل (للخادم فقط) ───────────────────────────────────────
-- الإيميل صار هو المعرّف: الاستيراد والانضمام بدعوة يبحثان بالإيميل لا بالجوال.
create function public.user_id_for_email(p_email text) returns uuid
language sql stable security definer set search_path = ''
as $$
  select u.id from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
$$;
revoke execute on function public.user_id_for_email from public, anon, authenticated;
grant execute on function public.user_id_for_email to service_role;

comment on column public.profiles.phone is 'رقم الجوال معلومة في الملف فقط؛ الدخول بالإيميل';
