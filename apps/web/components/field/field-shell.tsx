'use client';

import {
  ArrowLeft,
  Boxes,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  MapPin,
  MessageCircle,
  PackageSearch,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Illustration } from '@/components/illustrations';
import { useSession } from '@/components/session-provider';
import { Counter, Skeleton, StateMessage } from '@/components/ui/primitives';
import { useCompany, useViewer } from '@/demo/store';
import type { Role } from '@/demo/types';
import { Link, usePathname } from '@/i18n/navigation';
import { useUnreadTotal } from '@/lib/chat';
import { routeModule, useModules } from '@/lib/modules';
import { cn } from '@/lib/cn';
import { useMounted } from '@/lib/use-mounted';

type NavKey =
  | 'tasks'
  | 'chat'
  | 'attendance'
  | 'account'
  | 'team'
  | 'approvals'
  | 'requests'
  | 'inventory'
  | 'overview'
  | 'shift';

const NAV: Record<NavKey, { href: string; icon: LucideIcon }> = {
  tasks: { href: '/m/tasks', icon: ClipboardList },
  team: { href: '/m/team', icon: Users },
  approvals: { href: '/m/approvals', icon: ClipboardCheck },
  requests: { href: '/m/requests', icon: PackageSearch },
  inventory: { href: '/m/inventory', icon: Boxes },
  overview: { href: '/m/overview', icon: LayoutDashboard },
  chat: { href: '/m/chat', icon: MessageCircle },
  attendance: { href: '/m/attendance', icon: MapPin },
  shift: { href: '/m/shift', icon: CalendarClock },
  account: { href: '/m/account', icon: UserRound },
};

/** التبويبات حسب الدور (البرومبت §10.5، 4 كحد أقصى). دوامي يحل محل الحضور حين تعمل الشفتات والحضور يُفتح منه. */
export const TABS_BY_ROLE: Record<Role, NavKey[]> = {
  worker: ['tasks', 'shift', 'attendance', 'chat', 'account'],
  supervisor: ['team', 'approvals', 'chat', 'account'],
  warehouse_keeper: ['requests', 'inventory', 'chat', 'account'],
  branch_manager: ['overview', 'team', 'chat', 'account'],
  owner: ['overview', 'team', 'chat', 'account'],
  auditor: ['overview', 'team', 'account'],
};

// في ملف عادي ليصل إليه مسار الرجوع من Google على الخادم
export { HOME_BY_ROLE } from '@/lib/auth/rules';

function BottomNav() {
  const t = useTranslations('nav');
  const viewer = useViewer();
  const co = useCompany();
  const pathname = usePathname();
  const { session } = useSession();
  // الدور من الجلسة الحقيقية؛ العدّادات من بيانات العرض فقط في شركات العرض
  const role = ((session?.claims.app_role as Role | undefined) ?? viewer.role) satisfies Role;
  const demoData = !session || session.isDemo;
  // المحادثات حقيقية لكل الشركات
  const unread = useUnreadTotal();
  const modules = useModules();
  const counts: Partial<Record<NavKey, number>> = {
    ...(demoData && {
      approvals: co.tasks.filter((x) => x.status === 'pending_approval').length,
      requests: co.shortages.filter((s) => s.status !== 'resolved').length,
    }),
    ...(session && { chat: unread }),
  };

  return (
    <nav
      aria-label={t('label')}
      className="border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto flex max-w-2xl">
        {(TABS_BY_ROLE[role] ?? TABS_BY_ROLE.worker)
          .filter((key) => {
            const m = routeModule(NAV[key].href);
            return !m || modules[m];
          })
          .filter((key, _, all) => !(key === 'attendance' && all.includes('shift')))
          .slice(0, 4)
          .map((key) => {
            const { href, icon: Icon } = NAV[key];
            const active = pathname.startsWith(href);
            const count = counts[key] ?? 0;
            return (
              <li key={key} className="flex-1">
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className="group flex min-h-touch-primary flex-col items-center justify-center gap-1 pb-1 pt-2"
                >
                  <span
                    className={cn(
                      'relative inline-flex h-8 w-16 items-center justify-center rounded-full transition-colors duration-fast',
                      active
                        ? 'bg-primary-subtle text-primary'
                        : 'text-text-secondary group-hover:text-text',
                    )}
                  >
                    <Icon aria-hidden size={24} strokeWidth={active ? 2.5 : 2} />
                    {count > 0 && (
                      <span className="absolute -top-1 start-9">
                        <Counter value={count} tone={key === 'chat' ? 'primary' : 'danger'} />
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'text-caption',
                      active ? 'font-bold text-primary' : 'text-text-secondary',
                    )}
                  >
                    {t(key)}
                  </span>
                </Link>
              </li>
            );
          })}
      </ul>
    </nav>
  );
}

/** مؤشر المزامنة الحقيقي */
export { SyncIndicator } from '@/components/field/sync-bits';

export interface FieldShellProps {
  title?: ReactNode;
  /** عنوان كبير بدل شريط العنوان (الشاشات الرئيسية). */
  hero?: ReactNode;
  back?: string;
  trailing?: ReactNode;
  children: ReactNode;
  /** شريط الإجراء الثابت فوق التبويبات (البرومبت §10.5). */
  actionBar?: ReactNode;
  hideNav?: boolean;
  wide?: boolean;
  /** الشاشة تقرأ من قاعدة البيانات (تعمل لكل الشركات). بدونها: بيانات العرض لشركات العرض فقط. */
  live?: boolean;
}

export function FieldShell({
  title,
  hero,
  back,
  trailing,
  children,
  actionBar,
  hideNav,
  wide,
  live,
}: FieldShellProps) {
  const t = useTranslations('common');
  const mounted = useMounted();
  const { session } = useSession();
  // شركة حقيقية + شاشة ما زالت على بيانات العرض = حالة فارغة، لا بيانات خيالية
  const gated = !live && session !== null && !session.isDemo;
  const modules = useModules();
  const pathname = usePathname();
  const offModule = routeModule(pathname);
  const moduleOff = offModule !== null && !modules[offModule];

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      {title && (
        <header className="sticky top-0 z-20 border-b border-border bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur print:hidden">
          <div
            className={cn(
              'mx-auto flex min-h-touch-primary items-center gap-2 px-2',
              wide ? 'max-w-6xl' : 'max-w-2xl',
            )}
          >
            {back ? (
              <Link
                href={back}
                aria-label={t('back')}
                className="inline-flex size-touch-min shrink-0 items-center justify-center rounded-full text-text hover:bg-bg"
              >
                <ArrowLeft aria-hidden size={26} className="rtl:-scale-x-100" />
              </Link>
            ) : (
              <span className="w-2" />
            )}
            <h1 className="flex-1 truncate text-h2 font-bold">{title}</h1>
            {trailing}
          </div>
        </header>
      )}
      <main
        className={cn(
          'mx-auto flex w-full flex-1 flex-col gap-6 px-4 pb-6 pt-4',
          wide ? 'max-w-6xl' : 'max-w-2xl',
        )}
      >
        {/* الصفحة تُبنى مسبقاً وقت النشر: التاريخ والتحية في الرأس تُرسم بعد التحميل فقط
            وإلا اختلفت عن نسخة الخادم (خطأ React #418) */}
        {mounted ? hero : hero ? <Skeleton className="mt-2 h-16 w-full max-w-sm" /> : null}
        {!mounted ? (
          <ShellSkeleton />
        ) : moduleOff ? (
          <StateMessage
            illustration={<Illustration name="empty-tasks" />}
            title={t('moduleOffTitle')}
            body={t('moduleOffBody')}
          />
        ) : gated ? (
          <StateMessage
            illustration={<Illustration name="empty-tasks" />}
            title={t('emptyModuleTitle')}
            body={t('emptyModuleBody')}
          />
        ) : (
          children
        )}
      </main>
      {mounted && (actionBar || !hideNav) && (
        <div className="sticky bottom-0 z-20 print:hidden">
          {actionBar && !gated && (
            <div
              className={cn(
                'border-t border-border bg-surface/95 px-4 py-3 backdrop-blur',
                hideNav && 'pb-[max(0.75rem,env(safe-area-inset-bottom))]',
              )}
            >
              <div className={cn('mx-auto', wide ? 'max-w-6xl' : 'max-w-2xl')}>{actionBar}</div>
            </div>
          )}
          {!hideNav && <BottomNav />}
        </div>
      )}
    </div>
  );
}

/** هيكل تحميل بشكل المحتوى الحقيقي (البرومبت §10.9). */
function ShellSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy>
      <Skeleton className="h-7 w-48" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-4 rounded-xl border border-border bg-surface p-4">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}
