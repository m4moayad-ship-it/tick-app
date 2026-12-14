-- الحضور بالباركود يظهر في صفحة الحضور مع اسم من أكّده
-- العرض اليومي يضيف لكل سجل اسم المشرف الذي عرض الباركود (verified_by)، والمسافة تبقى فارغة لسجل الباركود وحده.
create or replace function public.attendance_day(p_site uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $fn$
declare
  v jsonb;
begin
  perform app.module_guard('attendance');
  v := app.attendance_day_core(p_site, p_day);
  return jsonb_set(v, '{people}', coalesce((
    select jsonb_agg(jsonb_set(p, '{records}', coalesce((
      select jsonb_agg(r || jsonb_build_object('verified_by', (
        select pr.full_name from public.attendance a join public.profiles pr on pr.id = a.verified_by
        where a.id = (r ->> 'id')::uuid)) order by ro)
      from jsonb_array_elements(p -> 'records') with ordinality as x(r, ro)), '[]'::jsonb)) order by po)
    from jsonb_array_elements(v -> 'people') with ordinality as y(p, po)), '[]'::jsonb));
end;
$fn$;
