'use client';

import type { Locale } from '@tick/i18n';
import { useLocale, useTranslations } from 'next-intl';
import type { InboxRow, Person } from '@/lib/chat';
import { lt, type LocalizedText } from '@/demo/types';

export const SYSTEM_EVENTS = [
  'task_blocked',
  'task_ready',
  'task_override',
  'task_started',
  'task_submitted',
  'task_completed',
  'task_cancelled',
  'task_approved',
  'task_rejected',
  'task_escalated',
  'task_assigned',
  'task_flagged',
] as const;
type SystemEvent = (typeof SYSTEM_EVENTS)[number];

/** نص رسالة النظام بلغة القارئ */
export function useSystemText() {
  const t = useTranslations('chat.system');
  const locale = useLocale() as Locale;
  return (event: string | null, data: unknown, people: Map<string, Person>) => {
    const d = (data ?? {}) as { code?: string; actor?: string; level?: number; assignee?: string };
    const name = (id?: string) => {
      const p = id ? people.get(id) : undefined;
      return p ? lt(p.name as LocalizedText, locale) : '';
    };
    const key = (SYSTEM_EVENTS as readonly string[]).includes(event ?? '')
      ? (event as SystemEvent)
      : null;
    if (!key) return t('generic');
    // حدث بلا فاعل معروف (النظام أو بيانات سابقة): صيغة بلا اسم
    const actor = name(d.actor);
    if (
      !actor &&
      (key === 'task_started' ||
        key === 'task_approved' ||
        key === 'task_rejected' ||
        key === 'task_override')
    ) {
      return t(`${key}_anon`, { code: d.code ?? '' });
    }
    return t(key, { code: d.code ?? '', actor, assignee: name(d.assignee), level: d.level ?? 1 });
  };
}

/** عنوان المحادثة: الموقع، القسم، المهمة، أو الشخص الآخر */
export function useConversationTitle() {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  return (
    c: Pick<InboxRow, 'kind' | 'site_id' | 'department_id' | 'task_id' | 'other_user'>,
    dir: {
      people: Map<string, Person>;
      sites: Map<string, Record<string, string>>;
      departments: Map<string, { name: unknown }>;
    },
    task?: { code: string; title: unknown } | null,
  ) => {
    if (c.kind === 'site')
      return lt(
        (dir.sites.get(c.site_id ?? '') ?? { ar: t('site'), en: t('site') }) as LocalizedText,
        locale,
      );
    if (c.kind === 'department')
      return lt(
        (dir.departments.get(c.department_id ?? '')?.name ?? {
          ar: t('department'),
          en: t('department'),
        }) as LocalizedText,
        locale,
      );
    if (c.kind === 'task')
      return task ? `${task.code} · ${lt(task.title as LocalizedText, locale)}` : t('task');
    const p = c.other_user ? dir.people.get(c.other_user) : undefined;
    return p ? lt(p.name as LocalizedText, locale) : t('direct');
  };
}
