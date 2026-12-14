'use client';

import { CircleCheck, Clock, Lock, LockOpen, ShieldOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Card, SectionTitle } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { platformError, type PlatformErrorKey } from '@/lib/platform';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

type State = { open_until: string | null; closed_at: string | null; days: number };

/**
 * إذن الإعداد: أثناء تجهيز الشركة يدخلها مسؤول المنصة دون إذن منها، ويقفله بنفسه عند التسليم.
 * القفل نهائي، وإلغاء الشركة له يقفله أيضاً. الحالة دائماً لون + أيقونة + نص.
 */
export function SetupAccessCard({
  companyId,
  onChange,
}: {
  companyId: string;
  onChange: () => void;
}) {
  const t = useTranslations('platform');
  const fmt = useFmt();
  const state = useDb<State>(
    `platform-setup:${companyId}`,
    (db) => db.rpc('platform_setup_state', { p_company: companyId }) as never,
  );
  const [busy, setBusy] = useState<'open' | 'close' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<PlatformErrorKey | null>(null);

  if (!state.data) return null;
  const { open_until, closed_at, days } = state.data;
  const status = closed_at ? 'closed' : open_until ? 'open' : 'expired';
  const chip = {
    open: { icon: CircleCheck, cls: 'bg-badge-ready-bg text-badge-ready-fg' },
    expired: { icon: Clock, cls: 'bg-badge-checking-bg text-badge-checking-fg' },
    closed: { icon: Lock, cls: 'bg-badge-cancelled-bg text-badge-cancelled-fg' },
  }[status];
  const ChipIcon = chip.icon;

  const run = async (key: 'open' | 'close') => {
    setBusy(key);
    setError(null);
    const { error: e } = await supabaseBrowser().rpc(
      key === 'open' ? 'platform_setup_open' : 'platform_setup_close',
      { p_company: companyId },
    );
    setBusy(null);
    if (e) return setError(platformError(e));
    setConfirming(false);
    state.reload();
    onChange();
  };

  return (
    <Card
      as="section"
      aria-labelledby="setup-access"
      className="flex flex-col gap-3 p-5"
      data-testid="setup-access"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle id="setup-access">{t('setup.title')}</SectionTitle>
        <span
          className={cn(
            'inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-caption font-semibold',
            chip.cls,
          )}
        >
          <ChipIcon aria-hidden size={16} />
          {status === 'open'
            ? t('setup.openUntil', { date: fmt.date(open_until!) })
            : status === 'closed'
              ? t('setup.closed', { date: fmt.date(closed_at!) })
              : t('setup.expired')}
        </span>
      </div>
      <p className="text-label text-text-secondary">{t('setup.body')}</p>
      {status !== 'closed' && (
        <>
          <p className="text-caption text-text-tertiary">{t('setup.companyNote')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="console"
              variant={status === 'open' ? 'secondary' : 'primary'}
              icon={LockOpen}
              loading={busy === 'open'}
              disabled={busy !== null}
              onClick={() => run('open')}
            >
              {t(status === 'open' ? 'setup.extend' : 'setup.open', { days })}
            </Button>
            {status === 'open' && (
              <Button
                size="console"
                variant="secondary"
                icon={ShieldOff}
                disabled={busy !== null}
                onClick={() => setConfirming(true)}
              >
                {t('setup.close')}
              </Button>
            )}
          </div>
        </>
      )}
      {error && !confirming && (
        <p role="alert" className="text-label font-semibold text-status-blocked">
          {t(`errors.${error}`)}
        </p>
      )}
      {confirming && (
        <Dialog
          open
          onClose={() => setConfirming(false)}
          title={t('setup.closeTitle')}
          description={t('setup.closeBody')}
          closeLabel={t('close')}
          footer={
            <div className="flex w-full flex-col gap-2">
              {error && (
                <p role="alert" className="text-label font-semibold text-status-blocked">
                  {t(`errors.${error}`)}
                </p>
              )}
              <Button
                size="console"
                variant="danger"
                fullWidth
                icon={Lock}
                loading={busy === 'close'}
                onClick={() => run('close')}
              >
                {t('setup.closeConfirm')}
              </Button>
            </div>
          }
        />
      )}
    </Card>
  );
}
