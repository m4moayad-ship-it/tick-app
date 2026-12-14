'use client';

import {
  Activity,
  Building2,
  History,
  LayoutDashboard,
  LibraryBig,
  LifeBuoy,
  type LucideIcon,
  Megaphone,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Illustration } from '@/components/illustrations';
import { LogoMark } from '@/components/logo';
import { MfaGate } from '@/components/platform/mfa-gate';
import { Skeleton, StateMessage } from '@/components/ui/primitives';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { supabaseBrowser } from '@/lib/supabase/client';

const NAV: Array<{
  key:
    | 'overview'
    | 'companies'
    | 'support'
    | 'templates'
    | 'announcements'
    | 'health'
    | 'security'
    | 'log';
  href: string;
  icon: LucideIcon;
  exact?: boolean;
}> = [
  { key: 'overview', href: '/platform', icon: LayoutDashboard, exact: true },
  { key: 'companies', href: '/platform/companies', icon: Building2 },
  { key: 'support', href: '/platform/support', icon: LifeBuoy },
  { key: 'templates', href: '/platform/templates', icon: LibraryBig },
  { key: 'announcements', href: '/platform/announcements', icon: Megaphone },
  { key: 'health', href: '/platform/health', icon: Activity },
  { key: 'security', href: '/platform/security', icon: ShieldCheck },
  { key: 'log', href: '/platform/log', icon: History },
];

type Gate = 'loading' | 'denied' | 'mfa' | 'ok';

/**
 * غلاف لوحة المنصة: مسؤول المنصة فقط، وبجلسة aal2 (رمز تطبيق المصادقة).
 * القاعدة تفرض نفس الشرط في app.platform_guard()، وهذه الشاشة تطلب الرمز قبل أي استعلام.
 */
export function PlatformShell({ children }: { children: ReactNode }) {
  const t = useTranslations('platform');
  const pathname = usePathname();
  const [gate, setGate] = useState<Gate>('loading');

  const check = useCallback(async () => {
    const db = supabaseBrowser();
    const { data: admin } = await db.rpc('i_am_platform_admin');
    if (!admin) return setGate('denied');
    const { data } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
    setGate(data?.currentLevel === 'aal2' ? 'ok' : 'mfa');
  }, []);

  useEffect(() => {
    const id = setTimeout(check, 0);
    return () => clearTimeout(id);
  }, [check]);

  if (gate === 'loading')
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-16" aria-busy>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64" />
      </div>
    );
  if (gate === 'denied')
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4">
        <StateMessage illustration={<Illustration name="error" />} title={t('notAllowed')} />
      </main>
    );
  if (gate === 'mfa') return <MfaGate onDone={check} />;

  return (
    <div data-surface="console" className="flex min-h-dvh flex-col bg-bg">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur print:hidden">
        <div className="mx-auto flex w-full max-w-content flex-wrap items-center gap-3 px-4 pt-3 lg:px-8">
          <LogoMark size={32} />
          <span className="flex flex-1 flex-col">
            <span className="text-card-title font-bold leading-tight">{t('title')}</span>
            <span className="text-caption text-text-secondary max-sm:hidden">{t('subtitle')}</span>
          </span>
          <Link
            href="/platform/new"
            className="inline-flex min-h-touch-console items-center gap-2 rounded-lg bg-primary px-4 text-label font-semibold text-on-primary shadow-sm hover:bg-primary-hover"
          >
            <Plus aria-hidden size={20} />
            {t('newCompany')}
          </Link>
        </div>
        <nav
          aria-label={t('nav.label')}
          className="mx-auto flex w-full max-w-content gap-1 overflow-x-auto px-2 lg:px-6"
        >
          {NAV.map(({ key, href, icon: Icon, exact }) => {
            const active = exact ? pathname === href : pathname.startsWith(href);
            return (
              <Link
                key={key}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-touch-console shrink-0 items-center gap-2 border-b-2 px-3 text-label font-semibold transition-colors duration-fast',
                  active
                    ? 'border-primary text-primary'
                    : 'border-transparent text-text-secondary hover:text-text',
                )}
              >
                <Icon aria-hidden size={18} strokeWidth={active ? 2.5 : 2} />
                {t(`nav.${key}`)}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-content flex-1 flex-col gap-6 px-4 py-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
