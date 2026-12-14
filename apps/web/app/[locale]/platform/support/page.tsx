'use client';

import type { Locale } from '@tick/i18n';
import { Building2, CircleCheck, Hourglass, KeyRound, RotateCcw } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { Illustration } from '@/components/illustrations';
import { SupportMessages, SupportStatus, useSupportThread } from '@/components/support-thread';
import { Button } from '@/components/ui/button';
import { ChipGroup } from '@/components/ui/forms';
import { Card, Skeleton, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

interface Request {
  id: string;
  company_id: string;
  company: LocalizedText;
  subject: string;
  status: 'open' | 'in_progress' | 'closed';
  created_at: string;
  updated_at: string;
  messages: number;
  last_from_platform: boolean | null;
  grant_until: string | null;
}

/** صندوق طلبات الدعم: حالة (مفتوح، قيد العمل، مغلق) ومحادثة، والإذن الممنوح من الطلب. */
export default function PlatformSupportPage() {
  const t = useTranslations('platform.support');
  const tp = useTranslations('platform');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [active, setActive] = useState<string | null>(null);
  const list = useDb<Request[]>(
    'platform-support',
    (db) => db.rpc('platform_support_list') as never,
  );
  const thread = useSupportThread(active);
  const rows = (list.data ?? []).filter((r) => filter === 'all' || r.status !== 'closed');
  const current = list.data?.find((r) => r.id === active) ?? null;

  const setStatus = async (status: Request['status']) => {
    if (!active) return;
    await supabaseBrowser().rpc('platform_support_status', { p_request: active, p_status: status });
    list.reload();
    thread.reload();
  };

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <ChipGroup
        label={t('filters.label')}
        value={[filter]}
        onChange={(v) => setFilter((v[0] as 'open' | 'all') ?? 'open')}
        options={[
          { value: 'open', label: t('filters.open') },
          { value: 'all', label: t('filters.all') },
        ]}
      />
      {!list.data ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : rows.length === 0 ? (
        <StateMessage illustration={<Illustration name="team" />} title={t('empty')} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <ul className="flex flex-col gap-2 lg:col-span-2">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  aria-pressed={active === r.id}
                  onClick={() => setActive(r.id)}
                  className={cn(
                    'flex w-full flex-col gap-2 rounded-lg border bg-surface p-3 text-start transition-colors duration-fast',
                    active === r.id ? 'border-primary' : 'border-border hover:border-border-input',
                  )}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{r.subject}</span>
                    <SupportStatus status={r.status} label={t(`status.${r.status}`)} />
                  </span>
                  <span className="text-caption text-text-secondary">
                    {lt(r.company, locale)} · {t('messages', { count: r.messages })} ·{' '}
                    {fmt.date(r.updated_at)} {fmt.time(r.updated_at)}
                  </span>
                  {r.status !== 'closed' && r.last_from_platform === false && (
                    <span className="text-caption font-bold text-status-checking">
                      {t('waiting')}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <Card className="flex flex-col gap-4 p-4 lg:col-span-3">
            {!active || !current ? (
              <p className="text-body text-text-secondary">{t('pick')}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="flex-1 text-h2 font-bold">{current.subject}</h2>
                  <SupportStatus status={current.status} label={t(`status.${current.status}`)} />
                </div>
                <div className="flex flex-wrap items-center gap-3 text-label">
                  <Link
                    href={`/platform/companies/${current.company_id}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-primary"
                  >
                    <Building2 aria-hidden size={18} />
                    {t('openCompany')}
                  </Link>
                  {current.grant_until && (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-status-ready">
                      <KeyRound aria-hidden size={18} />
                      {t('grantUntil', {
                        date: fmt.date(current.grant_until),
                        time: fmt.time(current.grant_until),
                      })}
                    </span>
                  )}
                </div>
                <SupportMessages
                  thread={thread.data}
                  side="platform"
                  teamLabel={tp('title')}
                  youLabel={t('you')}
                  replyLabel={t('reply')}
                  sendLabel={t('send')}
                  onSend={async (body) => {
                    const { error } = await supabaseBrowser().rpc('platform_support_reply', {
                      p_request: active,
                      p_body: body,
                    });
                    thread.reload();
                    list.reload();
                    return !error;
                  }}
                />
                <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                  {current.status === 'open' && (
                    <Button
                      size="compact"
                      variant="secondary"
                      icon={Hourglass}
                      onClick={() => setStatus('in_progress')}
                    >
                      {t('markProgress')}
                    </Button>
                  )}
                  {current.status !== 'closed' ? (
                    <Button
                      size="compact"
                      variant="secondary"
                      icon={CircleCheck}
                      onClick={() => setStatus('closed')}
                    >
                      {t('close')}
                    </Button>
                  ) : (
                    <Button
                      size="compact"
                      variant="secondary"
                      icon={RotateCcw}
                      onClick={() => setStatus('open')}
                    >
                      {t('reopen')}
                    </Button>
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
