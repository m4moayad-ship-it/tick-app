-- ═══════════════════════════════════════════════════════════════════════════
-- دوال الجلسة والأجهزة والدعوات (تُستدعى من التطبيق عبر rpc)
-- ═══════════════════════════════════════════════════════════════════════════

-- هل أملك الصلاحية في شركتي النشطة؟ (لإظهار وإخفاء الأزرار؛ الحماية الفعلية في RLS)
create function public.i_can(perm text) returns boolean
language sql stable
as $$ select app.has_permission(perm) $$;
grant execute on function public.i_can to authenticated;

-- بعد الدخول: تسجيل الجهاز وسطر "دخول" في سجل التدقيق
create function public.record_sign_in(p_label text) returns uuid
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
grant execute on function public.record_sign_in to authenticated;

-- إلغاء جهاز: يحذف جلسته من خدمة المصادقة فلا يمكن تجديد رمزه (البرومبت §6)
create function public.revoke_device(p_device uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_session uuid;
begin
  update public.devices set revoked_at = now()
  where id = p_device and user_id = auth.uid() and revoked_at is null
  returning session_id into v_session;
  if not found then
    raise exception 'device not found' using errcode = 'P0002';
  end if;
  if v_session is not null then
    delete from auth.sessions where id = v_session and user_id = auth.uid();
  end if;
end;
$$;
grant execute on function public.revoke_device to authenticated;

-- آخر نشاط للجهاز الحالي (يُستدعى عند فتح التطبيق)
create function public.touch_device() returns void
language sql security definer set search_path = ''
as $$
  update public.devices set last_seen_at = now()
  where user_id = auth.uid() and session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid and revoked_at is null
$$;
grant execute on function public.touch_device to authenticated;

-- ── الدعوات: الرمز يظهر مرة واحدة، ونخزن بصمته فقط ─────────────────────────────
create function public.create_invite(p_site uuid, p_role uuid, p_name jsonb default null, p_phone text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(18), 'base64');
begin
  if not app.has_permission('people.manage') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  v_token := translate(v_token, '+/=', '-_');
  insert into public.invites (company_id, site_id, role_id, token_hash, full_name, phone, created_by)
  values (app.current_company_id(), p_site, p_role, encode(extensions.digest(v_token, 'sha256'), 'hex'), p_name, p_phone, auth.uid());
  return v_token;
end;
$$;
grant execute on function public.create_invite to authenticated;

-- قراءة دعوة صالحة قبل الانضمام (للخادم فقط: صفحة الانضمام تُخدم بمفتاح الخدمة)
create function public.invite_preview(p_token text)
returns table (invite_id uuid, company_name jsonb, site_name jsonb, role_name jsonb, full_name jsonb, phone text)
language sql stable security definer set search_path = ''
as $$
  select i.id, c.name, s.name, r.name, i.full_name, i.phone
  from public.invites i
  join public.companies c on c.id = i.company_id
  join public.sites s on s.id = i.site_id
  join public.roles r on r.id = i.role_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and i.used_at is null and i.expires_at > now()
$$;
revoke execute on function public.invite_preview from public, anon, authenticated;
grant execute on function public.invite_preview to service_role;

-- استخدام الدعوة: ينشئ العضوية للمستخدم الجديد (يستدعيه الخادم بعد إنشاء الحساب)
create function public.redeem_invite(p_token text, p_user uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.invites;
  v_membership uuid;
begin
  select * into v_inv from public.invites
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and used_at is null and expires_at > now()
  for update;
  if not found then
    raise exception 'invite invalid or expired' using errcode = 'P0002';
  end if;
  insert into public.memberships (company_id, user_id, site_id, role_id)
  values (v_inv.company_id, p_user, v_inv.site_id, v_inv.role_id)
  returning id into v_membership;
  update public.invites set used_at = now(), used_by = p_user where id = v_inv.id;
  return v_membership;
end;
$$;
revoke execute on function public.redeem_invite from public, anon, authenticated;
grant execute on function public.redeem_invite to service_role;
