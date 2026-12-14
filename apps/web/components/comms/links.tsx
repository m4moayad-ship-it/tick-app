'use client';

import { CalendarDays, ChevronLeft, Gauge, Megaphone, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useAnnouncementsFeed, useCan } from '@/lib/comms';

/** رابط بطاقة في الجوال: أيقونة + عنوان + وصف اختياري + عدد غير المقروء */
function EntryLink({
  href,
  icon: Icon,
  label,
  hint,
  count,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  hint?: string;
  count?: number;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-touch-min items-center gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm"
    >
      <Icon aria-hidden size={24} className="shrink-0 text-primary" />
      <span className="flex flex-1 flex-col">
        <span className="text-label font-bold">{label}</span>
        {hint && <span className="text-caption text-text-secondary">{hint}</span>}
      </span>
      {count ? (
        <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-status-blocked px-2 text-caption font-bold text-on-primary">
          {count}
        </span>
      ) : null}
      <ChevronLeft aria-hidden size={20} className="text-text-tertiary ltr:rotate-180" />
    </Link>
  );
}

function useUnread() {
  const feed = useAnnouncementsFeed();
  return (feed.data ?? []).filter((a) => !a.read_at).length;
}

/** "حسابي": الإعلانات (دائماً، ولو قُرئت كلها) وبطاقة أدائي */
export function AccountCommsLinks() {
  const t = useTranslations();
  const unread = useUnread();
  return (
    <div className="flex flex-col gap-3">
      <EntryLink
        href="/m/performance"
        icon={Gauge}
        label={t('comms.me.open')}
        hint={t('comms.me.hint')}
      />
      <EntryLink
        href="/m/announcements"
        icon={Megaphone}
        label={t('nav.announcements')}
        count={unread}
      />
    </div>
  );
}

/** "الفريق" للمشرف والمدير والمالك: إدارة الإعلانات والتقرير اليومي، حسب الصلاحية */
export function TeamCommsLinks() {
  const t = useTranslations('commsAdmin');
  const announce = useCan('announce.manage');
  const reports = useCan('reports.view');
  const unread = useUnread();
  if (!announce.data && !reports.data) return null;
  return (
    <>
      {announce.data && (
        <EntryLink
          href="/m/announcements"
          icon={Megaphone}
          label={t('ann.manage')}
          hint={t('ann.subtitle')}
          count={unread}
        />
      )}
      {reports.data && (
        <EntryLink
          href="/console/reports/daily"
          icon={CalendarDays}
          label={t('daily.open')}
          hint={t('daily.subtitle')}
        />
      )}
    </>
  );
}
