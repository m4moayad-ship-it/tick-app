'use client';

import { ChainsToday } from '@/components/chain-strip';
import type { Locale } from '@tick/i18n';
import {
  AlarmClock,
  CircleCheck,
  Gauge,
  OctagonX,
  PackageX,
  Thermometer,
  UsersRound,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { TeamCommsLinks } from '@/components/comms/links';
import { FieldShell, SyncIndicator } from '@/components/field/field-shell';
import { TaskCard } from '@/components/field/task-bits';
import { KpiCard } from '@/components/kpi';
import { InlineAlert, SectionTitle } from '@/components/ui/primitives';
import { overviewMetrics } from '@/demo/metrics';
import { useCompany } from '@/demo/store';
import { lt } from '@/demo/types';
import { useFmt, useNow } from '@/lib/format';
import { useModules } from '@/lib/modules';

/** المدير والمالك على الجوال: الصورة كاملة بنظرة، والتفاصيل بضغطة (البرومبت §2.2). */
export default function OverviewPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const co = useCompany();
  const now = useNow();
  const fmt = useFmt();
  const m = overviewMetrics(co, now);
  const modules = useModules();
  const blocked = co.tasks.filter((x) => x.status === 'blocked');

  return (
    <FieldShell
      wide
      hero={
        <header className="flex flex-col gap-1 pt-2">
          <div className="flex items-center justify-between">
            <p className="text-label text-text-secondary">{lt(co.name, locale)}</p>
            <SyncIndicator />
          </div>
          <h1 className="text-h1 font-bold">{t('nav.overview')}</h1>
          <p className="text-label text-text-secondary">
            {fmt.dateLong(now.toISOString())} · {fmt.hijri(now.toISOString())}
          </p>
        </header>
      }
    >
      <ChainsToday compact />
      <TeamCommsLinks />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <KpiCard
          icon={CircleCheck}
          tone="success"
          label={t('kpi.completed')}
          value={`${m.completed}/${m.total}`}
          href="/m/team?f=done"
        />
        <KpiCard
          icon={Gauge}
          label={t('kpi.onTime')}
          value={`${m.onTimePct}%`}
          href="/m/team?f=done"
        />
        <KpiCard
          icon={OctagonX}
          tone={m.blocked ? 'danger' : 'neutral'}
          label={t('kpi.blocked')}
          value={m.blocked}
          href="/m/team?f=blocked"
        />
        <KpiCard
          icon={AlarmClock}
          tone={m.late ? 'danger' : 'neutral'}
          label={t('kpi.late')}
          value={m.late}
          href="/m/team?f=all"
        />
        {modules.attendance && (
          <KpiCard
            icon={UsersRound}
            label={t('kpi.present')}
            value={`${m.present}/${m.expected}`}
            href="/m/team"
          />
        )}
        {modules.inventory && (
          <KpiCard
            icon={PackageX}
            tone={m.shortages ? 'warning' : 'neutral'}
            label={t('kpi.shortages')}
            value={m.shortages}
            sub={t('kpi.lowStockSub', { count: m.lowStock })}
            href="/m/team?f=blocked"
          />
        )}
      </div>

      {co.readingsOutOfRange.map((r, i) => (
        <InlineAlert key={i} tone="warning" icon={Thermometer} title={t('kpi.readingTitle')}>
          {t('kpi.readingBody', {
            task: lt(r.taskTitle, locale),
            value: r.value,
            unit: r.unit,
            time: fmt.time(r.at),
          })}
        </InlineAlert>
      ))}

      {blocked.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="needs">
          <SectionTitle id="needs" count={blocked.length}>
            {t('kpi.needsAction')}
          </SectionTitle>
          <ul className="grid gap-3 md:grid-cols-2">
            {blocked.map((task) => (
              <li key={task.id}>
                <TaskCard co={co} task={task} now={now} showAssignee />
              </li>
            ))}
          </ul>
        </section>
      )}
    </FieldShell>
  );
}
