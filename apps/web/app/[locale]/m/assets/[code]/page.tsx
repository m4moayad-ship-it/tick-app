'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { CircleAlert, CircleCheck, TriangleAlert, Wrench, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { FieldShell } from '@/components/field/field-shell';
import { ASSET_ICON } from '@/components/field/task-bits';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Field, TextArea } from '@/components/ui/forms';
import { Card, InlineAlert, KeyValue, Skeleton, Thumb } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { haptic } from '@/lib/haptics';
import { useFmt, useNow } from '@/lib/format';
import { riyadhDay } from '@/lib/inventory';
import { runOp } from '@/lib/offline/outbox';
import { type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

/** صفحة المعدة من مسح QR: حالتها ومعايرتها، والإبلاغ عن عطل بجملة، والمشرف يعيدها للخدمة. */
export default function AssetScanPage() {
  const { code } = useParams<{ code: string }>();
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const asset = useDb<Tables<'assets'>>(co && `asset-code:${co}:${code}`, (db) =>
    db
      .from('assets')
      .select('*')
      .eq('company_id', co!)
      .eq('code', decodeURIComponent(code))
      .maybeSingle(),
  );
  const canFix = useDb<boolean>(co && `can-approve:${co}`, (db) =>
    db.rpc('i_can', { perm: 'task.approve' }),
  );
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);
  const [done, setDone] = useState<'fault' | 'fixed' | null>(null);

  if (asset.loading && !asset.data) {
    return (
      <FieldShell live title={t('assetScan.title')} back="/m">
        <Skeleton className="h-48 rounded-xl" />
      </FieldShell>
    );
  }
  const a = asset.data;
  if (!a) {
    return (
      <FieldShell live title={t('assetScan.title')} back="/m">
        <InlineAlert tone="warning" icon={TriangleAlert} title={t('assetScan.notFound')} />
      </FieldShell>
    );
  }
  const Icon: LucideIcon = (ASSET_ICON as Record<string, LucideIcon>)[a.kind] ?? Wrench;
  const expired = a.calibration_due !== null && a.calibration_due < riyadhDay(now);
  const report = async (kind: 'fault' | 'fixed') => {
    setBusy(true);
    setError(null);
    if (!session) return setBusy(false);
    // بلاغ العطل يُحفظ في الجهاز بلا اتصال ويُرسل حين يعود
    const res = await runOp({
      user: session.profile.id,
      op: 'asset_report',
      args: { asset: a.id, kind, note: kind === 'fault' ? note.trim() : null },
      scope: { kind: 'asset', id: a.id, title: a.code },
    });
    setBusy(false);
    if (res.error) return setError(res.error.code);
    haptic(kind === 'fault' ? 'warning' : 'success');
    setDone(kind);
    setNote('');
    if (!res.queued) asset.reload();
  };

  return (
    <FieldShell live title={t('assetScan.title')} back="/m">
      <Card className="flex flex-col gap-4 p-4">
        <div className="flex items-center gap-3">
          <Thumb icon={Icon} size={56} />
          <div className="flex flex-col">
            <h1 className="text-h2 font-bold">{lt(a.name as LocalizedText, locale)}</h1>
            <span className="text-label text-text-secondary">
              <bdi dir="ltr">{a.code}</bdi> · {t(`assetKinds.${a.kind as 'pot'}`)}
            </span>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-4">
          <KeyValue
            label={t('assetScan.condition')}
            value={
              <span
                className={
                  a.condition === 'ok'
                    ? 'inline-flex items-center gap-1.5 font-semibold text-status-ready'
                    : 'inline-flex items-center gap-1.5 font-semibold text-status-blocked'
                }
              >
                {a.condition === 'ok' ? (
                  <CircleCheck aria-hidden size={18} />
                ) : (
                  <CircleAlert aria-hidden size={18} />
                )}
                {t(`assetScan.conditions.${a.condition as 'ok'}`)}
              </span>
            }
          />
          <KeyValue
            label={t('assetScan.calibration')}
            value={
              a.calibration_due ? (
                <span className={expired ? 'font-semibold text-status-blocked' : undefined}>
                  {fmt.date(`${a.calibration_due}T12:00:00Z`)}
                </span>
              ) : (
                '—'
              )
            }
          />
        </dl>
        {a.broken_note && <InlineAlert tone="danger" icon={CircleAlert} title={a.broken_note} />}
        {expired && (
          <InlineAlert tone="danger" icon={CircleAlert} title={t('assetScan.calibrationExpired')} />
        )}
      </Card>

      {done && (
        <InlineAlert
          tone={done === 'fault' ? 'warning' : 'success'}
          icon={done === 'fault' ? TriangleAlert : CircleCheck}
          title={t(`assetScan.done.${done}`)}
        />
      )}
      {error && (
        <p role="alert" className="text-label font-semibold text-status-blocked">
          {t(`run.errors.${error}`)}
        </p>
      )}

      {a.condition === 'ok' ? (
        <Card className="flex flex-col gap-3 p-4">
          <h2 className="text-card-title font-bold">{t('assetScan.reportTitle')}</h2>
          <Field htmlFor="fault" label={t('assetScan.whatHappened')}>
            <TextArea
              id="fault"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('assetScan.placeholder')}
            />
          </Field>
          <Button
            size="field"
            variant="danger"
            icon={TriangleAlert}
            loading={busy}
            disabled={note.trim().length < 3}
            onClick={() => report('fault')}
          >
            {t('assetScan.report')}
          </Button>
        </Card>
      ) : (
        canFix.data && (
          <Button
            size="primary"
            fullWidth
            icon={CircleCheck}
            loading={busy}
            onClick={() => report('fixed')}
          >
            {t('assetScan.backInService')}
          </Button>
        )
      )}
    </FieldShell>
  );
}
