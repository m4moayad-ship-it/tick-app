-- ═══════════════════════════════════════════════════════════════════════════
-- شعارات الشركات: مسار الملف يبدأ بمعرّف الشركة، والكتابة بصلاحية الإعدادات فقط.
-- الشعار ليس بيانات حساسة، فالقراءة عامة عبر الرابط.
-- ═══════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-assets', 'company-assets', true, 1048576, array['image/png', 'image/svg+xml', 'image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy company_assets_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'company-assets'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and app.has_permission('settings.manage')
  );

create policy company_assets_update on storage.objects for update to authenticated
  using (
    bucket_id = 'company-assets'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and app.has_permission('settings.manage')
  );

create policy company_assets_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'company-assets'
    and (storage.foldername(name))[1] = app.current_company_id()::text
    and app.has_permission('settings.manage')
  );

-- الرفع مع الاستبدال (upsert) يحتاج قراءة الملف الموجود؛ القراءة لمجلد الشركة النشطة فقط
create policy company_assets_read on storage.objects for select to authenticated
  using (
    bucket_id = 'company-assets'
    and (storage.foldername(name))[1] = app.current_company_id()::text
  );
