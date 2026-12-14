'use client';

import { GROUP_OF } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import { Camera, CheckCircle2, Circle, ShieldAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { RequirementRow, useRingLabel } from '@/components/field/task-bits';
import { StatusBadge } from '@/components/status-badge';
import { badgeFor } from '@/components/status';
import { InlineAlert, KeyValue } from '@/components/ui/primitives';
import { ReadinessRing } from '@/components/ui/readiness-ring';
import { personOf, readinessOf, templateOf, useCompany } from '@/demo/store';
import { lt, type Task } from '@/demo/types';
import { useFmt, useNow } from '@/lib/format';
import { SidePanel } from './side-panel';

/** لوح المهمة بتبويبات: نظرة، الجاهزية، الخطوات والصور، المحادثة، الخط الزمني (البرومبت §10.8.2). */
export function TaskPanel({ task, onClose }: { task: Task | undefined; onClose: () => void }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const co = useCompany();
  const now = useNow();
  const fmt = useFmt();
  const ringLabel = useRingLabel();
  if (!task) return null;
  const tpl = templateOf(co, task);
  const r = readinessOf(co, task, now);
  const who = personOf(co, task.assigneeId);
  const messages = co.messages.filter((m) => m.conversationId === task.conversationId);
  const active = ['new', 'checking', 'blocked', 'ready'].includes(task.status);

  const timeline = [
    { at: task.dueAt, label: t('console.panel.due') },
    task.startedAt && { at: task.startedAt, label: t('console.panel.started') },
    task.override && { at: task.override.at, label: t('console.panel.overridden') },
    task.submittedAt && { at: task.submittedAt, label: t('console.panel.submitted') },
    task.completedAt && { at: task.completedAt, label: t('console.panel.completed') },
    ...messages
      .filter((m) => m.system)
      .map((m) => ({ at: m.at, label: typeof m.body === 'string' ? m.body : lt(m.body, locale) })),
  ]
    .filter((x): x is { at: string; label: string } => Boolean(x))
    .sort((a, b) => a.at.localeCompare(b.at));

  return (
    <SidePanel
      open
      onClose={onClose}
      title={lt(task.title, locale)}
      subtitle={
        <span className="flex flex-wrap items-center gap-2 text-caption text-text-secondary">
          <StatusBadge status={badgeFor(task.status)} />
          {task.code} ·{' '}
          {t('readiness.template', { name: lt(tpl.name, locale), version: task.templateVersion })}
        </span>
      }
      tabs={[
        {
          id: 'overview',
          label: t('console.panel.overview'),
          content: (
            <div className="flex flex-col gap-5">
              <div className="flex items-center gap-4">
                <ReadinessRing
                  size="md"
                  states={active ? r.items.map((i) => i.state) : []}
                  outcome={active ? r.outcome : 'ready'}
                  label={ringLabel(co, r)}
                />
                <dl className="grid flex-1 grid-cols-2 gap-4">
                  <KeyValue
                    label={t('readiness.assignee')}
                    value={who ? lt(who.name, locale) : '—'}
                  />
                  <KeyValue
                    label={t('console.panel.dueAt')}
                    value={`${fmt.time(task.dueAt)} · ${fmt.due(task.dueAt, now).text}`}
                  />
                  <KeyValue
                    label={t('console.panel.size')}
                    value={`${fmt.number(task.size)} ${lt(tpl.sizeUnit, locale)}`}
                  />
                  <KeyValue
                    label={t('console.panel.site')}
                    value={lt(co.sites.find((s) => s.id === task.siteId)!.name, locale)}
                  />
                </dl>
              </div>
              {task.override && (
                <InlineAlert
                  tone="warning"
                  icon={ShieldAlert}
                  title={t('readiness.overrideInfo', {
                    reason: t(`override.reasons.${task.override.reason as 'small'}`),
                  })}
                >
                  {task.override.note}
                </InlineAlert>
              )}
            </div>
          ),
        },
        {
          id: 'readiness',
          label: t('readiness.title'),
          content: (
            <ul className="divide-y divide-border">
              {r.items.map((item) => (
                <RequirementRow key={item.requirement.id} co={co} task={task} item={item} />
              ))}
              <li className="pt-3 text-caption text-text-secondary">
                {[...new Set(r.items.map((i) => t(`groups.${GROUP_OF[i.requirement.kind]}`)))].join(
                  ' · ',
                )}
              </li>
            </ul>
          ),
        },
        {
          id: 'steps',
          label: t('console.panel.steps'),
          content: (
            <ol className="flex flex-col gap-3">
              {tpl.steps.map((s, i) => {
                const p = task.steps[i];
                return (
                  <li
                    key={s.id}
                    className="flex items-start gap-3 rounded-lg border border-border p-3"
                  >
                    {p?.done ? (
                      <CheckCircle2 aria-hidden size={22} className="shrink-0 text-status-ready" />
                    ) : (
                      <Circle aria-hidden size={22} className="shrink-0 text-text-tertiary" />
                    )}
                    <span className="flex flex-1 flex-col">
                      <span className="text-label font-semibold">
                        {i + 1}. {lt(s.title, locale)}
                      </span>
                      <span className="text-caption text-text-secondary">
                        {p?.doneAt
                          ? fmt.time(p.doneAt)
                          : t('run.expected', { duration: fmt.duration(s.expectedMinutes) })}
                      </span>
                    </span>
                    {p?.photo && (
                      <Camera aria-label={t('done.photos')} size={20} className="text-primary" />
                    )}
                  </li>
                );
              })}
            </ol>
          ),
        },
        {
          id: 'chat',
          label: t('nav.chat'),
          content: (
            <ol className="flex flex-col gap-3">
              {messages.map((m) => {
                const author = m.authorId === 'system' ? null : personOf(co, m.authorId);
                return (
                  <li
                    key={m.id}
                    className={
                      m.system
                        ? 'text-center text-caption text-text-secondary'
                        : 'flex flex-col gap-0.5'
                    }
                  >
                    {author && (
                      <span className="text-caption font-bold text-primary">
                        {lt(author.name, locale)}
                      </span>
                    )}
                    <span className={m.system ? undefined : 'text-body'}>
                      {typeof m.body === 'string' ? m.body : lt(m.body, locale)}
                    </span>
                    <span className="text-caption tabular-nums text-text-tertiary">
                      {fmt.time(m.at)}
                    </span>
                  </li>
                );
              })}
            </ol>
          ),
        },
        {
          id: 'timeline',
          label: t('console.panel.timeline'),
          content: (
            <ol className="relative flex flex-col gap-4 border-s-2 border-border ps-5">
              {timeline.map((e, i) => (
                <li key={i} className="relative">
                  <span
                    aria-hidden
                    className="absolute -start-[1.6rem] top-1.5 size-3 rounded-full bg-primary ring-4 ring-surface"
                  />
                  <p className="text-label font-semibold">{e.label}</p>
                  <p className="text-caption tabular-nums text-text-secondary">{fmt.time(e.at)}</p>
                </li>
              ))}
            </ol>
          ),
        },
      ]}
    />
  );
}
