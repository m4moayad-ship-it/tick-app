'use client';

import type { Locale } from '@tick/i18n';
import type { ChainStageState } from '@tick/domain';
import {
  AlarmClock,
  CheckCheck,
  ChevronRight,
  CircleDashed,
  CircleDot,
  Hourglass,
  OctagonX,
  Play,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef } from 'react';
import { useSession } from '@/components/session-provider';
import { Card } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

export interface ChainStage {
  id: string;
  position: number;
  template_id: string;
  name: LocalizedText;
  total: number;
  done: number;
  active: number;
  blocked: number;
  late: number;
  state: ChainStageState;
  reason: string | null;
  first_due: string | null;
  finished_at: string | null;
}
export interface ChainToday {
  id: string;
  name: LocalizedText;
  site_id: string | null;
  day: string;
  reached: number | null;
  stages: ChainStage[];
}

/** الحالة دائماً لون + أيقونة + نص. الأصناف كاملة ليلتقطها Tailwind. */
const STAGE_STYLE: Record<ChainStageState, { icon: LucideIcon; className: string }> = {
  none: { icon: CircleDashed, className: 'bg-badge-cancelled-bg text-badge-cancelled-fg' },
  done: { icon: CheckCheck, className: 'bg-badge-completed-bg text-badge-completed-fg' },
  blocked: { icon: OctagonX, className: 'bg-badge-blocked-bg text-badge-blocked-fg' },
  late: { icon: AlarmClock, className: 'bg-badge-late-bg text-badge-late-fg' },
  active: { icon: Play, className: 'bg-badge-in-progress-bg text-badge-in-progress-fg' },
  waiting: { icon: Hourglass, className: 'bg-badge-checking-bg text-badge-checking-fg' },
  pending: {
    icon: CircleDot,
    className: 'bg-badge-new-bg text-badge-new-fg ring-1 ring-inset ring-status-new',
  },
};

const CHAIN_REASONS = ['waiting_previous', 'overdue', 'flagged', 'blocked'];

/** سلسلة اليوم من القاعدة (public.chain_today)، وتتحدث مع كل تغيير في المهام. */
export function useChainToday(site?: string | null) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const chains = useDb<ChainToday[]>(
    co && `chain-today:${co}:${site ?? 'all'}`,
    (db) => db.rpc('chain_today', { p_site: site ?? undefined }) as never,
  );
  const reload = useRef(chains.reload);
  useEffect(() => {
    reload.current = chains.reload;
  });
  const uid = useId();
  useEffect(() => {
    if (!co) return;
    const db = supabaseBrowser();
    const channel = db
      .channel(`chain:${co}:${uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks', filter: `company_id=eq.${co}` },
        () => reload.current(),
      )
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [co, uid]);
  return chains;
}

function useReasonText() {
  const t = useTranslations();
  return (reason: string | null) => {
    if (!reason) return null;
    if (CHAIN_REASONS.includes(reason)) return t(`chain.reason.${reason}` as never);
    if (t.has(`reasons.${reason}` as never)) {
      return t(`reasons.${reason}` as never, { qty: '' } as never).trim();
    }
    return t('chain.reason.blocked');
  };
}

/** شريط السلسلة: المراحل بالترتيب، أين وصلت، وسبب أي توقف أو تأخير. */
export function ChainStrip({ chain, compact }: { chain: ChainToday; compact?: boolean }) {
  const t = useTranslations('chain');
  const locale = useLocale() as Locale;
  const reasonText = useReasonText();
  const titleId = useId();
  const reached = chain.reached === null ? null : chain.stages[chain.reached];
  const idle = chain.stages.every((s) => s.state === 'none');

  return (
    <Card as="section" aria-labelledby={titleId} className="flex flex-col gap-3 p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={titleId} className="flex items-center gap-2 text-card-title font-bold">
          <Workflow aria-hidden size={22} className="shrink-0 text-primary" />
          {lt(chain.name, locale)}
        </h2>
        <p className="text-label text-text-secondary">
          {idle
            ? t('idle')
            : reached
              ? t('reached', { stage: lt(reached.name, locale) })
              : t('finished')}
        </p>
      </header>
      <ol className="-mx-1 flex snap-x gap-1 overflow-x-auto px-1 pb-1">
        {chain.stages.map((s, i) => {
          const { icon: Icon, className } = STAGE_STYLE[s.state];
          const why = reasonText(s.reason);
          const current = chain.reached === i;
          return (
            <li key={s.id} className="flex shrink-0 snap-start items-stretch gap-1">
              <div
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'flex flex-col gap-2 rounded-lg border p-3',
                  compact ? 'w-40' : 'w-52',
                  current ? 'border-primary' : 'border-border',
                )}
              >
                <span className="text-caption text-text-tertiary">
                  {t('stageOf', { n: i + 1, total: chain.stages.length })}
                </span>
                <span className="line-clamp-2 text-label font-semibold">{lt(s.name, locale)}</span>
                <span
                  className={cn(
                    'inline-flex min-h-8 items-center gap-1.5 self-start rounded-full px-2.5 py-0.5 text-caption font-semibold',
                    className,
                  )}
                >
                  <Icon aria-hidden size={16} strokeWidth={2.5} />
                  {t(`state.${s.state}`)}
                </span>
                {s.total > 0 && (
                  <span className="text-caption tabular-nums text-text-secondary">
                    {t('count', { done: s.done, total: s.total })}
                  </span>
                )}
                {why && (
                  <span className="text-caption text-text-secondary">
                    {t('because', { reason: why })}
                  </span>
                )}
              </div>
              {i < chain.stages.length - 1 && (
                <ChevronRight
                  aria-hidden
                  size={20}
                  className="shrink-0 self-center text-text-tertiary rtl:-scale-x-100"
                />
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/** كل سلاسل اليوم (لا شيء إن لم تُعرّف سلسلة): للوحة المدير وشاشة الموظف. */
export function ChainsToday({ site, compact }: { site?: string | null; compact?: boolean }) {
  const chains = useChainToday(site);
  if (!chains.data || chains.data.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {chains.data.map((c) => (
        <ChainStrip key={c.id} chain={c} compact={compact} />
      ))}
    </div>
  );
}
