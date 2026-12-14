'use client';

import { KeyRound, ShieldCheck, ShieldOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, SectionTitle } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

type State = {
  mode: 'always' | 'on_request';
  grant: { id: string; kind: 'manual' | 'setup' | 'support'; expires_at: string } | null;
} | null;

const HOURS = [4, 24, 72] as const;

/**
 * وصول مسؤول المنصة لبيانات الشركة: الشركة تختار "دائماً" أو "بإذن فقط"، وتمنح إذناً مؤقتاً ينتهي وحده.
 * دخول الطوارئ ممكن في الحالتين ويظهر دائماً في سجل التدقيق مع سببه. يراها من يملك إعدادات الشركة فقط.
 */
export function PlatformAccessCard() {
  const t = useTranslations('companyAccess');
  const fmt = useFmt();
  const hoursId = useId();
  const state = useDb<State>('company-access', (db) => db.rpc('company_access_state') as never);
  const [hours, setHours] = useState<number>(24);
  const [busy, setBusy] = useState<string | null>(null);

  if (!state.data) return null;
  const { mode, grant } = state.data;

  const run = async (key: string, fn: () => PromiseLike<unknown>) => {
    setBusy(key);
    await fn();
    setBusy(null);
    state.reload();
  };
  const db = () => supabaseBrowser();

  return (
    <Card as="section" aria-labelledby="platform-access" className="flex flex-col gap-4 p-5">
      <SectionTitle id="platform-access">{t('title')}</SectionTitle>
      <p className="text-label text-text-secondary">{t('body')}</p>
      <div role="radiogroup" aria-label={t('title')} className="grid gap-2 sm:grid-cols-2">
        {(['on_request', 'always'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            disabled={busy !== null}
            onClick={() => run(m, () => db().rpc('company_set_data_access', { p_mode: m }))}
            className={cn(
              'flex flex-col items-start gap-1 rounded-lg border p-3 text-start',
              mode === m ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
            )}
          >
            <span className="text-label font-semibold">{t(`modes.${m}.title`)}</span>
            <span className="text-caption text-text-secondary">{t(`modes.${m}.body`)}</span>
          </button>
        ))}
      </div>

      {mode === 'on_request' && (
        <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
          {grant ? (
            <>
              <p className="inline-flex items-center gap-2 text-label font-semibold text-status-ready">
                <ShieldCheck aria-hidden size={20} />
                {t(grant.kind === 'setup' ? 'setupUntil' : 'grantUntil', {
                  date: fmt.date(grant.expires_at),
                  time: fmt.time(grant.expires_at),
                })}
              </p>
              <Button
                size="console"
                variant="secondary"
                icon={ShieldOff}
                loading={busy === 'revoke'}
                onClick={() => run('revoke', () => db().rpc('access_revoke'))}
              >
                {t('revoke')}
              </Button>
            </>
          ) : (
            <>
              <p className="inline-flex items-center gap-2 text-label text-text-secondary">
                <ShieldOff aria-hidden size={20} />
                {t('noGrant')}
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label htmlFor={hoursId} className="flex flex-col gap-1 text-label font-semibold">
                  {t('duration')}
                  <select
                    id={hoursId}
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value))}
                    className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3 font-normal"
                  >
                    {HOURS.map((h) => (
                      <option key={h} value={h}>
                        {t('hours', { count: h })}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  size="console"
                  icon={KeyRound}
                  loading={busy === 'grant'}
                  onClick={() => run('grant', () => db().rpc('access_grant', { p_hours: hours }))}
                >
                  {t('grant')}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
      <p className="text-caption text-text-secondary">{t('emergencyNote')}</p>
    </Card>
  );
}
