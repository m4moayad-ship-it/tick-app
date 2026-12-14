/** رموز أخطاء القاعدة التي تشرحها الواجهة (مشتركة بين المتصفح ومسار المزامنة على الخادم) */
export const TASK_ERRORS = [
  'not_ready',
  'not_assignee',
  'step_out_of_order',
  'photo_required',
  'invalid_form',
  'task_flagged',
  'steps_incomplete',
  'reason_required',
  'transition_not_allowed',
  'task_not_found',
  'template_not_found',
  'assignee_required',
  'assignee_not_member',
  'unit_not_convertible',
  'no_steps',
  'version_locked',
  'invalid_path',
  'assignee_not_qualified',
  'invalid_rrule',
  'times_required',
  'shift_not_found',
  'calendar_not_found',
  'schedule_not_found',
  'outside_geofence',
  'already_checked_in',
  'not_checked_in',
  'site_location_missing',
  'low_accuracy',
  'site_inactive',
  'selfie_required',
  'module_disabled',
  'invalid_time',
  'boundary_invalid',
  'site_not_found',
  'step_not_found',
  'unknown_operation',
  'last_owner',
  'invalid_transition',
  'already_assigned',
  'on_leave',
  'already_requested',
  'already_answered',
  'already_received',
  'handover_empty',
  'invalid_request',
  'invalid_day',
  'invalid_name',
  'invalid_location',
  'pin_weak',
  'kiosk_location_missing',
  'invalid_break',
  'invalid_shift',
  'method_disabled',
  'qr_invalid',
  'qr_expired',
  'qr_offline',
  'qr_self',
  'qr_wrong_site',
  'break_disabled',
  'return_not_pending',
  'invalid_settings',
] as const;
export type TaskError = (typeof TASK_ERRORS)[number] | 'not_allowed' | 'failed';

export function taskError(
  e: { message: string; code?: string; hint?: string | null } | null,
): { code: TaskError; fields?: Record<string, string> } | null {
  if (!e) return null;
  const code = TASK_ERRORS.find((k) => e.message.includes(k));
  if (code === 'invalid_form') {
    try {
      return { code, fields: JSON.parse(e.hint ?? '{}') as Record<string, string> };
    } catch {
      return { code };
    }
  }
  // خارج النطاق: المسافة بالمتر في التلميح
  if (code === 'outside_geofence' || code === 'low_accuracy')
    return { code, fields: { distance: e.hint ?? '' } };
  if (code) return { code };
  return {
    code: e.code === '42501' || e.message.includes('not allowed') ? 'not_allowed' : 'failed',
  };
}
