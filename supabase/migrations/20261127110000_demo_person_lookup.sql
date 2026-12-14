-- دخول العرض يجد حساب الشخص مباشرة بدل جلب قائمة المستخدمين (كانت تتوقف عند أول 500 مستخدم،
-- فيفشل الدخول حين يكثر المستخدمون الحقيقيون). يعيد الحساب فقط إن كانت كل عضوياته في شركات عرض.
-- من الخادم فقط (مفتاح الخدمة).
create function public.demo_person_user(p_person text) returns table (id uuid, email text)
language sql stable security definer set search_path = ''
as $fn$
  select u.id, u.email::text
  from auth.users u
  where u.raw_app_meta_data ->> 'demo_person' = p_person
    and u.email is not null
    and exists (select 1 from public.memberships m where m.user_id = u.id)
    and not exists (
      select 1 from public.memberships m join public.companies c on c.id = m.company_id
      where m.user_id = u.id and not c.is_demo)
  limit 1
$fn$;

revoke execute on function public.demo_person_user from public, anon, authenticated;
grant execute on function public.demo_person_user to service_role;
