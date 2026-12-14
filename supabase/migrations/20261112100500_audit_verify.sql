-- ═══════════════════════════════════════════════════════════════════════════
-- فحص سلسلة سجل التدقيق من الواجهة (البرومبت §10.8.11): لصاحب صلاحية audit.view فقط،
-- وعلى شركته النشطة فقط. يعيد null إذا كانت السلسلة سليمة، أو رقم أول سطر مكسور.
-- ═══════════════════════════════════════════════════════════════════════════
create function public.audit_chain_break() returns bigint
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.has_permission('audit.view') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return app.verify_audit_chain(app.current_company_id());
end;
$$;

revoke execute on function public.audit_chain_break() from public, anon;
grant execute on function public.audit_chain_break() to authenticated;
