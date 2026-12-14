'use client';

import type { Locale } from '@tick/i18n';
import { ArrowLeft, ChefHat, Compass, RotateCcw, TrainFront, Truck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { HOME_BY_ROLE } from '@/components/field/field-shell';
import { LanguageSwitcher } from '@/components/language-switcher';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Avatar, Card } from '@/components/ui/primitives';
import { demo, useDemo, type Pack } from '@/demo/store';
import { lt, type Role } from '@/demo/types';
import { useRouter } from '@/i18n/navigation';
import { goToStep } from '@/components/demo-tour';
import { demoSignIn, resetDemo } from '@/lib/auth/actions';
import { TOURS, writeTour } from '@/lib/demo-tour';
import { cn } from '@/lib/cn';
import { useMounted } from '@/lib/use-mounted';

const ROLE_ORDER: Role[] = [
  'worker',
  'supervisor',
  'warehouse_keeper',
  'branch_manager',
  'owner',
  'auditor',
];

/** وضع العرض: الدخول بأي دور بضغطة، في شركات العرض المعزولة فقط. */
export default function DemoPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pack = useDemo((s) => s.pack);
  const companies = useDemo((s) => s.companies);
  const mounted = useMounted();

  const co = companies[pack];
  const people = ROLE_ORDER.flatMap((role) =>
    co.people.filter((p) => p.role === role).slice(0, role === 'worker' ? 2 : 1),
  );

  const [entering, setEntering] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [resetState, setResetState] = useState<'idle' | 'busy' | 'done' | 'too_soon' | 'failed'>(
    'idle',
  );

  // دخول حقيقي بحساب العرض (شركات العرض فقط — يُرفض على الخادم لأي حساب آخر)
  const enter = async (personId: string, role: Role, console: boolean) => {
    setEntering(personId);
    setFailed(false);
    const res = await demoSignIn(personId);
    setEntering(null);
    if (!res.ok) {
      setFailed(true);
      return;
    }
    demo.setViewer(personId);
    router.push(console ? '/console/overview' : HOME_BY_ROLE[role]);
  };

  const packs: Array<{ id: Pack; icon: typeof ChefHat }> = [
    { id: 'catering', icon: ChefHat },
    { id: 'field_ops', icon: TrainFront },
    { id: 'general', icon: Truck },
  ];

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-8 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <span className="inline-flex items-center gap-3">
          <LogoMark size={44} />
          <span className="font-brand text-h1 font-bold">{t('app.name')}</span>
        </span>
        <LanguageSwitcher />
      </header>

      <section className="flex flex-col gap-2">
        <p className="text-label font-semibold text-primary">{t('demo.badge')}</p>
        <h1 className="text-display font-bold">{t('demo.title')}</h1>
        <p className="max-w-xl text-body-lg text-text-secondary">{t('demo.subtitle')}</p>
      </section>

      <section aria-labelledby="pack" className="flex flex-col gap-3">
        <h2 id="pack" className="text-h2 font-bold">
          {t('demo.chooseCompany')}
        </h2>
        <div role="radiogroup" aria-labelledby="pack" className="grid gap-3 sm:grid-cols-3">
          {packs.map(({ id, icon: Icon }) => {
            const active = pack === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => demo.setPack(id)}
                className={cn(
                  'flex items-center gap-4 rounded-xl border-2 bg-surface p-4 text-start transition-colors duration-fast',
                  active ? 'border-primary' : 'border-border hover:border-border-input',
                )}
              >
                <span
                  className={cn(
                    'inline-flex size-touch-min shrink-0 items-center justify-center rounded-lg',
                    active ? 'bg-primary text-on-primary' : 'bg-bg text-text-secondary',
                  )}
                >
                  <Icon aria-hidden size={28} />
                </span>
                <span className="flex flex-col">
                  <span className="text-card-title font-bold">{t(`demo.packs.${id}.name`)}</span>
                  <span className="text-label text-text-secondary">
                    {lt(companies[id].name, locale)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {pack !== 'general' && (
          <Button
            size="field"
            variant="secondary"
            icon={Compass}
            loading={entering === 'tour'}
            className="self-start"
            onClick={async () => {
              setEntering('tour');
              writeTour({ pack, step: 0 });
              if (!(await goToStep(TOURS[pack][0]!, locale, null))) {
                setEntering(null);
                setFailed(true);
              }
            }}
          >
            {t('demo.tour.start')}
          </Button>
        )}
      </section>

      <section aria-labelledby="role" className="flex flex-col gap-3">
        <h2 id="role" className="text-h2 font-bold">
          {t('demo.chooseRole')}
        </h2>
        {failed && (
          <p
            role="alert"
            className="rounded-lg bg-status-blocked-subtle p-3 text-label font-semibold text-status-blocked"
          >
            {t('demo.signInFailed')}
          </p>
        )}
        {mounted && (
          <ul className="grid gap-3 sm:grid-cols-3">
            {people.map((p) => {
              const console = ['owner', 'branch_manager', 'auditor'].includes(p.role);
              return (
                <li key={p.id} data-person={p.id}>
                  <Card className="flex h-full flex-col gap-4 p-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={lt(p.name, locale)} size={48} />
                      <div className="flex min-w-0 flex-col">
                        <span className="text-card-title font-bold">{t(`roles.${p.role}`)}</span>
                        <span className="truncate text-label text-text-secondary">
                          {lt(p.name, locale)} · {lt(p.title, locale)}
                        </span>
                      </div>
                    </div>
                    <p className="flex-1 text-label text-text-secondary">
                      {t(`demo.roleHint.${p.role}`)}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="console"
                        iconEnd={ArrowLeft}
                        flipIconEnd
                        loading={entering === p.id}
                        disabled={entering !== null}
                        onClick={() => enter(p.id, p.role, false)}
                      >
                        {t('demo.enterPhone')}
                      </Button>
                      {console && (
                        <Button
                          size="console"
                          variant="secondary"
                          onClick={() => enter(p.id, p.role, true)}
                        >
                          {t('demo.enterConsole')}
                        </Button>
                      )}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
        {/* مكان القائمة محجوز قبل التحميل فلا تقفز الصفحة (CLS) */}
        {!mounted && (
          <ul aria-hidden className="grid gap-3 sm:grid-cols-3">
            {Array.from({ length: 7 }, (_, i) => (
              <li key={i} className="h-48 animate-pulse rounded-xl bg-surface" />
            ))}
          </ul>
        )}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
        <p className="text-caption text-text-secondary">{t('demo.fictional')}</p>
        <span className="flex flex-wrap items-center gap-3">
          {resetState !== 'idle' && resetState !== 'busy' && (
            <span
              role="status"
              className={cn(
                'text-caption font-semibold',
                resetState === 'done' ? 'text-status-ready' : 'text-status-checking',
              )}
            >
              {t(`demo.resetResult.${resetState}`)}
            </span>
          )}
          <Button
            variant="ghost"
            size="console"
            icon={RotateCcw}
            loading={resetState === 'busy'}
            onClick={async () => {
              setResetState('busy');
              const res = await resetDemo();
              demo.reset();
              setResetState(res.ok ? 'done' : res.error === 'rate_limited' ? 'too_soon' : 'failed');
            }}
          >
            {t('demo.reset')}
          </Button>
        </span>
      </footer>
    </main>
  );
}
