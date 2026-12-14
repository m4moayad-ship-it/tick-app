'use client';

import { firstDayItems, type FirstDay, type FirstDayItem, type WorkHours } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  BookOpen,
  CircleCheck,
  CircleDashed,
  ClipboardList,
  Clock,
  EyeOff,
  MapPin,
  Phone,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { FieldShell } from '@/components/field/field-shell';
import { Illustration } from '@/components/illustrations';
import { Button } from '@/components/ui/button';
import { Card, Skeleton, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useDb } from '@/lib/use-db';

type Data = FirstDay & {
  work_hours: WorkHours;
  site: { name: unknown; lat: number | null; lng: number | null };
  supervisors: Array<{ name: unknown; phone: string | null; role: unknown }>;
};

const ICON: Record<FirstDayItem, LucideIcon> = {
  note: BookOpen,
  supervisor: UserRound,
  intro: ClipboardList,
};

/**
 * قائمة أول يوم: تعليمات المالك، مشرفك ومكان عملك وأوقات الدوام، والمهمة التعريفية.
 * كل بند لون + أيقونة + نص؛ تختفي البطاقة من شاشة المهام حين تكتمل أو يخفيها الموظف.
 */
export default function FirstDayPage() {
  const t = useTranslations('firstDay');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const day = useDb<Data>('first-day', (db) => db.rpc('my_first_day') as never);
  const [busy, setBusy] = useState<string | null>(null);
  const dayNames = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    return [0, 1, 2, 3, 4, 5, 6].map((d) => f.format(new Date(Date.UTC(2026, 10, 15 + d))));
  }, [locale]);

  const mark = async (item: 'note' | 'supervisor' | 'dismiss') => {
    setBusy(item);
    const { supabaseBrowser } = await import('@/lib/supabase/client');
    await supabaseBrowser().rpc('first_day_mark', { p_item: item });
    setBusy(null);
    if (item === 'dismiss') return router.replace('/m/tasks');
    day.reload();
  };

  const d = day.data;
  const items = d ? firstDayItems(d) : [];
  const done = items.filter((i) => i.done).length;

  return (
    <FieldShell live title={t('title')} back="/m/tasks">
      {day.loading && !d ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-40" />
        </div>
      ) : !d ? (
        <StateMessage
          illustration={<Illustration name="team" />}
          title={t('emptyTitle')}
          body={t('emptyBody')}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-body-lg text-text-secondary">
            {t('progress', { done, total: items.length })}
          </p>
          <ol className="flex flex-col gap-3">
            {items.map(({ item, done: ok }) => {
              const Icon = ICON[item];
              return (
                <li key={item}>
                  <Card className={cn('flex flex-col gap-3 p-4', ok && 'border-status-ready')}>
                    <div className="flex items-start gap-3">
                      <Icon aria-hidden size={28} className="mt-0.5 shrink-0 text-primary" />
                      <h2 className="flex-1 text-card-title font-semibold">{t(`items.${item}`)}</h2>
                      <span
                        className={cn(
                          'inline-flex shrink-0 items-center gap-1 text-label font-semibold',
                          ok ? 'text-status-ready' : 'text-text-secondary',
                        )}
                      >
                        {ok ? (
                          <CircleCheck aria-hidden size={20} />
                        ) : (
                          <CircleDashed aria-hidden size={20} />
                        )}
                        {ok ? t('done') : t('todo')}
                      </span>
                    </div>

                    {item === 'note' && (
                      <>
                        <p className="whitespace-pre-line text-body">
                          {lt(d.welcome_note as LocalizedText, locale)}
                        </p>
                        {!ok && (
                          <Button
                            size="field"
                            loading={busy === 'note'}
                            onClick={() => mark('note')}
                          >
                            {t('readIt')}
                          </Button>
                        )}
                      </>
                    )}

                    {item === 'supervisor' && (
                      <>
                        {d.supervisors.length === 0 ? (
                          <p className="text-body text-text-secondary">{t('noSupervisor')}</p>
                        ) : (
                          <ul className="flex flex-col gap-2">
                            {d.supervisors.map((s, i) => (
                              <li key={i} className="flex items-center justify-between gap-3">
                                <span className="flex min-w-0 flex-col">
                                  <span className="truncate text-label font-semibold">
                                    {lt(s.name as LocalizedText, locale)}
                                  </span>
                                  <span className="text-caption text-text-secondary">
                                    {lt(s.role as LocalizedText, locale)}
                                  </span>
                                </span>
                                {s.phone && (
                                  <a
                                    href={`tel:${s.phone}`}
                                    className="inline-flex min-h-touch-min items-center gap-2 rounded-xl px-3 text-label font-semibold text-primary hover:bg-primary-subtle"
                                  >
                                    <Phone aria-hidden size={20} />
                                    {t('call')}
                                  </a>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        <p className="inline-flex items-center gap-2 text-label">
                          <MapPin aria-hidden size={20} className="shrink-0 text-text-secondary" />
                          {d.site.lat !== null && d.site.lng !== null ? (
                            <a
                              className="font-semibold text-primary underline"
                              href={`https://www.openstreetmap.org/?mlat=${d.site.lat}&mlon=${d.site.lng}#map=18/${d.site.lat}/${d.site.lng}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {lt(d.site.name as LocalizedText, locale)}
                            </a>
                          ) : (
                            lt(d.site.name as LocalizedText, locale)
                          )}
                        </p>
                        <p className="inline-flex items-center gap-2 text-label" dir="auto">
                          <Clock aria-hidden size={20} className="shrink-0 text-text-secondary" />
                          {t('hours', {
                            days: new Intl.ListFormat(locale, { style: 'narrow' }).format(
                              d.work_hours.days.map((x) => dayNames[x]!),
                            ),
                            start: d.work_hours.start,
                            end: d.work_hours.end,
                          })}
                        </p>
                        {!ok && (
                          <Button
                            size="field"
                            loading={busy === 'supervisor'}
                            onClick={() => mark('supervisor')}
                          >
                            {t('metThem')}
                          </Button>
                        )}
                      </>
                    )}

                    {item === 'intro' && d.intro_task && (
                      <>
                        <p className="text-body text-text-secondary">{t('introBody')}</p>
                        {!ok && (
                          <Link
                            href={`/m/tasks/${d.intro_task.id}`}
                            className="inline-flex min-h-touch-min items-center justify-center gap-2 rounded-xl bg-primary px-5 text-label font-semibold text-on-primary shadow-sm hover:bg-primary-hover"
                          >
                            <ClipboardList aria-hidden size={22} />
                            {t('openTask', { code: d.intro_task.code })}
                          </Link>
                        )}
                      </>
                    )}
                  </Card>
                </li>
              );
            })}
          </ol>
          <Button
            variant="ghost"
            size="field"
            icon={EyeOff}
            loading={busy === 'dismiss'}
            onClick={() => mark('dismiss')}
          >
            {t('hide')}
          </Button>
        </div>
      )}
    </FieldShell>
  );
}
