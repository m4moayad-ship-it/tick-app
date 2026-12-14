'use client';

import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/console/console-shell';
import { Meter } from '@/components/platform/bits';
import { JobStatusTag } from '@/components/platform/job-status';
import { Button } from '@/components/ui/button';
import { Card, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { type SystemHealth } from '@/lib/platform';
import { useDb } from '@/lib/use-db';

/** صحة النظام: آخر تشغيل لكل مهمة تلقائية، واستهلاك الباقة المجانية. */
export default function PlatformHealthPage() {
  const t = useTranslations('platform.health');
  const o = useTranslations('platform.overview');
  const fmt = useFmt();
  const health = useDb<SystemHealth>(
    'platform-system-health',
    (db) => db.rpc('platform_system_health') as never,
  );
  const h = health.data;
  const when = (iso: string) => `${fmt.date(iso)} ${fmt.time(iso)}`;
  const red = h?.jobs.filter((j) => j.status !== 'ok').length ?? 0;

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <Button
            size="console"
            variant="secondary"
            icon={RefreshCw}
            onClick={() => health.reload()}
          >
            {t('refresh')}
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card as="section" aria-labelledby="jobs" className="flex flex-col gap-3 p-4 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionTitle id="jobs">{t('jobsTitle')}</SectionTitle>
            {h && (
              <span className="text-caption text-text-secondary">
                {t('checkedAt', { time: when(h.checked_at) })}
              </span>
            )}
          </div>
          {!h ? (
            <Skeleton className="h-80" />
          ) : (
            <>
              <p
                role="status"
                className={cn(
                  'text-label font-semibold',
                  red ? 'text-status-blocked' : 'text-status-ready',
                )}
              >
                {red ? t('attention', { count: red }) : t('allGood')}
              </p>
              <ul className="flex flex-col divide-y divide-border" data-testid="health-jobs">
                {h.jobs.map((j) => (
                  <li
                    key={j.key}
                    data-job={j.key}
                    className="flex flex-wrap items-center gap-3 py-3"
                  >
                    <span className="flex min-w-48 flex-1 flex-col">
                      <span className="text-label font-semibold">{t(`jobs.${j.key}`)}</span>
                      <span className="text-caption text-text-secondary">
                        {t(`every.${j.key}`)} ·{' '}
                        {j.last_ok_at ? t('lastOk', { time: when(j.last_ok_at) }) : t('neverRan')}
                      </span>
                      {j.status === 'failed' && j.last_failed_at && (
                        <span className="text-caption text-status-blocked">
                          {t('lastFailed', { time: when(j.last_failed_at) })}
                          {j.error && (
                            <span dir="ltr" className="block break-all font-mono">
                              {j.error}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                    <JobStatusTag status={j.status} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
        <Card
          as="section"
          aria-labelledby="usage"
          className="flex flex-col gap-5 p-4 lg:col-span-2"
        >
          <SectionTitle id="usage">{t('usageTitle')}</SectionTitle>
          <p className="text-caption text-text-secondary">{t('usageBody')}</p>
          {!h ? (
            <Skeleton className="h-40" />
          ) : (
            <>
              <Meter label={o('db')} used={h.usage.db_bytes} limit={h.usage.db_limit} />
              <Meter label={o('files')} used={h.usage.files_bytes} limit={h.usage.files_limit} />
            </>
          )}
        </Card>
      </div>
    </>
  );
}
