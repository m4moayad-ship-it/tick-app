-- إشعارات التشغيل الميداني تصل الجوال بفئة الحضور وتفتح الصفحة الصحيحة.
-- ما يخص الموظف يفتح "دوامي"، وما يخص المشرف يفتح اللوحة الحية. بقية الأنواع كما كانت.

create or replace function app.notification_to_push() returns trigger
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_self boolean := coalesce((new.data ->> 'self')::boolean, false);
begin
  perform app.queue_push(new.company_id, new.user_id,
    case new.kind when 'escalation' then 'escalation' when 'precheck' then 'precheck'
                  when 'attendance_review' then 'attendance' when 'attendance_request' then 'attendance'
                  when 'attendance_decided' then 'attendance' when 'absent' then 'attendance'
                  when 'break_over' then 'attendance' when 'point_empty' then 'attendance'
                  when 'cover_request' then 'attendance' when 'cover_answered' then 'attendance'
                  when 'handover' then 'attendance' when 'field_request' then 'attendance'
                  when 'field_request_decided' then 'attendance' when 'swap_request' then 'attendance'
                  else 'schedule' end,
    new.kind, new.data,
    case when new.kind = 'precheck' then '/m/requests'
         when new.kind in ('attendance_review', 'attendance_request', 'absent') then '/console/attendance'
         when new.kind = 'attendance_decided' then '/m/attendance'
         when new.kind in ('cover_request', 'handover', 'field_request_decided', 'swap_request')
              or (new.kind = 'break_over' and v_self) then '/m/shift'
         when new.kind in ('point_empty', 'cover_answered', 'field_request', 'break_over') then '/m/field'
         when new.task_id is not null then '/m/tasks/' || new.task_id
         else '/m' end,
    new.kind || ':' || coalesce(new.task_id::text, new.id::text),
    new.kind in ('escalation', 'nobody_on_shift'));
  return null;
end;
$fn$;
