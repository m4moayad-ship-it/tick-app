-- التعليق بلا اتصال يُحفظ في الصندوق الصادر ويُرسل مرة واحدة عبر offline_apply.
-- نفس الدالة السابقة مع فرع task_comment_add؛ تكراره آمن بمفتاح العملية وبـ client_id.

create or replace function public.offline_apply(p_key uuid, p_op text, p_args jsonb default '{}', p_client_at timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  a jsonb := coalesce(p_args, '{}');
  v_prev app.offline_ops;
  v_res jsonb;
begin
  if auth.uid() is null or p_key is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  -- نفس المفتاح من المتصفح وعامل الخدمة معاً: الثاني ينتظر الأول ثم يجد نتيجته
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_key::text, 0));
  select * into v_prev from app.offline_ops where user_id = auth.uid() and key = p_key;
  if found then
    return jsonb_build_object('result', v_prev.result, 'replayed', true);
  end if;

  perform set_config('app.op_at', coalesce(p_client_at::text, ''), true);
  if p_op = 'task_register_photo' then
    v_res := public.task_register_photo(
      p_task => (a ->> 'task')::uuid, p_purpose => a ->> 'purpose', p_path => a ->> 'path',
      p_sha256 => a ->> 'sha256', p_dhash => a ->> 'dhash', p_taken_at => (a ->> 'taken_at')::timestamptz,
      p_step_position => (a ->> 'step')::integer, p_lat => (a ->> 'lat')::double precision,
      p_lng => (a ->> 'lng')::double precision, p_accuracy => (a ->> 'accuracy')::double precision,
      p_id => (a ->> 'id')::uuid);
  elsif p_op = 'task_complete_step' then
    v_res := public.task_complete_step(
      p_task => (a ->> 'task')::uuid, p_position => (a ->> 'position')::integer,
      p_values => coalesce(a -> 'values', '{}'), p_photo => (a ->> 'photo')::uuid);
  elsif p_op = 'task_submit' then
    perform public.task_submit(p_task => (a ->> 'task')::uuid, p_final_photo => (a ->> 'final_photo')::uuid);
  elsif p_op = 'chat_send' then
    v_res := to_jsonb(public.chat_send(
      p_conversation => (a ->> 'conversation')::uuid, p_body => a ->> 'body', p_photo_path => a ->> 'photo_path',
      p_mentions => coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(a -> 'mentions') x), '{}'),
      p_urgent => coalesce((a ->> 'urgent')::boolean, false), p_client_id => (a ->> 'client_id')::uuid));
  elsif p_op = 'attendance_check_in' then
    v_res := public.attendance_check_in(
      p_lat => (a ->> 'lat')::double precision, p_lng => (a ->> 'lng')::double precision,
      p_accuracy => (a ->> 'accuracy')::numeric, p_simulated => coalesce((a ->> 'simulated')::boolean, false),
      p_position_age_s => coalesce((a ->> 'position_age_s')::integer, 0), p_selfie_path => a ->> 'selfie_path');
  elsif p_op = 'attendance_check_out' then
    v_res := public.attendance_check_out(p_lat => (a ->> 'lat')::double precision, p_lng => (a ->> 'lng')::double precision);
  elsif p_op = 'attendance_request' then
    v_res := to_jsonb(public.attendance_request(
      p_kind => a ->> 'kind', p_check_in_at => (a ->> 'check_in_at')::timestamptz,
      p_check_out_at => (a ->> 'check_out_at')::timestamptz, p_attendance => (a ->> 'attendance')::uuid,
      p_reason => a ->> 'reason'));
  elsif p_op = 'task_comment_add' then
    v_res := to_jsonb(public.task_comment_add(
      p_task => (a ->> 'task')::uuid, p_body => a ->> 'body', p_step => (a ->> 'step')::integer,
      p_photo_path => a ->> 'photo_path', p_delay_reason => a ->> 'delay_reason',
      p_mentions => coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(a -> 'mentions') x), '{}'),
      p_client_id => (a ->> 'client_id')::uuid));
  elsif p_op = 'asset_report' then
    perform public.asset_report(p_asset => (a ->> 'asset')::uuid, p_kind => a ->> 'kind', p_note => a ->> 'note');
  else
    raise exception 'unknown_operation' using errcode = 'check_violation';
  end if;
  perform set_config('app.op_at', '', true);

  insert into app.offline_ops (user_id, key, op, client_at, result) values (auth.uid(), p_key, p_op, p_client_at, v_res);
  return jsonb_build_object('result', v_res, 'replayed', false);
end;
$fn$;
