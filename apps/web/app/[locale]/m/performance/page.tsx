'use client';

import { useTranslations } from 'next-intl';
import { PerformanceView } from '@/components/comms/performance';
import { FieldShell } from '@/components/field/field-shell';

/** بطاقة أدائي: يرى الموظف التزامه ومهامه المنجزة */
export default function PerformancePage() {
  const t = useTranslations('comms.me');
  return (
    <FieldShell live title={t('title')} back="/m/tasks">
      <PerformanceView />
    </FieldShell>
  );
}
