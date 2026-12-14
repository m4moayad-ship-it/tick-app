'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { FilePlus2, RotateCw, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { DataTable } from '@/components/console/data-table';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, TextInput } from '@/components/ui/forms';
import { InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { rpc, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Row = Tables<'templates'> & {
  template_versions: Array<
    Pick<
      Tables<'template_versions'>,
      'id' | 'version' | 'status' | 'published_at' | 'created_at'
    > & { template_steps: Array<{ id: string }> }
  >;
  departments: Pick<Tables<'departments'>, 'name'> | null;
};

/** القوالب (البرومبت §10.8.3) من القاعدة: الإصدار المنشور، المسودة، عدد الخطوات، القسم. */
export default function TemplatesPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const router = useRouter();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const list = useDb<Row[]>(
    co && `templates:${co}`,
    (db) =>
      db
        .from('templates')
        .select(
          '*, template_versions(id, version, status, published_at, created_at, template_steps(id)), departments(name)',
        )
        .eq('company_id', co!)
        .order('created_at') as never,
  );
  const canManage = useDb<boolean>(co && `can-template:${co}`, (db) =>
    db.rpc('i_can', { perm: 'template.manage' }),
  );
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState({ ar: '', en: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);

  if (list.error) {
    return (
      <InlineAlert
        tone="danger"
        icon={TriangleAlert}
        title={t('tasks.loadError')}
        action={
          <Button size="console" variant="secondary" icon={RotateCw} onClick={list.reload}>
            {t('common.retry')}
          </Button>
        }
      />
    );
  }
  const current = (x: Row) => x.template_versions.find((v) => v.status === 'published');
  const draft = (x: Row) => x.template_versions.find((v) => v.status === 'draft');

  return (
    <>
      <PageHeader
        title={t('console.nav.templates')}
        description={t('console.templates.description')}
        actions={
          canManage.data && (
            <Button size="console" icon={FilePlus2} onClick={() => setCreating(true)}>
              {t('console.templates.new')}
            </Button>
          )
        }
      />
      {!list.data ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : (
        <DataTable<Row>
          rows={list.data}
          getId={(x) => x.id}
          storageKey="templates"
          onOpen={(x) => router.push(`/console/templates/${x.id}`)}
          empty={t('console.templates.empty')}
          columns={[
            {
              id: 'name',
              header: t('console.templates.name'),
              sort: (x) => lt(x.name as LocalizedText, locale),
              csv: (x) => lt(x.name as LocalizedText, locale),
              cell: (x) => (
                <span className={cn('font-semibold', !x.active && 'opacity-60')}>
                  {lt(x.name as LocalizedText, locale)}
                </span>
              ),
            },
            {
              id: 'status',
              header: t('console.tasks.status'),
              cell: (x) => (
                <span className="flex flex-wrap gap-1.5">
                  {current(x) && (
                    <span className="rounded-full bg-badge-ready-bg px-2.5 py-1 text-caption font-semibold text-badge-ready-fg">
                      {t('console.templates.published')} ·{' '}
                      {t('console.templates.versionShort', { version: current(x)!.version })}
                    </span>
                  )}
                  {draft(x) && (
                    <span className="rounded-full bg-badge-checking-bg px-2.5 py-1 text-caption font-semibold text-badge-checking-fg">
                      {t('console.templates.draft')} ·{' '}
                      {t('console.templates.versionShort', { version: draft(x)!.version })}
                    </span>
                  )}
                </span>
              ),
            },
            {
              id: 'steps',
              header: t('console.panel.steps'),
              numeric: true,
              sort: (x) => (current(x) ?? draft(x))?.template_steps.length ?? 0,
              cell: (x) => (current(x) ?? draft(x))?.template_steps.length ?? 0,
            },
            {
              id: 'dept',
              header: t('console.templates.department'),
              cell: (x) => (x.departments ? lt(x.departments.name as LocalizedText, locale) : '—'),
            },
            {
              id: 'updated',
              header: t('console.templates.updated'),
              sort: (x) => current(x)?.published_at ?? draft(x)?.created_at ?? '',
              cell: (x) => {
                const d = current(x)?.published_at ?? draft(x)?.created_at;
                return d ? fmt.date(d) : '—';
              },
            },
          ]}
        />
      )}
      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title={t('console.templates.new')}
        closeLabel={t('common.close')}
        footer={
          <div className="flex w-full flex-col gap-2">
            {error && (
              <p role="alert" className="text-label font-semibold text-status-blocked">
                {t(`run.errors.${error}`)}
              </p>
            )}
            <Button
              size="console"
              fullWidth
              icon={FilePlus2}
              loading={busy}
              disabled={name.ar.trim().length < 2}
              onClick={async () => {
                setBusy(true);
                const { data, error: e } = await rpc<string>('tpl_create', {
                  p_name: { ar: name.ar.trim(), en: name.en.trim() || name.ar.trim() },
                });
                setBusy(false);
                if (e) return setError(e.code);
                router.push(`/console/templates/${data}`);
              }}
            >
              {t('console.templates.create')}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <Field htmlFor="tn-ar" label={t('console.company.nameAr')}>
            <TextInput
              id="tn-ar"
              dir="rtl"
              value={name.ar}
              onChange={(e) => setName({ ...name, ar: e.target.value })}
            />
          </Field>
          <Field htmlFor="tn-en" label={t('console.company.nameEn')}>
            <TextInput
              id="tn-en"
              dir="ltr"
              value={name.en}
              onChange={(e) => setName({ ...name, en: e.target.value })}
            />
          </Field>
        </div>
      </Dialog>
    </>
  );
}
