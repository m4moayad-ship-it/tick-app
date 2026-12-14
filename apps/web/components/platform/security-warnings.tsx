'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { InlineAlert } from '@/components/ui/primitives';
import { Link } from '@/i18n/navigation';
import { securityWarnings, type SecurityStatus } from '@/lib/platform';

/** تنبيهات أمان دخول اللوحة: لا رموز احتياطية، رمزان فأقل، جهاز واحد */
export function SecurityWarnings({ status, link }: { status: SecurityStatus; link?: boolean }) {
  const t = useTranslations('platform.security');
  const warnings = securityWarnings(status);
  if (warnings.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="security-warnings">
      {warnings.map((w) => (
        <InlineAlert
          key={w.kind}
          tone={w.kind === 'oneDevice' ? 'warning' : 'danger'}
          icon={TriangleAlert}
          title={
            w.kind === 'fewCodes'
              ? t('warnFewCodes', { count: w.count })
              : t(w.kind === 'noCodes' ? 'warnNoCodes' : 'warnOneDevice')
          }
          action={
            link ? (
              <Link
                href="/platform/security"
                className="text-label font-semibold underline underline-offset-4"
              >
                {t('fix')}
              </Link>
            ) : undefined
          }
        />
      ))}
    </div>
  );
}
