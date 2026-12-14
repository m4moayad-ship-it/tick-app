'use client';

import type { Locale } from '@tick/i18n';
import { CircleCheck, Hourglass, LifeBuoy, Send } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, TextArea } from '@/components/ui/forms';
import { Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { useDb } from '@/lib/use-db';

export interface SupportThreadData {
  id: string;
  subject: string;
  status: 'open' | 'in_progress' | 'closed';
  created_at: string;
  company: LocalizedText;
  company_id: string;
  grant_until: string | null;
  messages: Array<{
    id: string;
    body: string;
    from_platform: boolean;
    at: string;
    author: LocalizedText | null;
  }>;
}

export const SUPPORT_STATUS = {
  open: 'bg-badge-new-bg text-badge-new-fg',
  in_progress: 'bg-badge-in-progress-bg text-badge-in-progress-fg',
  closed: 'bg-badge-completed-bg text-badge-completed-fg',
} as const;

export function useSupportThread(id: string | null) {
  return useDb<SupportThreadData>(
    id ? `support-thread:${id}` : null,
    (db) => db.rpc('support_thread', { p_request: id! }) as never,
  );
}

/**
 * محادثة طلب الدعم للطرفين: مدير الشركة ومسؤول المنصة.
 * `side` يحدد أي الرسائل "لي" (تظهر في جهة البداية بلون مختلف).
 */
export function SupportMessages({
  thread,
  side,
  teamLabel,
  youLabel,
  onSend,
  replyLabel,
  sendLabel,
}: {
  thread: SupportThreadData | null;
  side: 'platform' | 'company';
  teamLabel: string;
  youLabel?: string;
  replyLabel: string;
  sendLabel: string;
  onSend: (body: string) => Promise<boolean>;
}) {
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const id = useId();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  if (!thread) return <Skeleton className="h-64" />;
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3" aria-live="polite">
        {thread.messages.map((m) => {
          const mine = (side === 'platform') === m.from_platform;
          return (
            <li
              key={m.id}
              className={cn(
                'flex max-w-prose flex-col gap-1 rounded-xl p-3',
                mine ? 'self-start bg-primary-subtle' : 'self-end bg-bg',
              )}
            >
              <span className="text-caption font-semibold text-text-secondary">
                {mine && side === 'platform'
                  ? youLabel
                  : m.from_platform
                    ? teamLabel
                    : m.author
                      ? lt(m.author, locale)
                      : ''}
                {' · '}
                <span className="tabular-nums">
                  {fmt.date(m.at)} {fmt.time(m.at)}
                </span>
              </span>
              <p className="whitespace-pre-wrap text-body">{m.body}</p>
            </li>
          );
        })}
      </ol>
      <form
        className="flex flex-col gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!body.trim()) return;
          setBusy(true);
          const ok = await onSend(body.trim());
          setBusy(false);
          if (ok) setBody('');
        }}
      >
        <Field htmlFor={id} label={replyLabel}>
          <TextArea
            id={id}
            rows={3}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </Field>
        <Button
          type="submit"
          size="console"
          icon={Send}
          loading={busy}
          disabled={!body.trim()}
          className="self-start"
        >
          {sendLabel}
        </Button>
      </form>
    </div>
  );
}

const STATUS_ICON = { open: LifeBuoy, in_progress: Hourglass, closed: CircleCheck } as const;

export function SupportStatus({
  status,
  label,
}: {
  status: SupportThreadData['status'];
  label: string;
}) {
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={cn(
        'inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-caption font-semibold',
        SUPPORT_STATUS[status],
      )}
    >
      <Icon aria-hidden size={16} />
      {label}
    </span>
  );
}
