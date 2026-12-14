'use client';

import { fefoOrder } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { CheckCheck, CircleAlert, PackageCheck, ShoppingCart } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { NotificationBell } from '@/components/notification-bell';
import { FieldShell, SyncIndicator } from '@/components/field/field-shell';
import { TomorrowList } from '@/components/field/tomorrow-list';
import { CATEGORY_ICON } from '@/components/field/task-bits';
import { Illustration } from '@/components/illustrations';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { HoldButton } from '@/components/ui/hold-button';
import { Card, Skeleton, StateMessage, Thumb } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import {
  assetUrl,
  categoryIcon,
  inventoryError,
  operationKey,
  riyadhDay,
  useInventory,
  useUnitLabel,
  type InventoryError,
  type ItemRow,
} from '@/lib/inventory';
import { supabaseBrowser } from '@/lib/supabase/client';
import { rpc, useTableRealtime } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Request = Tables<'shortage_requests'> & {
  tasks: Pick<Tables<'tasks'>, 'id' | 'code' | 'title' | 'due_at' | 'site_id'>;
};

/** المستودع — الطلبات (البرومبت §10.7.11) من القاعدة: مرتبة بوقت الحاجة، والصرف بالأقرب انتهاءً يعيد فحص المهمة فوراً. */
export default function RequestsPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const now = useNow();
  const fmt = useFmt();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const inv = useInventory();
  const unitLabel = useUnitLabel(inv.units.data);
  const requests = useDb<Request[]>(
    co && `shortages:${co}`,
    (db) =>
      db
        .from('shortage_requests')
        .select('*, tasks(id, code, title, due_at, site_id)')
        .eq('company_id', co!)
        .neq('status', 'resolved') as never,
  );
  useTableRealtime('shortage_requests', co, () => {
    requests.reload();
    inv.reload();
  });
  const [issuing, setIssuing] = useState<Request | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<'now' | 'tomorrow'>('now');

  const open = [...(requests.data ?? [])].sort((a, b) =>
    a.tasks.due_at.localeCompare(b.tasks.due_at),
  );
  const itemOf = (id: string) => inv.items.data?.find((i) => i.id === id);

  return (
    <FieldShell
      live
      hero={
        <header className="flex items-center justify-between pt-2">
          <h1 className="text-h1 font-bold">{t('nav.requests')}</h1>
          <span className="flex items-center gap-1">
            <SyncIndicator />
            <NotificationBell surface="field" />
          </span>
        </header>
      }
    >
      <div
        role="tablist"
        aria-label={t('nav.requests')}
        className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1 print:hidden"
      >
        {(['now', 'tomorrow'] as const).map((x) => (
          <button
            key={x}
            type="button"
            role="tab"
            aria-selected={tab === x}
            onClick={() => setTab(x)}
            className={cn(
              'min-h-touch-min rounded-lg text-label font-bold',
              tab === x ? 'bg-primary text-on-primary' : 'text-text-secondary',
            )}
          >
            {x === 'now'
              ? `${t('requests.tabNow')}${open.length ? ` (${fmt.number(open.length)})` : ''}`
              : t('requests.tabTomorrow')}
          </button>
        ))}
      </div>
      {tab === 'tomorrow' ? (
        <TomorrowList site={session?.claims.site_id ?? null} />
      ) : !requests.data || inv.loading ? (
        <div className="flex flex-col gap-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-48 rounded-xl" />
          ))}
        </div>
      ) : open.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="empty-requests" />}
          title={t('requests.empty')}
          body={t('requests.emptyBody')}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {open.map((s) => {
            const item = itemOf(s.item_id);
            const due = fmt.due(s.tasks.due_at, now);
            return (
              <li key={s.id}>
                <Card
                  className={cn(
                    'flex flex-col gap-4 border-s-4 p-4',
                    s.status === 'ordered' ? 'border-s-status-checking' : 'border-s-status-blocked',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <Thumb
                      icon={
                        CATEGORY_ICON[categoryIcon(inv.categories.data, item?.category_id ?? null)]
                      }
                      src={assetUrl(item?.image_path)}
                      size={56}
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <h2 className="text-card-title font-bold">
                        {item ? lt(item.name as LocalizedText, locale) : '—'}
                      </h2>
                      <p className="text-h2 font-bold tabular-nums text-status-blocked">
                        {t('requests.shortBy', {
                          qty: `${fmt.number(Number(s.qty))} ${unitLabel(item?.unit_id)}`,
                        })}
                      </p>
                      <p className="text-label text-text-secondary">
                        <Link
                          href={`/m/tasks/${s.tasks.id}`}
                          className="font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          {s.tasks.code}
                        </Link>{' '}
                        · {lt(s.tasks.title as LocalizedText, locale)}
                      </p>
                      <p
                        className={cn(
                          'text-label font-semibold tabular-nums',
                          due.late ? 'text-status-late' : 'text-text',
                        )}
                      >
                        {t('requests.neededAt', { time: fmt.time(s.tasks.due_at) })} · {due.text}
                      </p>
                      <p className="text-caption text-text-secondary">
                        {t('requests.raised', { time: fmt.ago(s.created_at, now) })}
                      </p>
                    </div>
                  </div>
                  {s.status === 'ordered' && (
                    <p className="text-label font-semibold text-status-checking">
                      {t('requests.orderedNote')}
                    </p>
                  )}
                  {inv.can?.issue && (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        size="field"
                        icon={PackageCheck}
                        onClick={() => setIssuing(s)}
                        className="col-span-2"
                      >
                        {t('requests.issue')}
                      </Button>
                      <Button
                        size="field"
                        variant="secondary"
                        icon={ShoppingCart}
                        loading={busy === `${s.id}:ordered`}
                        disabled={s.status === 'ordered'}
                        onClick={async () => {
                          setBusy(`${s.id}:ordered`);
                          await rpc('shortage_update', { p_request: s.id, p_status: 'ordered' });
                          setBusy(null);
                          requests.reload();
                        }}
                      >
                        {t('requests.ordered')}
                      </Button>
                      <Button
                        size="field"
                        variant="ghost"
                        icon={CheckCheck}
                        loading={busy === `${s.id}:resolved`}
                        onClick={async () => {
                          setBusy(`${s.id}:resolved`);
                          await rpc('shortage_update', { p_request: s.id, p_status: 'resolved' });
                          setBusy(null);
                          requests.reload();
                        }}
                      >
                        {t('requests.resolved')}
                      </Button>
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={issuing !== null}
        onClose={() => setIssuing(null)}
        variant="sheet"
        title={t('requests.issueTitle')}
        closeLabel={t('common.close')}
      >
        {issuing && itemOf(issuing.item_id) && (
          <IssueSheet
            key={issuing.id}
            request={issuing}
            item={itemOf(issuing.item_id)!}
            warehouses={inv.warehouses.data ?? []}
            unit={unitLabel(itemOf(issuing.item_id)!.unit_id)}
            onDone={() => {
              setIssuing(null);
              requests.reload();
              inv.reload();
            }}
          />
        )}
      </Dialog>
    </FieldShell>
  );
}

/** صرف للنقص: من مستودع آخر إلى مخزن الموقع، بالأقرب انتهاءً، والمهمة تعيد فحصها نفسها فوراً. */
function IssueSheet({
  request,
  item,
  warehouses,
  unit,
  onDone,
}: {
  request: Request;
  item: ItemRow;
  warehouses: Tables<'warehouses'>[];
  unit: string;
  onDone: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const today = riyadhDay(now);
  const target = warehouses.find(
    (w) => w.site_id === request.site_id && w.feeds_readiness && w.active,
  );
  // المصادر: كل مستودع آخر فيه رصيد صالح، وأقرب دفعة انتهاءً لكل واحد
  const sources = warehouses
    .filter((w) => w.active && w.id !== target?.id)
    .map((w) => {
      const batches = fefoOrder(
        item.batches
          .filter((b) => b.warehouse_id === w.id)
          .map((b) => ({
            id: b.id,
            qty: Number(b.qty_on_hand),
            expiresOn: b.expires_on,
            receivedAt: b.received_at,
            location: b.location,
          })),
        today,
      );
      return { w, first: batches[0], total: batches.reduce((n, b) => n + b.qty, 0) };
    })
    .filter((x) => x.total > 0)
    .sort((a, b) => (a.first?.expiresOn ?? '9999').localeCompare(b.first?.expiresOn ?? '9999'));
  const [from, setFrom] = useState(sources[0]?.w.id ?? '');
  const [key] = useState(operationKey);
  const [error, setError] = useState<InventoryError | null>(null);
  const [busy, setBusy] = useState(false);
  const source = sources.find((x) => x.w.id === from);
  const qty = Math.min(Number(request.qty), source?.total ?? 0);

  if (!target)
    return <p className="text-body text-status-blocked">{t('requests.noTargetStore')}</p>;
  if (!sources.length)
    return <p className="text-body text-text-secondary">{t('requests.noSource')}</p>;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-body">
        {lt(item.name as LocalizedText, locale)} ·{' '}
        <strong className="tabular-nums">
          {fmt.number(Number(request.qty))} {unit}
        </strong>{' '}
        → {lt(target.name as LocalizedText, locale)}
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-label font-semibold">{t('requests.chooseSource')}</legend>
        {sources.map((x, i) => (
          <label
            key={x.w.id}
            className={cn(
              'flex min-h-touch-primary cursor-pointer items-center gap-3 rounded-xl border-2 p-3',
              from === x.w.id ? 'border-primary bg-primary-subtle' : 'border-border',
            )}
          >
            <input
              type="radio"
              name="source"
              checked={from === x.w.id}
              onChange={() => setFrom(x.w.id)}
              className="size-6 accent-primary"
            />
            <span className="flex flex-1 flex-col">
              <span className="text-body font-semibold">
                {lt(x.w.name as LocalizedText, locale)}
                {x.first?.location && ` · ${(x.first as { location?: string | null }).location}`}
              </span>
              <span className="text-caption text-text-secondary">
                {x.first?.expiresOn
                  ? t('requests.expires', { date: fmt.date(`${x.first.expiresOn}T12:00:00Z`) })
                  : t('requests.noExpiry')}{' '}
                · {fmt.number(x.total)} {unit}
              </span>
            </span>
            {i === 0 && (
              <span className="rounded-full bg-primary px-2.5 py-1 text-caption font-bold text-on-primary">
                {t('requests.fefo')}
              </span>
            )}
          </label>
        ))}
      </fieldset>
      {qty < Number(request.qty) && (
        <p className="inline-flex items-center gap-2 text-label font-semibold text-status-checking">
          <CircleAlert aria-hidden size={18} />
          {t('requests.partial', { qty: `${fmt.number(qty)} ${unit}` })}
        </p>
      )}
      {error && (
        <p role="alert" className="text-label font-semibold text-status-blocked">
          {t(`inventory.errors.${error}`)}
        </p>
      )}
      <HoldButton
        label={busy ? t('receive.saving') : t('requests.holdToIssue')}
        icon={PackageCheck}
        disabled={!from || qty <= 0 || busy}
        onConfirm={async () => {
          setBusy(true);
          setError(null);
          const { error: e } = await supabaseBrowser().rpc('inv_transfer', {
            p_item: item.id,
            p_from: from,
            p_to: target.id,
            p_qty: qty,
            p_key: key,
          });
          setBusy(false);
          if (e) return setError(inventoryError(e));
          onDone();
        }}
        confirm={{
          title: t('requests.issueTitle'),
          confirmLabel: t('requests.issue'),
          cancelLabel: t('common.cancel'),
          closeLabel: t('common.close'),
        }}
      />
    </div>
  );
}
