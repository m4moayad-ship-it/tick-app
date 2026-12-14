'use client';

import type { Locale } from '@tick/i18n';
import {
  BarChart3,
  Bell,
  Boxes,
  Building2,
  CalendarClock,
  ChevronsLeft,
  ClipboardList,
  Compass,
  FileStack,
  History,
  LayoutDashboard,
  LifeBuoy,
  type LucideIcon,
  MapPin,
  MapPinned,
  Menu,
  PackageOpen,
  Search,
  Settings2,
  Smartphone,
  UsersRound,
  Workflow,
  Megaphone,
  Wrench,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import { Illustration } from '@/components/illustrations';
import { NotificationBell } from '@/components/notification-bell';
import { LogoMark } from '@/components/logo';
import { AnnouncementBanner } from '@/components/console/announcement-banner';
import { PlatformVisitBanner } from '@/components/console/platform-visit-banner';
import { useSession } from '@/components/session-provider';
import { Avatar, Counter, Skeleton, StateMessage } from '@/components/ui/primitives';
import { useCompany, useViewer } from '@/demo/store';
import { lt, type LocalizedText, type ModuleKey } from '@/demo/types';
import { routeModule, useModules } from '@/lib/modules';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useMounted } from '@/lib/use-mounted';
import { CommandPalette } from './command-palette';
import { useTerm } from './use-term';

export type ConsoleNavKey =
  | 'overview'
  | 'announcements'
  | 'tasks'
  | 'templates'
  | 'chains'
  | 'schedules'
  | 'inventory'
  | 'assets'
  | 'people'
  | 'attendance'
  | 'field'
  | 'reports'
  | 'audit'
  | 'site'
  | 'company'
  | 'packs'
  | 'guide'
  | 'support';

export const CONSOLE_NAV: Array<{
  key: ConsoleNavKey;
  href: string;
  icon: LucideIcon;
  module?: ModuleKey;
  group: 'ops' | 'admin';
}> = [
  { key: 'overview', href: '/console/overview', icon: LayoutDashboard, group: 'ops' },
  { key: 'tasks', href: '/console/tasks', icon: ClipboardList, group: 'ops' },
  { key: 'templates', href: '/console/templates', icon: FileStack, group: 'ops' },
  { key: 'chains', href: '/console/chains', icon: Workflow, group: 'ops' },
  {
    key: 'schedules',
    href: '/console/schedules',
    icon: CalendarClock,
    group: 'ops',
    module: 'scheduling',
  },
  { key: 'inventory', href: '/console/inventory', icon: Boxes, group: 'ops', module: 'inventory' },
  { key: 'assets', href: '/console/assets', icon: Wrench, group: 'ops', module: 'assets' },
  { key: 'people', href: '/console/people', icon: UsersRound, group: 'ops' },
  {
    key: 'attendance',
    href: '/console/attendance',
    icon: MapPin,
    group: 'ops',
    module: 'attendance',
  },
  { key: 'field', href: '/console/field', icon: MapPinned, group: 'ops' },
  { key: 'announcements', href: '/console/announcements', icon: Megaphone, group: 'ops' },
  { key: 'reports', href: '/console/reports', icon: BarChart3, group: 'ops' },
  { key: 'audit', href: '/console/audit', icon: History, group: 'admin' },
  { key: 'site', href: '/console/site', icon: Settings2, group: 'admin' },
  { key: 'company', href: '/console/company', icon: Building2, group: 'admin' },
  { key: 'packs', href: '/console/packs', icon: PackageOpen, group: 'admin' },
  { key: 'guide', href: '/console/guide', icon: Compass, group: 'admin' },
  { key: 'support', href: '/console/support', icon: LifeBuoy, group: 'admin' },
];

/** صفحات اللوحة التي تقرأ وتكتب في قاعدة البيانات. البقية على بيانات العرض حتى مراحلها. */
const LIVE_ROUTES = [
  '/console/people',
  '/console/company',
  '/console/site',
  '/console/audit',
  '/console/inventory',
  '/console/tasks',
  '/console/templates',
  '/console/chains',
  '/console/assets',
  '/console/schedules',
  '/console/attendance',
  '/console/field',
  '/console/overview',
  '/console/reports',
  '/console/announcements',
  '/console/tv',
  '/console/support',
  '/console/guide',
];

function Sidebar({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const t = useTranslations('console.nav');
  const term = useTerm();
  const pathname = usePathname();
  // الوحدات من إعدادات الشركة في القاعدة، وإلا من بيانات العرض
  const modules = useModules();
  // التشغيل الميداني يتبع الشفتات أو الحضور
  const visible = CONSOLE_NAV.filter((n) =>
    n.key === 'field' ? modules.shifts || modules.attendance : !n.module || modules[n.module],
  );
  const label = (key: ConsoleNavKey) =>
    key === 'tasks' ? term('task', 'plural') : key === 'inventory' ? term('warehouse') : t(key);

  return (
    <nav aria-label={t('label')} className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
      {(['ops', 'admin'] as const).map((group) => (
        <div key={group} className="flex flex-col gap-1">
          {!collapsed && (
            <p className="px-3 pb-1 text-caption font-semibold text-text-tertiary">
              {t(`groups.${group}`)}
            </p>
          )}
          {visible
            .filter((n) => n.group === group)
            .map(({ key, href, icon: Icon }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={key}
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  title={collapsed ? label(key) : undefined}
                  className={cn(
                    'flex min-h-touch-console items-center gap-3 rounded-lg px-3 text-label font-semibold transition-colors duration-fast',
                    active
                      ? 'bg-primary-subtle text-primary'
                      : 'text-text-secondary hover:bg-bg hover:text-text',
                    collapsed && 'justify-center px-0',
                  )}
                >
                  <Icon aria-hidden size={20} strokeWidth={active ? 2.5 : 2} className="shrink-0" />
                  {collapsed ? (
                    <span className="sr-only">{label(key)}</span>
                  ) : (
                    <span className="truncate">{label(key)}</span>
                  )}
                </Link>
              );
            })}
        </div>
      ))}
    </nav>
  );
}

/**
 * غلاف لوحة التحكم (البرومبت §10.5): قائمة جانبية قابلة للطي على جهة البداية،
 * شريط علوي: تبديل الفرع، البحث ولوحة الأوامر، مؤشر "مباشر"، الإشعارات، الحساب.
 */
export function ConsoleShell({ children }: { children: ReactNode }) {
  const t = useTranslations('console');
  const locale = useLocale() as Locale;
  const co = useCompany();
  const me = useViewer();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [site, setSite] = useState(co.sites[0]?.id ?? '');
  const mounted = useMounted();
  const tc = useTranslations('common');
  const pathname = usePathname();
  const { session } = useSession();
  // شركة حقيقية: الصفحات المبنية على قاعدة البيانات فقط، والباقي حالة فارغة
  // شركة حقيقية (أنشأها مالكها من المعالج): اسمها من الجلسة، ولا مبدّل فروع العرض
  const real = session !== null && !session.isDemo;
  const gated = real && !LIVE_ROUTES.some((r) => pathname.startsWith(r));
  const modules = useModules();
  const offModule = routeModule(pathname);
  const moduleOff = offModule !== null && !modules[offModule];
  const alerts = co.tasks.filter(
    (x) => x.status === 'blocked' || x.status === 'pending_approval',
  ).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div data-surface="console" className="flex min-h-dvh bg-bg">
      {/* القائمة الجانبية: ثابتة على الشاشات الكبيرة */}
      <aside
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-border bg-surface transition-[width] duration-base lg:flex print:hidden',
          collapsed ? 'w-18' : 'w-66',
        )}
      >
        <div
          className={cn(
            'flex h-16 items-center gap-3 border-b border-border px-4',
            collapsed && 'justify-center px-0',
          )}
        >
          <LogoMark size={32} />
          {!collapsed && (
            <span className="flex min-w-0 flex-col">
              <span className="font-brand text-card-title font-bold leading-tight">
                {t('appName')}
              </span>
              <span className="truncate text-caption text-text-secondary">
                {real && session.company
                  ? lt(session.company.name as LocalizedText, locale)
                  : lt(co.name, locale)}
              </span>
            </span>
          )}
        </div>
        <Sidebar collapsed={collapsed} />
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? t('expand') : t('collapse')}
          className="m-3 inline-flex min-h-touch-console items-center justify-center gap-2 rounded-lg text-label text-text-secondary hover:bg-bg"
        >
          <ChevronsLeft
            aria-hidden
            size={20}
            className={cn('rtl:-scale-x-100', collapsed && 'rotate-180')}
          />
          {!collapsed && t('collapse')}
        </button>
      </aside>

      {/* درج القائمة على الشاشات الصغيرة */}
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label={t('closeMenu')}
            className="absolute inset-0 bg-text/40"
            onClick={() => setDrawer(false)}
          />
          <aside className="absolute inset-y-0 start-0 flex w-72 flex-col bg-surface shadow-lg">
            <div className="flex h-16 items-center justify-between border-b border-border px-4">
              <LogoMark size={32} />
              <button
                type="button"
                aria-label={t('closeMenu')}
                onClick={() => setDrawer(false)}
                className="inline-flex size-touch-console items-center justify-center rounded-full hover:bg-bg"
              >
                <X aria-hidden size={22} />
              </button>
            </div>
            <Sidebar collapsed={false} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur print:hidden">
          <button
            type="button"
            aria-label={t('openMenu')}
            onClick={() => setDrawer(true)}
            className="inline-flex size-touch-console items-center justify-center rounded-lg hover:bg-bg lg:hidden"
          >
            <Menu aria-hidden size={22} />
          </button>
          {!real && (
            <label className="sr-only" htmlFor="site-switch">
              {t('site.site')}
            </label>
          )}
          {!real && (
            <select
              id="site-switch"
              value={site}
              onChange={(e) => setSite(e.target.value)}
              className="min-h-touch-console max-w-56 rounded-lg border border-border bg-surface px-3 text-label font-semibold"
            >
              {co.sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {lt(s.name, locale)}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setPalette(true)}
            className="ms-auto inline-flex min-h-touch-console w-full max-w-sm items-center gap-2 rounded-lg border border-border bg-bg px-3 text-label text-text-tertiary hover:border-border-input max-md:w-auto"
          >
            <Search aria-hidden size={18} />
            <span className="flex-1 text-start max-md:sr-only">{t('searchPlaceholder')}</span>
            <kbd
              dir="ltr"
              className="rounded border border-border bg-surface px-1.5 text-caption text-text-secondary max-md:hidden"
            >
              Ctrl K
            </kbd>
          </button>
          <span
            className="inline-flex items-center gap-2 rounded-full bg-status-ready-subtle px-3 py-1 text-caption font-bold text-status-ready max-sm:hidden"
            role="status"
          >
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-status-ready opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2.5 rounded-full bg-status-ready" />
            </span>
            {t('live')}
          </span>
          {session ? (
            <NotificationBell surface="console" />
          ) : (
            <Link
              href="/console/tasks?f=attention"
              aria-label={t('notifications', { count: alerts })}
              className="relative inline-flex size-touch-console items-center justify-center rounded-lg text-text-secondary hover:bg-bg"
            >
              <Bell aria-hidden size={22} />
              {alerts > 0 && (
                <span className="absolute -top-0.5 end-0">
                  <Counter value={alerts} tone="danger" />
                </span>
              )}
            </Link>
          )}
          <Link
            href="/m"
            title={t('openPhone')}
            className="inline-flex size-touch-console items-center justify-center rounded-lg text-text-secondary hover:bg-bg max-sm:hidden"
          >
            <Smartphone aria-hidden size={20} />
            <span className="sr-only">{t('openPhone')}</span>
          </Link>
          <Link href="/demo" title={lt(me.name, locale)} className="rounded-full">
            <Avatar name={lt(me.name, locale)} size={36} />
          </Link>
        </header>
        <main className="mx-auto flex w-full max-w-content flex-1 flex-col gap-6 px-4 py-6 lg:px-8">
          <PlatformVisitBanner />
          <AnnouncementBanner />
          {mounted && moduleOff ? (
            <StateMessage
              illustration={<Illustration name="empty-tasks" />}
              title={tc('moduleOffTitle')}
              body={tc('moduleOffBody')}
            />
          ) : mounted && gated ? (
            <StateMessage
              illustration={<Illustration name="empty-tasks" />}
              title={tc('emptyModuleTitle')}
              body={tc('emptyModuleBody')}
            />
          ) : mounted ? (
            children
          ) : (
            <div className="flex flex-col gap-4" aria-busy>
              <Skeleton className="h-8 w-64" />
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-28 rounded-lg" />
                ))}
              </div>
              <Skeleton className="h-96 rounded-lg" />
            </div>
          )}
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}

/** رأس الصفحة: عنوان + وصف + إجراءات. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1 font-bold">{title}</h1>
        {description && <p className="text-body text-text-secondary">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
