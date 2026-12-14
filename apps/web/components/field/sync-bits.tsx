'use client';

import {
  CloudCheck,
  CloudOff,
  CloudUpload,
  RotateCw,
  Send,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Illustration } from '@/components/illustrations';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { InlineAlert, StateMessage } from '@/components/ui/primitives';
import { useOnline } from '@/components/use-online';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import type { OutboxOp } from '@/lib/offline/db';
import { discardOp, requestSync, retryOp, useOutbox } from '@/lib/offline/outbox';
import { TASK_ERRORS } from '@/lib/task-errors';

/** الصندوق الصادر لصاحب الجلسة */
export function useMyOutbox(): OutboxOp[] {
  const { session } = useSession();
  return useOutbox(session?.profile.id);
}

function useOpText() {
  const t = useTranslations('sync');
  const tr = useTranslations('run.errors');
  return {
    label: (op: OutboxOp) =>
      `${t(`ops.${op.op}`, { position: (op.scope.position ?? 0) + 1 })}${op.scope.title ? ` · ${op.scope.title}` : ''}`,
    reason: (op: OutboxOp) => {
      const code =
        (TASK_ERRORS as readonly string[]).includes(op.error ?? '') || op.error === 'not_allowed'
          ? op.error!
          : 'failed';
      return tr(code as 'failed');
    },
  };
}

function OpActions({ op }: { op: OutboxOp }) {
  const t = useTranslations('sync');
  return (
    <span className="flex gap-2">
      <Button size="compact" variant="secondary" icon={RotateCw} onClick={() => void retryOp(op)}>
        {t('retry')}
      </Button>
      <Button size="compact" variant="ghost" icon={Trash2} onClick={() => void discardOp(op)}>
        {t('discard')}
      </Button>
    </span>
  );
}

/**
 * ما رفضه الخادم من عمليات هذه الشاشة، بسببه (الخادم هو المرجع — ARCHITECTURE §7):
 * يعالج الشخص السبب ثم يعيد الإرسال، أو يتجاهلها.
 */
export function RejectedOps({ match }: { match: (op: OutboxOp) => boolean }) {
  const t = useTranslations('sync');
  const text = useOpText();
  const rejected = useMyOutbox().filter((o) => o.status === 'rejected' && match(o));
  if (!rejected.length) return null;
  return (
    <InlineAlert
      tone="danger"
      icon={TriangleAlert}
      title={t('rejectedTitle', { count: rejected.length })}
    >
      <ul className="mt-2 flex flex-col gap-3">
        {rejected.map((op) => (
          <li key={op.key} className="flex flex-col gap-1.5">
            <span className="font-semibold">{text.label(op)}</span>
            <span>{text.reason(op)}</span>
            <OpActions op={op} />
          </li>
        ))}
      </ul>
    </InlineAlert>
  );
}

/** شارة "بانتظار المزامنة" بجانب ما سُجّل بلا اتصال */
export function PendingBadge({ className }: { className?: string }) {
  const t = useTranslations('sync');
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-caption font-semibold text-offline-icon',
        className,
      )}
    >
      <CloudUpload aria-hidden size={16} />
      {t('waiting')}
    </span>
  );
}

/** تنبيه أعلى الشاشة بلا اتصال: العمل يستمر ويُحفظ في الجهاز */
export function OfflineNote({ stale }: { stale?: boolean }) {
  const t = useTranslations('sync');
  const online = useOnline();
  if (online && !stale) return null;
  return (
    <InlineAlert tone="warning" icon={CloudOff} title={online ? t('stale') : t('workingOffline')}>
      {online ? null : t('workingOfflineBody')}
    </InlineAlert>
  );
}

/** مؤشر المزامنة ظاهر دائماً (البرومبت §9): يفتح قائمة ما ينتظر وما رُفض */
export function SyncIndicator() {
  const t = useTranslations('sync');
  const online = useOnline();
  const ops = useMyOutbox();
  const [open, setOpen] = useState(false);
  const pending = ops.filter((o) => o.status === 'pending').length;
  const rejected = ops.filter((o) => o.status === 'rejected').length;
  const clean = online && pending === 0 && rejected === 0;
  const Icon = rejected ? TriangleAlert : !online ? CloudOff : pending ? CloudUpload : CloudCheck;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex min-h-touch-min items-center gap-1.5 rounded-full px-2.5 py-1 text-caption font-semibold',
          clean
            ? 'text-text-secondary'
            : rejected
              ? 'bg-status-blocked-subtle text-status-blocked'
              : 'bg-offline-bg text-offline-text',
        )}
      >
        <Icon
          aria-hidden
          size={18}
          className={clean || rejected ? undefined : 'text-offline-icon'}
        />
        {rejected
          ? t('rejected', { count: rejected })
          : !online
            ? pending
              ? t('offlinePending', { count: pending })
              : t('offline')
            : pending
              ? t('pending', { count: pending })
              : t('synced')}
      </button>
      {open && <SyncSheet ops={ops} onClose={() => setOpen(false)} />}
    </>
  );
}

function SyncSheet({ ops, onClose }: { ops: OutboxOp[]; onClose: () => void }) {
  const t = useTranslations('sync');
  const fmt = useFmt();
  const text = useOpText();
  const online = useOnline();
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const pending = ops.filter((o) => o.status === 'pending');
  const rejected = ops.filter((o) => o.status === 'rejected');
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('title')}
      closeLabel={t('close')}
      footer={
        pending.length > 0 && (
          <Button
            size="field"
            fullWidth
            icon={Send}
            loading={busy}
            disabled={!online}
            disabledReason={t('offline')}
            onClick={async () => {
              if (!session) return;
              setBusy(true);
              await requestSync(session.profile.id);
              setBusy(false);
            }}
          >
            {t('sendNow')}
          </Button>
        )
      }
    >
      {ops.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="ready" />}
          title={t('empty')}
          body={t('emptyBody')}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {rejected.length > 0 && (
            <section aria-labelledby="sync-rejected" className="flex flex-col gap-2">
              <h3 id="sync-rejected" className="text-label font-bold text-status-blocked">
                {t('rejectedSection')}
              </h3>
              <p className="text-caption text-text-secondary">{t('rejectedHint')}</p>
              <ul className="flex flex-col divide-y divide-border">
                {rejected.map((op) => (
                  <li key={op.key} className="flex flex-col gap-1.5 py-3">
                    <span className="text-body font-semibold">{text.label(op)}</span>
                    <span className="inline-flex items-center gap-1.5 text-label text-status-blocked">
                      <TriangleAlert aria-hidden size={16} />
                      {text.reason(op)}
                    </span>
                    <OpActions op={op} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {pending.length > 0 && (
            <section aria-labelledby="sync-pending" className="flex flex-col gap-2">
              <h3 id="sync-pending" className="text-label font-bold text-text-secondary">
                {t('pendingSection')}
              </h3>
              <ul className="flex flex-col divide-y divide-border">
                {pending.map((op) => (
                  <li key={op.key} className="flex items-center gap-3 py-3">
                    <CloudUpload aria-hidden size={20} className="shrink-0 text-offline-icon" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-body font-semibold">{text.label(op)}</span>
                      <span className="text-caption text-text-secondary">
                        {t('at', { time: `${fmt.date(op.clientAt)} ${fmt.time(op.clientAt)}` })}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
}
