'use client';

import {
  Briefcase,
  BrushCleaning,
  ChefHat,
  CircleCheck,
  Code2,
  FilePlus2,
  HardHat,
  TrainFront,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import type { Locale } from '@tick/i18n';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { demo, useDemo, type Pack } from '@/demo/store';
import { lt } from '@/demo/types';
import { cn } from '@/lib/cn';
import { PACK_TEMPLATES, type PackId } from '@/lib/packs';
import { installPack, type InstallResult } from '@/lib/packs-actions';
import { useDb } from '@/lib/use-db';

const PACKS: Array<{
  id: PackId | 'blank';
  icon: LucideIcon;
  demo?: Pack;
}> = [
  { id: 'offices', icon: Briefcase },
  { id: 'software', icon: Code2 },
  { id: 'logistics', icon: Truck, demo: 'general' },
  { id: 'stations', icon: TrainFront },
  { id: 'field_ops', icon: HardHat, demo: 'field_ops' },
  { id: 'facilities', icon: BrushCleaning },
  { id: 'catering', icon: ChefHat, demo: 'catering' },
  { id: 'blank', icon: FilePlus2 },
];

/** معرض حزم القطاعات: القطاع الجديد = بيانات بدون كود. */
export default function PacksPage() {
  const t = useTranslations('console.packs');
  const locale = useLocale() as Locale;
  const active = useDemo((s) => s.pack);
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const isDemo = Boolean(session?.isDemo);
  const can = useDb<boolean>(co && `can-tpl:${co}`, (db) =>
    db.rpc('i_can', { perm: 'template.manage' }),
  );
  const [busy, setBusy] = useState<PackId | null>(null);
  const [result, setResult] = useState<Partial<Record<PackId, InstallResult>>>({});

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <ul className="grid gap-4 md:grid-cols-2">
        {PACKS.map(({ id, icon: Icon, demo: pack }) => {
          const installed = isDemo && pack === active;
          const installable = id !== 'blank' ? (id as PackId) : null;
          const res = installable ? result[installable] : undefined;
          return (
            <li key={id}>
              <Card className={cn('flex h-full flex-col gap-4 p-5', installed && 'border-primary')}>
                <div className="flex items-center gap-4">
                  <span className="inline-flex size-14 items-center justify-center rounded-xl bg-primary-subtle text-primary">
                    <Icon aria-hidden size={28} />
                  </span>
                  <div className="flex flex-col">
                    <h2 className="text-h2 font-bold">{t(`items.${id}.name`)}</h2>
                    <p className="text-label text-text-secondary">{t(`items.${id}.who`)}</p>
                  </div>
                </div>
                <p className="flex-1 text-body">{t(`items.${id}.includes`)}</p>
                {installable && (
                  <p className="text-caption text-text-secondary">
                    {t('templatesCount', { n: PACK_TEMPLATES[installable].length })}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  {installable && can.data && (
                    <Button
                      size="console"
                      loading={busy === installable}
                      onClick={async () => {
                        setBusy(installable);
                        const r = await installPack(installable);
                        setResult((prev) => ({ ...prev, [installable]: r }));
                        setBusy(null);
                      }}
                    >
                      {t('install')}
                    </Button>
                  )}
                  {installed ? (
                    <span className="inline-flex items-center gap-2 text-label font-bold text-status-ready">
                      <CircleCheck aria-hidden size={20} />
                      {t('installed')}
                    </span>
                  ) : isDemo && pack ? (
                    <Button size="console" variant="secondary" onClick={() => demo.setPack(pack)}>
                      {t('preview')}
                    </Button>
                  ) : !installable ? (
                    <span className="text-caption text-text-tertiary">{t('blankHint')}</span>
                  ) : null}
                </div>
                {res && (
                  <p
                    role="status"
                    className={cn(
                      'text-label font-semibold',
                      res.ok ? 'text-status-ready' : 'text-status-blocked',
                    )}
                  >
                    {res.ok
                      ? `${res.installed ? t('installedCount', { n: res.installed }) : t('alreadyInstalled')}${res.chain ? ` ${t('chainAdded', { name: lt(res.chain, locale) })}` : ''}`
                      : res.error === 'not_allowed'
                        ? t('notAllowed')
                        : t('installError', { n: res.installed })}
                  </p>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}
