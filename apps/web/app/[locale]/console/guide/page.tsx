'use client';

import {
  ChevronLeft,
  CircleCheck,
  CircleDashed,
  ClipboardPlus,
  type LucideIcon,
  MapPin,
  PackageOpen,
  ScanLine,
  UserPlus,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/console/console-shell';
import { useSession } from '@/components/session-provider';
import { Card, Skeleton } from '@/components/ui/primitives';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useDb } from '@/lib/use-db';

type StepKey = 'site' | 'team' | 'pack' | 'attendance' | 'task';

const STEPS: Array<{ key: StepKey; icon: LucideIcon; href: string }> = [
  { key: 'site', icon: MapPin, href: '/console/site' },
  { key: 'team', icon: UserPlus, href: '/console/people' },
  { key: 'pack', icon: PackageOpen, href: '/console/packs' },
  { key: 'attendance', icon: ScanLine, href: '/console/company' },
  { key: 'task', icon: ClipboardPlus, href: '/console/tasks' },
];

/**
 * دليل البداية لمدير الشركة: خمس خطوات بزر لكل خطوة، و"تمت" محسوبة من بيانات الشركة نفسها
 * (عبر RLS بجلسة المدير): موقع له حدود أو نقطة، أكثر من عضو أو دعوة، قالب، طريقة حضور أو تسجيل، مهمة.
 */
export default function ConsoleGuidePage() {
  const t = useTranslations('console.guide');
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const state = useDb<Record<StepKey, boolean>>(co && `console-guide:${co}`, async (db) => {
    const count = async (q: PromiseLike<{ count: number | null }>) => ((await q).count ?? 0) > 0;
    const head = { count: 'exact' as const, head: true };
    const [site, members, invites, templates, attendance, settings, tasks] = await Promise.all([
      count(
        db
          .from('sites')
          .select('id', head)
          .eq('company_id', co!)
          .or('boundary.not.is.null,lat.not.is.null'),
      ),
      db.from('memberships').select('id', head).eq('company_id', co!).eq('active', true),
      count(db.from('invites').select('id', head).eq('company_id', co!)),
      count(db.from('templates').select('id', head).eq('company_id', co!).eq('active', true)),
      count(db.from('attendance').select('id', head).eq('company_id', co!)),
      db.from('company_settings').select('attendance').eq('company_id', co!).maybeSingle(),
      count(db.from('tasks').select('id', head).eq('company_id', co!)),
    ]);
    const methods = (settings.data?.attendance as { methods?: unknown } | null)?.methods;
    return {
      data: {
        site,
        team: (members.count ?? 0) > 1 || invites,
        pack: templates,
        attendance: attendance || methods !== undefined,
        task: tasks,
      },
      error: null,
    } as never;
  });
  const s = state.data;
  const done = s ? STEPS.filter((x) => s[x.key]).length : 0;

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      {!s ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : (
        <>
          <p
            role="status"
            className={cn(
              'text-label font-semibold',
              done === STEPS.length ? 'text-status-ready' : 'text-text-secondary',
            )}
          >
            {done === STEPS.length ? t('allDone') : t('progress', { done, total: STEPS.length })}
          </p>
          <ol className="flex flex-col gap-3" data-testid="guide-steps">
            {STEPS.map(({ key, icon: Icon, href }, i) => {
              const ok = s[key];
              return (
                <li key={key}>
                  <Card className="flex flex-wrap items-center gap-4 p-4" data-step={key}>
                    <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary">
                      <Icon aria-hidden size={24} />
                    </span>
                    <span className="flex min-w-60 flex-1 flex-col gap-1">
                      <span className="text-card-title font-bold">
                        {i + 1}. {t(`steps.${key}.title`)}
                      </span>
                      <span className="text-body text-text-secondary">
                        {t(`steps.${key}.body`)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-caption font-bold',
                        ok
                          ? 'bg-badge-ready-bg text-badge-ready-fg'
                          : 'bg-badge-cancelled-bg text-badge-cancelled-fg',
                      )}
                    >
                      {ok ? (
                        <CircleCheck aria-hidden size={16} />
                      ) : (
                        <CircleDashed aria-hidden size={16} />
                      )}
                      {ok ? t('done') : t('todo')}
                    </span>
                    <Link
                      href={href}
                      className="inline-flex min-h-touch-console items-center gap-1 rounded-lg bg-primary px-4 text-label font-semibold text-on-primary hover:bg-primary-hover"
                    >
                      {t('open')}
                      <ChevronLeft aria-hidden size={18} className="ltr:-scale-x-100" />
                    </Link>
                  </Card>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </>
  );
}
