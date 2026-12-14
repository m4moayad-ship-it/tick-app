'use client';

import { FileDown, ShieldX, TriangleAlert, UserX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/forms';
import { Card, InlineAlert, SectionTitle } from '@/components/ui/primitives';
import { useRouter } from '@/i18n/navigation';
import { signOut } from '@/lib/auth/actions';
import { clearDeviceCache } from '@/lib/offline/cache';
import { supabaseBrowser } from '@/lib/supabase/client';
import { rpc, type TaskError } from '@/lib/tasks';
import { download } from '@/lib/xlsx';

/**
 * بياناتي (PDPL و ASVS V8.3): تنزيل كل ما يخص الشخص ويراه، وحذف الحساب بإخفاء الهوية.
 * التنزيل من المتصفح بجلسة الشخص نفسه (RLS)، فلا يصل لأي شيء لا يحق له.
 */
export function MyData() {
  const t = useTranslations('account.data');
  const tr = useTranslations('run.errors');
  const { session } = useSession();
  const router = useRouter();
  const me = session?.profile.id ?? null;
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState<TaskError | 'last_owner' | null>(null);

  async function exportData() {
    if (!me) return;
    setBusy('export');
    const db = supabaseBrowser();
    const [
      profile,
      memberships,
      consents,
      devices,
      attendance,
      requests,
      messages,
      notifications,
      prefs,
    ] = await Promise.all([
      db.from('profiles').select('*').eq('id', me).maybeSingle(),
      db
        .from('memberships')
        .select('*, companies(name), sites(name), roles(key, name)')
        .eq('user_id', me),
      db.from('consents').select('*').eq('user_id', me),
      db.from('devices').select('label, created_at, last_seen_at, revoked_at').eq('user_id', me),
      db.from('attendance').select('*').eq('user_id', me).order('check_in_at'),
      db.from('attendance_requests').select('*').eq('user_id', me),
      db
        .from('messages')
        .select('id, conversation_id, kind, body, photo_path, urgent, created_at')
        .eq('author_id', me)
        .order('id')
        .limit(5000),
      db
        .from('notifications')
        .select('kind, data, created_at, read_at')
        .eq('user_id', me)
        .order('created_at')
        .limit(5000),
      db.from('user_preferences').select('*').eq('user_id', me).maybeSingle(),
    ]);
    const data = {
      exported_at: new Date().toISOString(),
      profile: profile.data,
      memberships: memberships.data,
      consents: consents.data,
      devices: devices.data,
      attendance: attendance.data,
      attendance_requests: requests.data,
      messages: messages.data,
      notifications: notifications.data,
      preferences: prefs.data,
    };
    download(
      `tick-my-data-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(data, null, 2),
      'application/json',
    );
    setBusy(null);
  }

  async function deleteAccount() {
    setBusy('delete');
    setError(null);
    // الصورة الشخصية تُحذف من التخزين بجلسة صاحبها، ثم يمسح الإجراء بقية بيانات الملف (PDPL)
    const avatar = session?.profile.avatar_path;
    if (avatar) await supabaseBrowser().storage.from('avatars').remove([avatar]);
    const res = await rpc('account_delete', { p_confirm: 'delete' });
    if (res.error) {
      setBusy(null);
      return setError(res.error.code);
    }
    await clearDeviceCache();
    await signOut().catch(() => undefined);
    router.replace('/login');
  }

  return (
    <section aria-labelledby="my-data" className="flex flex-col gap-3">
      <SectionTitle id="my-data">{t('title')}</SectionTitle>
      <Card className="flex flex-col gap-3 p-4">
        <p className="text-label text-text-secondary">{t('exportHint')}</p>
        <Button
          size="field"
          variant="secondary"
          icon={FileDown}
          loading={busy === 'export'}
          onClick={exportData}
        >
          {t('export')}
        </Button>
        <Button
          size="field"
          variant="ghost"
          icon={UserX}
          className="text-status-blocked"
          disabled={Boolean(session?.isDemo)}
          disabledReason={t('demoCannotDelete')}
          onClick={() => {
            setUnderstood(false);
            setError(null);
            setConfirmOpen(true);
          }}
        >
          {t('delete')}
        </Button>
      </Card>
      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        variant="sheet"
        title={t('deleteTitle')}
        closeLabel={t('cancel')}
        footer={
          <Button
            size="field"
            fullWidth
            variant="danger"
            icon={ShieldX}
            loading={busy === 'delete'}
            disabled={!understood}
            onClick={deleteAccount}
          >
            {t('deleteConfirm')}
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-body">{t('deleteBody')}</p>
          <Switch checked={understood} onChange={setUnderstood} label={t('understood')} />
          {error && (
            <InlineAlert
              tone="danger"
              icon={TriangleAlert}
              title={error === 'last_owner' ? t('lastOwner') : tr(error)}
            />
          )}
        </div>
      </Dialog>
    </section>
  );
}
