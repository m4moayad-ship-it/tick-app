'use client';

import { riyadhDay } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import { FileSpreadsheet } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { PageHeader } from '@/components/console/console-shell';
import { DataTable, type Column } from '@/components/console/data-table';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { useFmt } from '@/lib/format';
import { useDb } from '@/lib/use-db';
import { download, makeXlsx } from '@/lib/xlsx';

interface Entry {
  id: number;
  at: string;
  action: string;
  company_id: string | null;
  company: LocalizedText | null;
  actor: LocalizedText | null;
  details: Record<string, unknown>;
}

/** سجل المنصة: كل أفعال مسؤول المنصة والنظام، إضافة فقط، مع تصدير. */
export default function PlatformLogPage() {
  const t = useTranslations('platform.log');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const log = useDb<Entry[]>(
    'platform-log',
    (db) => db.rpc('platform_log_list', { p_limit: 5000 }) as never,
  );
  const action = (a: string) => {
    const key = a.replace('.', '_');
    return t.has(`actions.${key}` as never) ? t(`actions.${key}` as 'actions.company_create') : a;
  };
  const details = (d: Record<string, unknown>) =>
    Object.entries(d)
      .filter(([, v]) => v !== null && v !== '')
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join(' · ');
  const when = (e: Entry) => `${fmt.date(e.at)} ${fmt.time(e.at)}`;
  const who = (e: Entry) => (e.actor ? lt(e.actor, locale) : t('system'));
  const company = (e: Entry) => (e.company ? lt(e.company, locale) : '');

  const columns: Column<Entry>[] = [
    { id: 'at', header: t('cols.at'), sort: (e) => e.id, csv: when, cell: when },
    {
      id: 'action',
      header: t('cols.action'),
      sort: (e) => e.action,
      csv: (e) => action(e.action),
      cell: (e) => <span className="font-semibold">{action(e.action)}</span>,
    },
    {
      id: 'company',
      header: t('cols.company'),
      sort: company,
      csv: company,
      cell: (e) =>
        e.company_id && e.company ? (
          <Link href={`/platform/companies/${e.company_id}`} className="text-primary">
            {company(e)}
          </Link>
        ) : (
          ''
        ),
    },
    { id: 'actor', header: t('cols.actor'), sort: who, csv: who, cell: who },
    {
      id: 'details',
      header: t('cols.details'),
      csv: (e) => details(e.details),
      cell: (e) => <span className="text-caption text-text-secondary">{details(e.details)}</span>,
    },
  ];

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <Button
            size="console"
            variant="secondary"
            icon={FileSpreadsheet}
            disabled={!log.data?.length}
            onClick={() => {
              const rows = log.data ?? [];
              const file = makeXlsx(
                [
                  {
                    name: t('title'),
                    rows: [
                      [
                        t('cols.at'),
                        t('cols.action'),
                        t('cols.company'),
                        t('cols.actor'),
                        t('cols.details'),
                      ],
                      ...rows.map((e) => [
                        e.at,
                        action(e.action),
                        company(e),
                        who(e),
                        details(e.details),
                      ]),
                    ],
                  },
                ],
                { rtl: locale === 'ar' || locale === 'ur' },
              );
              download(
                `platform-log-${riyadhDay(new Date())}.xlsx`,
                file as BlobPart,
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              );
            }}
          >
            {t('exportXlsx')}
          </Button>
        }
      />
      {!log.data ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : (
        <DataTable
          rows={log.data}
          columns={columns}
          getId={(e) => String(e.id)}
          storageKey="platform-log"
          exportName="platform-log"
          empty={<p className="p-6 text-center text-text-secondary">{t('empty')}</p>}
        />
      )}
    </>
  );
}
