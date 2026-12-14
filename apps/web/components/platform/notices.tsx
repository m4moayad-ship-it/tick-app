'use client';

import { Activity } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SecurityWarnings } from '@/components/platform/security-warnings';
import { InlineAlert } from '@/components/ui/primitives';
import { Link } from '@/i18n/navigation';
import type { SecurityStatus, SystemHealth } from '@/lib/platform';
import { useDb } from '@/lib/use-db';

/** أعلى النظرة العامة: مهام تلقائية متوقفة، وأمان دخول اللوحة. لا شيء إن كان كل شيء سليماً */
export function PlatformNotices() {
  const t = useTranslations('platform.health');
  const health = useDb<SystemHealth>(
    'platform-system-health',
    (db) => db.rpc('platform_system_health') as never,
  );
  const security = useDb<SecurityStatus>(
    'platform-security',
    (db) => db.rpc('platform_security_status') as never,
  );
  const red = health.data?.jobs.filter((j) => j.status !== 'ok').length ?? 0;
  return (
    <>
      {red > 0 && (
        <InlineAlert
          tone="danger"
          icon={Activity}
          title={t('attention', { count: red })}
          action={
            <Link
              href="/platform/health"
              className="text-label font-semibold underline underline-offset-4"
            >
              {t('openHealth')}
            </Link>
          }
        />
      )}
      {security.data && <SecurityWarnings status={security.data} link />}
    </>
  );
}
