'use client';

import type { Locale } from '@tick/i18n';
import {
  CircleCheck,
  OctagonX,
  Printer,
  RotateCw,
  Search,
  Share2,
  TriangleAlert,
  Warehouse,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { CATEGORY_ICON } from '@/components/field/task-bits';
import { Illustration } from '@/components/illustrations';
import { Button } from '@/components/ui/button';
import {
  Card,
  InlineAlert,
  SectionTitle,
  Skeleton,
  StateMessage,
  Thumb,
} from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { assetUrl, categoryIcon, useInventory, useUnitLabel } from '@/lib/inventory';
import { usePrecheck } from '@/lib/scheduling';

/** الفحص المسبق لمهام بكرة: قائمة نواقص موحدة لكل صنف، تُطبع أو تُرسل واتساب، بلا حجز */
export function TomorrowList({ site }: { site: string | null }) {
  const t = useTranslations('requests');
  const tr = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const pre = usePrecheck(site);
  const inv = useInventory();
  const unitLabel = useUnitLabel(inv.units.data);
  const itemOf = (id: string | null) => inv.items.data?.find((i) => i.id === id);

  if (pre.error) {
    return (
      <InlineAlert
        tone="danger"
        icon={TriangleAlert}
        title={tr('tasks.loadError')}
        action={
          <Button size="field" variant="secondary" icon={RotateCw} onClick={pre.reload}>
            {tr('common.retry')}
          </Button>
        }
      />
    );
  }
  if (!pre.data || inv.loading) {
    return <Skeleton className="h-64 rounded-xl" />;
  }
  const p = pre.data;
  const short = p.items.filter((i) => Number(i.shortfall) > 0);
  const day = fmt.date(`${p.day}T09:00:00Z`);
  const qty = (n: number, itemId: string) =>
    `${fmt.number(Number(n))} ${unitLabel(itemOf(itemId)?.unit_id)}`;

  const shareText = [
    t('shareTitle', { day }),
    ...(short.length === 0
      ? [t('nothingShort')]
      : short.map((i) =>
          t('shareLine', {
            item: lt((itemOf(i.item_id)?.name ?? { ar: '—', en: '—' }) as LocalizedText, locale),
            short: qty(i.shortfall, i.item_id),
            required: qty(i.required, i.item_id),
            available: qty(i.available, i.item_id),
          }),
        )),
    t('shareTasks', { n: p.tasks, blocked: p.blocked }),
  ].join('\n');

  async function share() {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: t('tomorrowTitle'), text: shareText });
        return;
      } catch {
        // أُغلقت نافذة المشاركة: نرجع لواتساب
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener');
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-card-title font-bold">{t('tomorrowTitle')}</h2>
          <p className="text-label text-text-secondary">
            {day} · {t('tomorrowBody')}
          </p>
          <p className="text-caption text-text-secondary">
            {p.ran_at ? t('ranAt', { time: fmt.time(p.ran_at) }) : t('notRunYet')}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-bg p-2">
            <p className="text-h2 font-bold tabular-nums">{fmt.number(p.tasks)}</p>
            <p className="text-caption text-text-secondary">{t('statTasks')}</p>
          </div>
          <div className={cn('rounded-lg p-2', p.blocked ? 'bg-status-blocked-subtle' : 'bg-bg')}>
            <p
              className={cn(
                'text-h2 font-bold tabular-nums',
                p.blocked > 0 && 'text-status-blocked',
              )}
            >
              {fmt.number(p.blocked)}
            </p>
            <p className="text-caption text-text-secondary">{t('statBlocked')}</p>
          </div>
          <div
            className={cn('rounded-lg p-2', short.length ? 'bg-status-blocked-subtle' : 'bg-bg')}
          >
            <p
              className={cn(
                'text-h2 font-bold tabular-nums',
                short.length > 0 && 'text-status-blocked',
              )}
            >
              {fmt.number(short.length)}
            </p>
            <p className="text-caption text-text-secondary">{t('statShort')}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 print:hidden">
          <Button size="field" variant="secondary" icon={Printer} onClick={() => window.print()}>
            {t('print')}
          </Button>
          <Button size="field" variant="secondary" icon={Share2} onClick={share}>
            {t('whatsapp')}
          </Button>
        </div>
      </Card>

      {p.tasks === 0 ? (
        <StateMessage
          illustration={<Illustration name="ready" />}
          title={t('noTomorrowTasks')}
          body={t('noTomorrowTasksBody')}
        />
      ) : (
        <>
          <section aria-labelledby="short-items" className="flex flex-col gap-2">
            <SectionTitle id="short-items">{t('shoppingList')}</SectionTitle>
            {short.length === 0 ? (
              <InlineAlert tone="success" icon={CircleCheck} title={t('nothingShort')} />
            ) : (
              <ul className="flex flex-col gap-2">
                {short.map((i) => {
                  const item = itemOf(i.item_id);
                  return (
                    <li key={i.item_id}>
                      <Card className="flex items-start gap-3 border-s-4 border-s-status-blocked p-3 print:break-inside-avoid">
                        <Thumb
                          icon={
                            CATEGORY_ICON[
                              categoryIcon(inv.categories.data, item?.category_id ?? null)
                            ]
                          }
                          src={assetUrl(item?.image_path)}
                          size={48}
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <p className="text-body font-bold">
                            {item ? lt(item.name as LocalizedText, locale) : '—'}
                          </p>
                          <p className="text-card-title font-bold tabular-nums text-status-blocked">
                            {t('shortBy', { qty: qty(i.shortfall, i.item_id) })}
                          </p>
                          <p className="text-label tabular-nums text-text-secondary">
                            {t('requiredAvailable', {
                              required: qty(i.required, i.item_id),
                              available: qty(i.available, i.item_id),
                            })}
                          </p>
                          {Number(i.main_available) > 0 && (
                            <p className="flex items-center gap-1.5 text-label font-semibold text-primary">
                              <Warehouse aria-hidden size={16} />
                              {t('mainHas', { qty: qty(i.main_available, i.item_id) })}
                            </p>
                          )}
                        </div>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="tomorrow-tasks" className="flex flex-col gap-2">
            <SectionTitle id="tomorrow-tasks">{t('tomorrowTasks')}</SectionTitle>
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface">
              {p.task_list.map((task) => {
                const Icon =
                  task.state === 'blocked'
                    ? OctagonX
                    : task.state === 'ready'
                      ? CircleCheck
                      : Search;
                return (
                  <li key={task.id} className="flex items-start gap-3 p-3 print:break-inside-avoid">
                    <Icon
                      aria-hidden
                      size={20}
                      className={cn(
                        'mt-0.5 shrink-0',
                        task.state === 'blocked'
                          ? 'text-status-blocked'
                          : task.state === 'ready'
                            ? 'text-status-ready'
                            : 'text-status-checking',
                      )}
                    />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <Link
                        href={`/m/tasks/${task.id}`}
                        className="text-body font-semibold underline-offset-4 hover:underline"
                      >
                        {lt(task.title as LocalizedText, locale)}
                      </Link>
                      <span className="text-label text-text-secondary tabular-nums">
                        {task.code} · {fmt.time(task.due_at)} ·{' '}
                        {tr(
                          `status.${task.state === 'blocked' ? 'blocked' : task.state === 'ready' ? 'ready' : 'checking'}`,
                        )}
                      </span>
                      {task.missing.length > 0 && (
                        <span className="text-label text-status-blocked">
                          {task.missing
                            .map((m) =>
                              m.kind === 'material' && m.item_id
                                ? t('missingItem', {
                                    item: lt(
                                      (itemOf(m.item_id)?.name ?? {
                                        ar: '—',
                                        en: '—',
                                      }) as LocalizedText,
                                      locale,
                                    ),
                                    qty: qty(Number(m.shortage ?? 0), m.item_id),
                                  })
                                : m.kind === 'asset'
                                  ? t('missingAsset', {
                                      kind: tr(
                                        `assetKinds.${(m.asset_kind ?? 'other') as 'other'}`,
                                      ),
                                    })
                                  : m.label
                                    ? lt(m.label as LocalizedText, locale)
                                    : tr(`reasons.${m.reason as 'shortage'}`),
                            )
                            .join(' · ')}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
